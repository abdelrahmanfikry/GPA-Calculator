// صفحة الجدول: جدول المحاضرات الأسبوعي + المهام والتسليمات + الغياب + التذكيرات.
import * as S from './store.js';
import { scheduleConflicts, groupTasks, slotMinutes, tasksToRemind, localISO } from './gpa.js';
import { t, getLang, formatDate } from './i18n.js';
import { escapeHtml } from './export.js';

const $ = (id) => document.getElementById(id);
let ctx = null; // { openModal, closeModal, confirmDialog, toast }
let bound = false;
let reminderTimer = null;

const KIND_CLASS = { lecture: 'k-lecture', section: 'k-section', lab: 'k-lab', other: 'k-other' };

function sem() { return S.activeSemester(); }
function courseName(s, id) { const c = s.courses.find(x => x.id === id); return c ? (c.name || t('course')) : ''; }
function courseOptions(s, selected) {
  return `<option value="">—</option>` + s.courses.filter(c => c.mode !== 'w').map(c => `<option value="${escapeHtml(c.id)}" ${c.id === selected ? 'selected' : ''}>${escapeHtml(c.name || t('course'))}</option>`).join('');
}
function dayOrder() {
  const start = S.state.weekStart;
  return [0, 1, 2, 3, 4, 5, 6].map(i => (start + i) % 7);
}
function fmtTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  if (getLang() === 'en') return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
}

export function initSchedule(c) {
  ctx = c;
  if (bound) return;
  bound = true;
  $('addSlotBtn').onclick = () => openSlotModal(null);
  $('addTaskBtn').onclick = () => openTaskModal(null);
  $('weekStartSel').onchange = (e) => S.setSetting('weekStart', Number(e.target.value));
  $('notifyToggle').onchange = async (e) => {
    if (e.target.checked) {
      if (!('Notification' in window)) { e.target.checked = false; return; }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { e.target.checked = false; ctx.toast(t('notifyDenied'), { type: 'err' }); return; }
      S.setSetting('notifyTasks', true); ctx.toast(t('notifyOn'), { type: 'ok' }); checkReminders(true);
    } else S.setSetting('notifyTasks', false);
  };
  $('slotForm').onsubmit = (e) => { e.preventDefault(); saveSlot(); };
  $('taskForm').onsubmit = (e) => { e.preventDefault(); saveTask(); };
  $('slotDelete').onclick = () => { const s = sem(); if (s && editingSlot) { S.deleteSlot(s.id, editingSlot); ctx.closeModal('slotModal'); } };
  clearInterval(reminderTimer);
  reminderTimer = setInterval(() => { checkReminders(false); if (!$('view-schedule').hidden) renderNow(); }, 60000);
}

export function renderSchedule() {
  const s = sem();
  const empty = !s;
  $('scheduleEmpty').hidden = !empty;
  $('scheduleBody').hidden = empty;
  if (!s) return;
  $('weekStartSel').value = S.state.weekStart;
  $('notifyToggle').checked = !!S.state.notifyTasks && ('Notification' in window) && Notification.permission === 'granted';
  renderGrid(s);
  renderNow();
  renderTasks(s);
  renderAttendance(s);
}

// ---------- الجدول ----------
function renderGrid(s) {
  const grid = $('timetable');
  const days = dayOrder();
  const slots = s.schedule;
  if (!slots.length) { grid.innerHTML = `<div class="empty-inline">${t('noSchedule')}</div>`; $('conflicts').innerHTML = ''; return; }
  let minH = Math.min(8, ...slots.map(x => Math.floor(slotMinutes(x.start) / 60)));
  let maxH = Math.max(16, ...slots.map(x => Math.ceil(slotMinutes(x.end) / 60)));
  const hours = maxH - minH;
  const todayIdx = new Date().getDay();
  let html = `<div class="tt" style="--hours:${hours}"><div class="tt-corner"></div>`;
  for (const d of days) html += `<div class="tt-day ${d === todayIdx ? 'today' : ''}">${t('daysShort')[d]}${d === todayIdx ? `<small>${t('todayLabel')}</small>` : ''}</div>`;
  html += `<div class="tt-hours">${Array.from({ length: hours }, (_, i) => `<div class="tt-hour">${fmtTime(String(minH + i).padStart(2, '0') + ':00')}</div>`).join('')}</div>`;
  for (const d of days) {
    html += `<div class="tt-col ${d === todayIdx ? 'today' : ''}">`;
    for (const x of slots.filter(y => y.day === d)) {
      const top = ((slotMinutes(x.start) - minH * 60) / (hours * 60)) * 100;
      const h = ((slotMinutes(x.end) - slotMinutes(x.start)) / (hours * 60)) * 100;
      const name = x.courseId ? courseName(s, x.courseId) : x.title;
      html += `<button class="tt-slot ${KIND_CLASS[x.kind]}" style="top:${top}%;height:${Math.max(h, 4)}%" data-id="${escapeHtml(x.id)}" title="${escapeHtml(name)} · ${fmtTime(x.start)}–${fmtTime(x.end)}${x.room ? ' · ' + escapeHtml(x.room) : ''}">
        <strong>${escapeHtml(name) || '—'}</strong><span>${fmtTime(x.start)}</span>${x.room ? `<span class="room">${escapeHtml(x.room)}</span>` : ''}
      </button>`;
    }
    html += `</div>`;
  }
  html += `</div>`;
  grid.innerHTML = html;
  grid.querySelectorAll('.tt-slot').forEach(b => { b.onclick = () => openSlotModal(b.dataset.id); });
  const conf = scheduleConflicts(slots);
  $('conflicts').innerHTML = conf.map(([a, b]) => `<div class="alert bad"><svg class="ic"><use href="#i-info"/></svg><span>${t('conflict', { a: escapeHtml(a.courseId ? courseName(s, a.courseId) : a.title), b: escapeHtml(b.courseId ? courseName(s, b.courseId) : b.title) })} — ${t('daysShort')[a.day]} ${fmtTime(a.start)}</span></div>`).join('');
}

function renderNow() {
  const s = sem(); if (!s) return;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const today = s.schedule.filter(x => x.day === now.getDay()).sort((a, b) => slotMinutes(a.start) - slotMinutes(b.start));
  const current = today.find(x => slotMinutes(x.start) <= mins && mins < slotMinutes(x.end));
  const next = today.find(x => slotMinutes(x.start) > mins);
  const box = $('nowBox');
  const label = (x) => `<strong>${escapeHtml(x.courseId ? courseName(s, x.courseId) : x.title)}</strong> · ${fmtTime(x.start)}–${fmtTime(x.end)}${x.room ? ' · ' + escapeHtml(x.room) : ''}`;
  if (!today.length) box.innerHTML = `<span class="muted">${t('noClassesToday')}</span>`;
  else box.innerHTML = `${current ? `<div class="now-item live"><span class="badge">${t('nowClass')}</span> ${label(current)}</div>` : ''}${next ? `<div class="now-item"><span class="badge cat">${t('nextClass')}</span> ${label(next)}</div>` : ''}${!current && !next ? `<span class="muted">${t('noClassesToday')}</span>` : ''}`;
}

let editingSlot = null;
function openSlotModal(id) {
  const s = sem(); if (!s) return;
  editingSlot = id;
  const x = id ? s.schedule.find(y => y.id === id) : null;
  $('slotModalTitle').textContent = id ? t('editSlot') : t('addSlot');
  $('slotCourse').innerHTML = courseOptions(s, x ? x.courseId : '');
  $('slotTitle').value = x ? x.title : '';
  $('slotDay').innerHTML = dayOrder().map(d => `<option value="${d}" ${x && x.day === d ? 'selected' : ''}>${t('days')[d]}</option>`).join('');
  $('slotStart').value = x ? x.start : '09:00';
  $('slotEnd').value = x ? x.end : '10:30';
  $('slotRoom').value = x ? x.room : '';
  $('slotKind').innerHTML = Object.keys(KIND_CLASS).map(k => `<option value="${k}" ${x && x.kind === k ? 'selected' : ''}>${t('kinds.' + k)}</option>`).join('');
  $('slotDelete').hidden = !id;
  ctx.openModal('slotModal');
  setTimeout(() => $('slotCourse').focus(), 30);
}
function saveSlot() {
  const s = sem(); if (!s) return;
  const data = { courseId: $('slotCourse').value || null, title: $('slotTitle').value.trim(), day: Number($('slotDay').value), start: $('slotStart').value, end: $('slotEnd').value, room: $('slotRoom').value.trim(), kind: $('slotKind').value };
  if (!data.courseId && !data.title) { $('slotTitle').focus(); return; }
  if (slotMinutes(data.end) <= slotMinutes(data.start)) { $('slotEnd').focus(); $('slotEnd').classList.add('invalid'); setTimeout(() => $('slotEnd').classList.remove('invalid'), 1200); return; }
  if (editingSlot) S.updateSlot(s.id, editingSlot, data); else S.addSlot(s.id, data);
  ctx.closeModal('slotModal');
}

// ---------- المهام ----------
function renderTasks(s) {
  const g = groupTasks(s.tasks);
  const wrap = $('taskGroups');
  const order = ['overdue', 'today', 'week', 'later', 'noDate', 'done'];
  if (!s.tasks.length) { wrap.innerHTML = `<div class="empty-inline">${t('noTasks')}</div>`; return; }
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const daysTo = (due) => Math.round((new Date(due + 'T00:00:00') - t0) / 86400000);
  wrap.innerHTML = order.filter(k => g[k].length).map(k => `
    <div class="task-group ${k}">
      <h4>${t('taskGroups.' + k)} <span class="hint">${g[k].length}</span></h4>
      ${g[k].map(x => {
        const n = x.due ? daysTo(x.due) : null;
        const when = x.done || n == null ? (x.due ? formatDate(x.due + 'T00:00:00') : '') : n === 0 ? t('dueToday') : n < 0 ? t('overdueBy', { n: -n }) : t('dueIn', { n });
        return `<div class="task ${x.done ? 'done' : ''}" data-id="${escapeHtml(x.id)}">
          <input type="checkbox" ${x.done ? 'checked' : ''} aria-label="${t('markDone')}">
          <div class="task-main"><div class="task-title">${escapeHtml(x.title)}</div><div class="task-meta"><span class="badge cat">${t('taskTypes.' + x.type)}</span>${x.courseId ? `<span>${escapeHtml(courseName(s, x.courseId))}</span>` : ''}${when ? `<span class="${n != null && n < 0 && !x.done ? 'late' : ''}">${when}</span>` : ''}</div></div>
          <button class="iconbtn" data-act="edit" title="${t('edit')}"><svg class="ic"><use href="#i-edit"/></svg></button>
          <button class="iconbtn danger" data-act="del" title="${t('remove')}"><svg class="ic"><use href="#i-trash"/></svg></button>
        </div>`;
      }).join('')}
    </div>`).join('');
  wrap.querySelectorAll('.task').forEach(el => {
    const id = el.dataset.id;
    el.querySelector('input').onchange = (e) => S.updateTask(s.id, id, { done: e.target.checked });
    el.querySelector('[data-act="edit"]').onclick = () => openTaskModal(id);
    el.querySelector('[data-act="del"]').onclick = () => { const removed = S.deleteTask(s.id, id); if (removed) ctx.toast(t('deleted'), { action: t('undo'), onAction: () => S.addTask(s.id, removed) }); };
  });
}

let editingTask = null;
function openTaskModal(id) {
  const s = sem(); if (!s) return;
  editingTask = id;
  const x = id ? s.tasks.find(y => y.id === id) : null;
  $('taskModalTitle').textContent = id ? t('edit') : t('addTask');
  $('taskTitleIn').value = x ? x.title : '';
  $('taskCourse').innerHTML = courseOptions(s, x ? x.courseId : '');
  $('taskDue').value = x ? x.due : '';
  $('taskType').innerHTML = ['assignment', 'quiz', 'exam', 'project', 'other'].map(k => `<option value="${k}" ${x && x.type === k ? 'selected' : ''}>${t('taskTypes.' + k)}</option>`).join('');
  ctx.openModal('taskModal');
  setTimeout(() => $('taskTitleIn').focus(), 30);
}
function saveTask() {
  const s = sem(); if (!s) return;
  const data = { title: $('taskTitleIn').value.trim(), courseId: $('taskCourse').value || null, due: $('taskDue').value, type: $('taskType').value };
  if (!data.title) { $('taskTitleIn').focus(); return; }
  if (editingTask) S.updateTask(s.id, editingTask, data); else S.addTask(s.id, data);
  ctx.closeModal('taskModal');
}

/** ملخص «الأسبوع ده» لصفحة الحاسبة */
export function renderUpcoming(container) {
  const s = sem();
  if (!s || !s.tasks.length) { container.hidden = true; return; }
  const g = groupTasks(s.tasks);
  const list = [...g.overdue, ...g.today, ...g.week].slice(0, 5);
  container.hidden = false;
  container.innerHTML = `<div class="degree-head"><span>${t('upcomingTitle')}</span><a href="#schedule" class="hint">${t('nav_schedule')} →</a></div>` +
    (list.length ? `<ul class="upcoming">${list.map(x => `<li class="${g.overdue.includes(x) ? 'late' : ''}"><span>${escapeHtml(x.title)}</span><small>${x.due ? formatDate(x.due + 'T00:00:00') : ''}</small></li>`).join('')}</ul>` : `<p class="hint">${t('upcomingEmpty')}</p>`);
}

// ---------- التذكيرات ----------
const NOTIFIED_KEY = 'gpa.notified';
export function checkReminders(force) {
  if (!S.state.notifyTasks || !('Notification' in window) || Notification.permission !== 'granted') return;
  const s = sem(); if (!s) return;
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '{}'); } catch { /* ignore */ }
  seen = Object.fromEntries(Object.entries(seen).filter(([k]) => k.endsWith(':' + localISO())));   // امسح سجل الأيام اللي فاتت
  // قبل الموعد بـ notifyLead يوم (الافتراضي 1 = النهارده وبكرة)، وبعد notifyTime لو اتحدد. «force» بيتخطى الوقت.
  const now = new Date(), today = localISO(now);
  for (const x of tasksToRemind(s.tasks, now, S.state.notifyLead, force ? '' : S.state.notifyTime)) {
    const key = x.id + ':' + today;
    if (seen[key] && !force) continue;
    seen[key] = 1;
    try { new Notification(t('notifTitle'), { body: t('notifBody', { title: x.title, when: x.days === 0 ? t('dueToday') : formatDate(x.due + 'T00:00:00') }), icon: 'icons/icon-192.png' }); } catch { /* ignore */ }
  }
  try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify(seen)); } catch { /* ignore */ }
}

// ---------- الغياب ----------
function renderAttendance(s) {
  const wrap = $('attendanceList');
  const courses = s.courses.filter(c => c.mode !== 'w');
  if (!courses.length) { wrap.innerHTML = `<div class="empty-inline">${t('addCourses')}</div>`; return; }
  wrap.innerHTML = courses.map(c => {
    const a = s.attendance[c.id] || { absent: 0, max: 0 };
    const left = a.max - a.absent;
    const cls = !a.max ? '' : left < 0 || left === 0 ? 'over' : left === 1 ? 'warn' : 'ok';
    const msg = !a.max ? t('attendanceNoMax') : left < 0 ? t('attendanceOver') : left === 0 ? t('attendanceLast') : left === 1 ? t('attendanceWarn') : t('attendanceOk', { n: left });
    const pct = a.max ? Math.min(100, (a.absent / a.max) * 100) : 0;
    return `<div class="att ${cls}" data-id="${escapeHtml(c.id)}">
      <div class="att-head"><strong>${escapeHtml(c.name || t('course'))}</strong><span class="att-msg">${msg}</span></div>
      <div class="att-row">
        <label>${t('absences')} <span class="stepper"><button data-d="-1" aria-label="-">−</button><input type="number" min="0" class="att-abs" value="${a.absent}"><button data-d="1" aria-label="+">+</button></span></label>
        <label>${t('maxAbsences')} <input type="number" min="0" class="att-max" value="${a.max || ''}" placeholder="—"></label>
      </div>
      <div class="progress"><div class="progress-bar" style="width:${pct}%"></div></div>
    </div>`;
  }).join('');
  wrap.querySelectorAll('.att').forEach(el => {
    const id = el.dataset.id;
    const abs = el.querySelector('.att-abs'), max = el.querySelector('.att-max');
    abs.onchange = () => S.setAttendance(s.id, id, { absent: Number(abs.value) });
    max.onchange = () => S.setAttendance(s.id, id, { max: Number(max.value) });
    el.querySelectorAll('.stepper button').forEach(b => { b.onclick = () => { const a = s.attendance[id] || { absent: 0, max: 0 }; S.setAttendance(s.id, id, { absent: Math.max(0, a.absent + Number(b.dataset.d)) }); }; });
  });
}
