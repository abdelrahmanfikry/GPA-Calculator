// نقطة الدخول: ربط الحالة بالواجهة.
import * as S from './store.js';
import { PRESETS, presetScale, sortedGrades, pointsMap, normalizeScale } from './scales.js';
import { coursePoints, coursePercent, coursePassed, letterForPercent, letterForPoints, semesterStats, cumulativeFor, requiredGPA, spreadTarget, isPending, validPrior, roundTo, fmtUp, fmtDown, signed, meets, creditsNeeded, retakeEffect, standing, percentOf, fmt, isGraded, replacedCourseIds, parseBulk, trend, probabilityReach } from './gpa.js';
import { t, setLang, getLang, applyTranslations } from './i18n.js';
import * as cloud from './cloud.js';
import { exportCSV, exportJSON, readJSONFile, shareURL, renderReport, escapeHtml, download } from './export.js';
import { answer } from './assistant.js';
import { renderInsights, destroyInsightsCharts } from './insights.js';
import { initTools, renderTools } from './tools.js';
import { renderShareCard } from './share.js';
import { initSchedule, renderSchedule, renderUpcoming, checkReminders } from './schedule.js';
import { initPlan, renderPlan } from './plan.js';
import { exportXLSX, exportPDF } from './export-more.js';
import { initExtras } from './extras.js';
import { renderSkyline } from './skyline.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['calc', 'schedule', 'semesters', 'insights', 'planner', 'plan', 'tools', 'report', 'settings', 'admin'];
let currentView = 'calc';
let miniChart = null;
let trendChart = null;

const cumNow = () => cumulativeFor(S.state);
const excludedNow = () => replacedCourseIds(S.state.semesters, S.state.retakePolicy, S.state.scale, S.state.rawMethod);

// ================= أدوات واجهة =================
let shownView = '';
function toast(msg, { type = '', action, onAction, ms = 3200 } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action;
    b.onclick = () => { onAction && onAction(); el.remove(); };
    el.appendChild(b);
  }
  el.dataset.at = Date.now();
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
}

let lastFocus = null;
function openModal(id) {
  lastFocus = document.activeElement;
  const m = $(id); m.hidden = false; document.body.style.overflow = 'hidden';
  const f = m.querySelector('input:not([type=hidden]), select, textarea, button:not(.modal-close)');
  if (f) setTimeout(() => f.focus(), 20);
  m.onkeydown = (e) => {
    if (e.key !== 'Tab') return;
    const els = [...m.querySelectorAll('input, select, textarea, button, a[href]')].filter(x => !x.disabled && !x.hidden && x.offsetParent !== null);
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
}
function closeModal(id) { $(id).hidden = true; if (!document.querySelector('.modal-bg:not([hidden])')) { document.body.style.overflow = ''; if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch { /* ignore */ } } } }

function confirmDialog(text, { title = '', okLabel, danger = true } = {}) {
  return new Promise(resolve => {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    const ok = $('confirmOk');
    ok.textContent = okLabel || t('confirm');
    ok.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    openModal('confirmModal');
    const done = (v) => { closeModal('confirmModal'); ok.onclick = null; $('confirmCancel').onclick = null; resolve(v); };
    ok.onclick = () => done(true);
    $('confirmCancel').onclick = () => done(false);
    ok.focus();
  });
}

function promptDialog(title, value = '', type = 'text') {
  return new Promise(resolve => {
    $('promptTitle').textContent = title;
    const input = $('promptInput');
    input.type = type; input.value = value; input.step = type === 'number' ? '0.01' : '';
    openModal('promptModal');
    setTimeout(() => { input.focus(); input.select(); }, 30);
    const done = (v) => { closeModal('promptModal'); $('promptForm').onsubmit = null; $('promptCancel').onclick = null; resolve(v); };
    $('promptForm').onsubmit = (e) => { e.preventDefault(); done(input.value.trim()); };
    $('promptCancel').onclick = () => done(null);
  });
}

// ================= المظهر واللغة =================
function effectiveTheme() {
  if (S.state.theme === 'auto') return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return S.state.theme;
}
function applyTheme() {
  const th = effectiveTheme();
  document.documentElement.setAttribute('data-theme', th);
  $('themeBtn').innerHTML = `<svg class="ic"><use href="#${th === 'dark' ? 'i-sun' : 'i-moon'}"/></svg>`;
  if (miniChart) renderMiniChart();
  if (trendChart) renderTrendChart();
  if (currentView === 'insights') renderInsights($('insightsBody'));
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.state.theme === 'auto') applyTheme(); });

function applyLang() {
  setLang(S.state.lang);
  applyTranslations();
  $('langCode').textContent = S.state.lang === 'ar' ? 'EN' : 'ع';
  document.title = S.state.lang === 'ar' ? 'حاسبة المعدل — GPA Calculator' : 'GPA Calculator — حاسبة المعدل';
  renderAll();
  renderAuthUI(cloud.user());
  renderAssistantQuick();
  if (currentView === 'tools') renderTools();
}

// ================= التنقل =================
function route() {
  let hash = location.hash.replace('#', '');
  if (hash.startsWith('share=')) { handleShare(hash.slice(6)); return; }
  if (hash.startsWith('s=')) { handleShortLink(hash.slice(2)); return; }
  if (S.inPreview()) hash = 'report';
  if (!VIEWS.includes(hash)) hash = 'calc';
  currentView = hash;
  // رسالة شاشة ما تفضلش مغطية الشاشة اللي بعدها (إلا لو فيها زرار تراجع)
  if (shownView !== hash) { shownView = hash; document.querySelectorAll('#toasts .toast').forEach(el => { if (!el.querySelector('button') && Date.now() - el.dataset.at > 400) el.remove(); }); }
  VIEWS.forEach(v => { $(`view-${v}`).hidden = v !== hash; });
  document.querySelectorAll('#mainnav a, #tabbar a').forEach(a => { const on = a.dataset.view === hash; a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('tabMore').classList.toggle('active', !document.querySelector(`#tabbar a[data-view="${hash}"]`));
  toggleNav(false);
  renderView(hash);
}

function toggleNav(open) { $('mainnav').classList.toggle('open', open); $('tabMore').setAttribute('aria-expanded', String(open)); }

function renderView(v) {
  if (v === 'schedule') renderSchedule();
  if (v === 'plan') renderPlan();
  if (v === 'admin') renderAdmin();
  if (v === 'insights') renderCohort();
  if (v === 'semesters') { renderSemTable(); renderSkylineAll(); renderTrendChart(); }
  if (v === 'insights') renderInsights($('insightsBody'));
  if (v === 'planner') { renderPlanner(); renderRetake(); renderWhatIf(true); }
  if (v === 'tools') renderTools();
  if (v === 'report') renderReport($('reportBody'));
  if (v === 'settings') { renderScaleEditor(); renderSettings(); }
  if (v === 'calc') renderMiniChart();
}

// ================= الرسم =================
function renderAll() {
  renderSemChips();
  renderEditor();
  renderSummary();
  renderUndo();
  if (currentView !== 'calc') renderView(currentView);
}

function renderUndo() {
  $('undoBtn').disabled = !S.canUndo();
  $('redoBtn').disabled = !S.canRedo();
}

function renderSemChips() {
  const wrap = $('semChips');
  wrap.innerHTML = '';
  S.state.semesters.forEach(sem => {
    const st = semesterStats(sem, S.state.scale, S.state.rawMethod);
    const b = document.createElement('button');
    b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(sem.id === S.state.activeSemesterId));
    b.className = 'chip' + (sem.id === S.state.activeSemesterId ? ' active' : '');
    b.innerHTML = `<span>${escapeHtml(sem.name)}</span>${st.gpa != null ? `<span class="gpa">${fmt(st.gpa)}</span>` : ''}`;
    b.onclick = () => { S.setActive(sem.id); };
    wrap.appendChild(b);
  });
  const active = wrap.querySelector('.chip.active');
  if (active) active.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

function renderEditor() {
  const sem = S.activeSemester();
  $('semEmpty').hidden = !!sem;
  $('semBody').hidden = !sem;
  if (!sem) return;
  const nameEl = $('semName');
  if (nameEl.value !== sem.name) nameEl.value = sem.name;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('active', b.dataset.mode === S.state.defaultMode));
  const list = $('courseList');
  list.innerHTML = '';
  if (!sem.courses.length) list.innerHTML = `<div class="empty-inline">${t('addCourses')}</div>`;
  const excluded = excludedNow();
  sem.courses.forEach(c => list.appendChild(courseRow(sem, c, excluded)));
  $('courseNames').innerHTML = S.courseNames().map(n => `<option value="${escapeHtml(n)}">`).join('');
}

function gradeOptions(selected) {
  const known = S.state.scale.grades.some(g => g.key === selected);
  return `<option value="" ${known ? '' : 'selected'}>${t('pickGrade')}</option>` + sortedGrades(S.state.scale).map(g => `<option value="${escapeHtml(g.key)}" ${g.key === selected ? 'selected' : ''}>\u2066${escapeHtml(g.key)}\u2069</option>`).join('');
}

function modeOptions(mode) {
  return ['letter', 'numeric', 'raw', 'pf', 'w'].map(m => `<option value="${m}" ${mode === m ? 'selected' : ''}>${t('modeShort.' + m)}</option>`).join('');
}

function courseRow(sem, c, excluded) {
  const row = document.createElement('div');
  row.className = 'course-row' + (excluded.has(c.id) || c.mode === 'w' ? ' excluded' : '');
  row.dataset.id = c.id;
  let gradeHtml = '';
  if (c.mode === 'letter') {
    gradeHtml = `<select class="c-grade" aria-label="${t('grade')}">${gradeOptions(c.grade)}</select>`;
  } else if (c.mode === 'numeric') {
    gradeHtml = `<input class="c-grade" type="number" inputmode="decimal" step="0.01" min="0" max="${S.state.scale.max}" placeholder="${t('gradePointsPh')}" value="${escapeHtml(c.grade)}" aria-label="${t('grade')}">`;
  } else if (c.mode === 'raw') {
    gradeHtml = `<input class="c-raw" type="number" inputmode="decimal" step="0.5" min="0" placeholder="${t('score')}" value="${escapeHtml(c.rawScore)}" aria-label="${t('score')}"><span class="sep">/</span><input class="c-total" type="number" inputmode="decimal" step="1" min="1" placeholder="${t('total')}" value="${escapeHtml(c.rawTotal)}" aria-label="${t('total')}">`;
  } else if (c.mode === 'pf') {
    gradeHtml = `<select class="c-grade" aria-label="${t('grade')}"><option value="P" ${c.grade !== 'F' ? 'selected' : ''}>${t('pass')}</option><option value="F" ${c.grade === 'F' ? 'selected' : ''}>${t('fail')}</option></select>`;
  } else {
    gradeHtml = `<span class="w-label">${t('withdrawn')}</span>`;
  }
  const meta = [];
  if (c.retakeOf) meta.push(`<span class="badge">${t('retakeBadge')}</span>`);
  if (c.category) meta.push(`<span class="badge cat">${t('categories.' + c.category)}</span>`);
  if (c.note) meta.push(`<span class="note-txt" title="${escapeHtml(c.note)}">${escapeHtml(c.note)}</span>`);
  row.innerHTML = `
    <div class="name-wrap">
      <input class="c-name" type="text" maxlength="120" list="courseNames" placeholder="${t('courseNamePh')}" value="${escapeHtml(c.name)}" aria-label="${t('course')}">
      <div class="name-meta">${meta.join('')}</div>
    </div>
    <div class="grade-cell">
      <select class="mode" aria-label="${t('inputKind')}">${modeOptions(c.mode)}</select>
      ${gradeHtml}
    </div>
    <input class="c-credits" type="number" inputmode="decimal" step="0.5" min="0.5" max="12" value="${escapeHtml(c.credits)}" aria-label="${t('credits')}">
    <span class="pts"></span>
    <div class="row-actions">
      <button class="iconbtn ${c.note || c.category || c.retakeOf ? 'has-note' : ''}" data-act="info" title="${t('details')}" aria-label="${t('details')}"><svg class="ic"><use href="#i-info"/></svg></button>
      <button class="iconbtn" data-act="dup" title="${t('duplicate')}" aria-label="${t('duplicate')}"><svg class="ic"><use href="#i-copy"/></svg></button>
      <button class="iconbtn danger" data-act="del" title="${t('remove')}" aria-label="${t('remove')}"><svg class="ic"><use href="#i-trash"/></svg></button>
    </div>`;

  const patch = (p) => S.updateCourse(sem.id, c.id, p);
  row.querySelector('.c-name').addEventListener('input', e => patch({ name: e.target.value }));
  row.querySelector('.c-credits').addEventListener('input', e => patch({ credits: e.target.value === '' ? '' : Number(e.target.value) }));
  const g = row.querySelector('.c-grade');
  if (g) g.addEventListener(g.tagName === 'SELECT' ? 'change' : 'input', e => patch({ grade: e.target.value }));
  const raw = row.querySelector('.c-raw');
  if (raw) {
    raw.addEventListener('input', e => patch({ rawScore: e.target.value === '' ? '' : Number(e.target.value) }));
    row.querySelector('.c-total').addEventListener('input', e => patch({ rawTotal: e.target.value === '' ? '' : Number(e.target.value) }));
  }
  row.querySelector('.mode').addEventListener('change', e => {
    const cur = currentCourse(sem, c.id);
    S.updateCourse(sem.id, c.id, convertCourse(cur, e.target.value));
    const fresh = courseRow(sem, currentCourse(sem, c.id), excludedNow());
    row.replaceWith(fresh);
    fresh.querySelector('.c-grade, .c-raw')?.focus();
  });
  row.querySelector('[data-act="info"]').onclick = () => openCourseModal(sem, c.id);
  row.querySelector('[data-act="dup"]').onclick = () => S.duplicateCourse(sem.id, c.id);
  row.querySelector('[data-act="del"]').onclick = () => {
    const res = S.deleteCourse(sem.id, c.id);
    if (res) toast(t('deleted'), { action: t('undo'), onAction: () => S.restoreCourse(sem.id, res.removed, res.idx) });
  };
  row.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.ctrlKey && e.target.tagName !== 'SELECT') {
      e.preventDefault();
      const next = row.nextElementSibling;
      if (next && next.classList.contains('course-row')) next.querySelector('.c-name').focus();
      else addCourse();
    }
  });
  updateRowPoints(row, currentCourse(sem, c.id) || c);
  return row;
}

function currentCourse(sem, id) {
  const s = S.state.semesters.find(x => x.id === sem.id);
  return s ? s.courses.find(x => x.id === id) : null;
}

function updateRowPoints(row, c) {
  const el = row.querySelector('.pts');
  const cr = Number(c.credits);
  if (!isGraded(c)) {
    row.classList.toggle('invalid', !(cr > 0));
    el.className = 'pts na'; el.textContent = c.mode === 'w' ? '—' : c.grade === 'F' ? t('fail') : t('pass'); el.title = t('notCounted');
    return;
  }
  const p = coursePoints(c, S.state.scale, S.state.rawMethod);
  const valid = p != null && !Number.isNaN(cr) && cr > 0;
  const waiting = isPending(c) && cr > 0;
  row.classList.toggle('invalid', !valid && !waiting);
  row.classList.toggle('waiting', waiting);
  if (p == null) { el.textContent = '—'; el.className = 'pts na'; return; }
  el.className = 'pts';
  let txt = fmt(p);
  if (c.mode === 'raw') {
    const pct = coursePercent(c);
    const letter = letterForPercent(pct, S.state.scale);
    el.title = `${fmt(pct, 1)}%${letter ? ' · ' + letter : ''}`;
    txt = `${fmt(p)}<small style="display:block;font-size:.7rem;color:var(--text-3)">${letter || fmt(pct, 0) + '%'}</small>`;
  }
  el.innerHTML = txt;
}

/** تحويل مادة لوضع إدخال آخر مع الحفاظ على القيمة قدر الإمكان */
function convertCourse(c, mode) {
  const scale = S.state.scale;
  const p = isGraded(c) ? coursePoints(c, scale, S.state.rawMethod) : null;
  // الدرجة الخام الأصلية بتفضل محفوظة، فالرجوع لوضع «خام» ما يحوّلش 88 لـ 85
  const out = { mode, grade: '', rawScore: c.rawScore, rawTotal: c.rawTotal || 100 };
  if (mode === 'letter') {
    out.grade = p != null ? letterForPoints(p, scale) : '';
  } else if (mode === 'numeric') {
    out.grade = p != null ? String(Math.round(p * 100) / 100) : '';
  } else if (mode === 'raw') {
    const kept = coursePoints({ mode: 'raw', rawScore: c.rawScore, rawTotal: c.rawTotal }, scale, S.state.rawMethod);
    if (p == null || kept == null || Math.abs(kept - p) > 0.005) {
      const g = p == null ? null : scale.grades.find(x => Math.abs(x.points - p) < 1e-9 && x.minPercent != null);
      out.rawTotal = 100;
      out.rawScore = p == null ? '' : g ? g.minPercent : Math.round((p / scale.max) * 100);
    }
  } else if (mode === 'pf') {
    out.grade = 'P';
  }
  return out;
}

function focusCourse(id) {
  const row = document.querySelector(`.course-row[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1200);
  (row.querySelector('.c-grade, .c-raw') || row.querySelector('.c-name')).focus({ preventScroll: true });
}

function renderSkylineAll() {
  const cum = cumNow();
  const max = S.state.scale.max;
  const items = cum.perSemester.filter(p => p.gpa != null).map(p => ({ id: p.id, name: p.name, credits: p.credits, points: p.gpa, fail: standing(p.gpa, max) === 'fail', tag: fmt(p.gpa) }));
  if (cum.prior) items.unshift({ id: '', name: t('priorTitle'), credits: cum.prior.credits, points: cum.prior.gpa, tag: fmt(cum.prior.gpa) });
  $('allSkyPanel').hidden = items.length < 2;
  renderSkyline($('skylineAll'), items, { max, line: cum.gpa, note: t('skyAllNote'), onPick: (id) => { if (!id) { openPriorModal(); return; } S.setActive(id); location.hash = 'calc'; } });
}

// ---- السجل السابق ----
function openPriorModal() {
  const p = S.state.prior || {};
  $('priorGpa').value = p.gpa ?? ''; $('priorCredits').value = p.credits ?? '';
  $('priorGpa').max = S.state.scale.max; $('priorError').textContent = '';
  $('priorRemove').hidden = !S.state.prior;
  $('priorRemove').onclick = () => { closeModal('priorModal'); S.setSetting('prior', null); toast(t('deleted'), { action: t('undo'), onAction: () => S.undo() }); };
  $('priorForm').onsubmit = (e) => {
    e.preventDefault();
    const next = validPrior({ gpa: $('priorGpa').value, credits: $('priorCredits').value }, S.state.scale);
    if (!next) { $('priorError').textContent = t('priorBad', { max: S.state.scale.max }); return; }
    closeModal('priorModal'); S.setSetting('prior', next); toast(t('saved'), { type: 'ok' });
  };
  openModal('priorModal');
}

function renderSummary() {
  const sem = S.activeSemester();
  const cum = cumNow();
  const ps = sem ? cum.perSemester.find(p => p.id === sem.id) : null;
  const st = ps || { gpa: null, credits: 0, invalid: 0, raw: null, delta: null, attempted: 0 };
  const max = S.state.scale.max;
  $('scaleMax1').textContent = max;
  $('semGpa').textContent = fmt(st.gpa);
  $('cumGpa').textContent = fmt(cum.gpa);
  $('semPct').textContent = st.gpa == null ? '—' : fmt(percentOf(st.gpa, max), 1) + '%';
  $('semCredits').textContent = roundTo(st.credits);
  $('cumCredits').textContent = roundTo(cum.credits);
  $('priorText').textContent = cum.prior ? t('priorLine', { gpa: fmt(cum.prior.gpa), credits: cum.prior.credits }) : t('priorAdd');
  $('priorBtn').classList.toggle('has', !!cum.prior);
  const ex = excludedNow();
  renderSkyline($('skyline'), sem ? sem.courses.filter(isGraded).map(c => {
    const p = coursePoints(c, S.state.scale, S.state.rawMethod);
    return { id: c.id, name: c.name, credits: Number(c.credits) || 0, points: p, fail: p != null && !coursePassed(c, S.state.scale, S.state.rawMethod), off: ex.has(c.id), tag: c.mode === 'letter' ? c.grade : p == null ? '' : letterForPoints(p, S.state.scale) };
  }).filter((x, i, l) => x.points != null || l.length) : [], { max, line: st.gpa, note: t('skyNote'), onPick: focusCourse });
  const stKey = standing(st.gpa, max);
  const badge = $('standingBadge');
  badge.textContent = stKey ? t('standing.' + stKey) : '';
  badge.className = 'standing-badge' + (stKey ? ' st-' + stKey : '');
  $('standingMsg').textContent = t('standingMsg.' + (stKey || 'none'));

  // الفرق عن الفصل السابق
  const d = $('semDelta');
  d.hidden = st.delta == null;
  if (st.delta != null) {
    const dir = st.delta > 0.001 ? 'up' : st.delta < -0.001 ? 'down' : 'flat';
    d.className = 'delta-line ' + dir;
    d.textContent = `\u2066${st.delta > 0 ? '+' : ''}${fmt(st.delta)}\u2069 ${t('vsPrev')}`;
  }
  // هدف الفصل
  const gl = $('goalLine');
  gl.hidden = !(sem && sem.goal != null && st.gpa != null);
  if (!gl.hidden) {
    const ok = meets(st.gpa, sem.goal);
    gl.className = 'goal-line' + (ok ? ' ok' : '');
    gl.textContent = ok ? t('goalReached', { goal: fmt(sem.goal) }) : t('goalRemaining', { goal: fmt(sem.goal), diff: fmt(sem.goal - st.gpa) });
  }
  // تنبيهات
  const alerts = [];
  const bad = st.invalid - (st.pending || 0);
  if (bad > 0) alerts.push(['warn', t('invalidRows', { n: bad })]);
  if (st.pending) alerts.push(['info', t('pendingNote', { n: st.pending, c: st.pendingCredits })]);
  if (S.state.maxCredits > 0 && st.attempted > S.state.maxCredits) alerts.push(['warn', t('overload', { n: st.attempted, max: S.state.maxCredits })]);
  if (cum.gpa != null && S.state.probationThreshold > 0 && !meets(cum.gpa, S.state.probationThreshold)) alerts.push(['bad', t('probation', { t: fmt(S.state.probationThreshold) })]);
  else if (cum.gpa != null && S.state.honorsThreshold > 0 && meets(cum.gpa, S.state.honorsThreshold) && cum.credits >= 12) alerts.push(['good', t('honorsAlert', { t: fmt(S.state.honorsThreshold) })]);
  if (cum.excludedCount) alerts.push(['info', t('replacedNote', { n: cum.excludedCount })]);
  $('alerts').innerHTML = alerts.map(([k, m]) => `<div class="alert ${k}"><svg class="ic"><use href="#i-info"/></svg><span>${m}</span></div>`).join('');

  const rt = $('rawTotal');
  rt.hidden = !st.raw;
  if (st.raw) rt.innerHTML = `${t('total')}: <strong>${st.raw.score} / ${st.raw.total}</strong> (${fmt((st.raw.score / st.raw.total) * 100, 1)}%)`;

  // تقدّم التخرج
  const box = $('degreeBox');
  box.hidden = !(S.state.degreeCredits > 0);
  if (!box.hidden) {
    const pct = Math.min(100, (cum.earned / S.state.degreeCredits) * 100);
    $('degreePct').textContent = `${cum.earned} / ${S.state.degreeCredits} (${fmt(pct, 0)}%)`;
    $('degreeBar').style.width = pct + '%';
    const rem = Math.max(0, S.state.degreeCredits - cum.earned);
    const avg = cum.perSemester.length ? cum.termAttempted / cum.perSemester.length : 0;
    $('degreeText').textContent = rem === 0 ? t('degreeDone') : `${t('degreeRemaining', { n: rem })}${avg > 0 ? ' · ' + t('degreeSemLeft', { n: Math.ceil(rem / avg), avg: fmt(avg, 0) }) : ''}`;
  }

  renderUpcoming($('upcomingBox'));

  document.querySelectorAll('#semChips .chip').forEach((chip, i) => {
    const s = S.state.semesters[i];
    if (!s) return;
    const g = semesterStats(s, S.state.scale, S.state.rawMethod).gpa;
    const gEl = chip.querySelector('.gpa');
    if (g == null) { if (gEl) gEl.remove(); }
    else if (gEl) gEl.textContent = fmt(g);
    else { const sp = document.createElement('span'); sp.className = 'gpa'; sp.textContent = fmt(g); chip.appendChild(sp); }
  });
  if (currentView === 'calc') renderMiniChart(cum);
}

// ================= الرسوم البيانية =================
function chartColors() {
  const cs = getComputedStyle(document.documentElement);
  return { primary: cs.getPropertyValue('--primary').trim(), text: cs.getPropertyValue('--text-2').trim(), grid: cs.getPropertyValue('--border').trim(), success: cs.getPropertyValue('--success').trim(), warning: cs.getPropertyValue('--warning').trim() };
}

function renderMiniChart(cum) {
  if (!window.Chart) { $('miniChart').parentElement.hidden = true; return; }
  cum = cum || cumNow();
  const data = cum.perSemester.filter(p => p.gpa != null);
  const canvas = $('miniChart');
  canvas.parentElement.hidden = data.length < 2;
  if (data.length < 2) { if (miniChart) { miniChart.destroy(); miniChart = null; } return; }
  const c = chartColors();
  const cfg = {
    type: 'line',
    data: { labels: data.map(p => p.name), datasets: [
      { data: data.map(p => p.gpa), borderColor: c.primary, backgroundColor: c.primary + '22', fill: true, tension: 0, pointRadius: 3 },
      { data: data.map(p => p.cumulative), borderColor: c.success, borderDash: [4, 4], tension: 0, pointRadius: 0 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { rtl: getLang() === 'ar' } }, scales: { x: { display: false }, y: { min: 0, max: S.state.scale.max, ticks: { color: c.text, font: { size: 10 } }, grid: { color: c.grid } } } },
  };
  if (miniChart) { miniChart.data = cfg.data; miniChart.options = cfg.options; miniChart.update(); }
  else miniChart = new Chart(canvas, cfg);
}

function renderTrendChart() {
  $('trendChart').closest('.panel').hidden = !window.Chart;   // المكتبة ما حمّلتش (بدون نت): رسمة السجل فوق كفاية
  if (!window.Chart) return;
  const cum = cumNow();
  const data = cum.perSemester;
  const c = chartColors();
  const datasets = [
    { type: 'bar', label: t('trendSem'), data: data.map(p => p.gpa), backgroundColor: c.primary + 'aa', borderRadius: 2, order: 3 },
    { type: 'line', label: t('trendCum'), data: data.map(p => p.cumulative), borderColor: c.success, backgroundColor: c.success, tension: 0, order: 1 },
  ];
  if (data.some(p => p.goal != null)) datasets.push({ type: 'line', label: t('goalLine'), data: data.map(p => p.goal), borderColor: c.warning, borderDash: [6, 4], pointStyle: 'triangle', pointRadius: 5, backgroundColor: c.warning, order: 2, spanGaps: true });
  const cfg = {
    type: 'bar',
    data: { labels: data.map(p => p.name), datasets },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: c.text, font: { family: 'IBM Plex Sans Arabic' } }, rtl: getLang() === 'ar' } }, scales: { x: { ticks: { color: c.text }, grid: { display: false } }, y: { min: 0, max: S.state.scale.max, ticks: { color: c.text }, grid: { color: c.grid } } } },
  };
  if (trendChart) { trendChart.data = cfg.data; trendChart.options = cfg.options; trendChart.update(); }
  else trendChart = new Chart($('trendChart'), cfg);
}

// ================= جدول الفصول =================
function renderSemTable() {
  const cum = cumNow();
  const tbody = $('semTable').querySelector('tbody');
  const tfoot = $('semTable').querySelector('tfoot');
  tbody.innerHTML = '';
  if (!cum.perSemester.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">${t('noSemesters')}</td></tr>`;
    tfoot.innerHTML = '';
    return;
  }
  cum.perSemester.forEach((p, i) => {
    const tr = document.createElement('tr');
    if (p.id === S.state.activeSemesterId) tr.classList.add('active');
    const delta = p.delta == null ? '—' : `<span class="delta ${p.delta >= 0 ? 'up' : 'down'}">${signed(p.delta)}</span>`;
    const goal = p.goal == null ? '—' : fmt(p.goal);
    tr.innerHTML = `<td>${i + 1}</td><td><strong>${escapeHtml(p.name)}</strong></td><td>${p.count}</td><td class="num">${p.credits}</td><td class="num">${fmt(p.gpa)}</td><td class="num">${delta}</td><td class="num">${fmt(p.cumulative)}</td><td class="td-goal ${p.goal != null && meets(p.gpa, p.goal) ? 'ok' : ''}">${goal}</td>
      <td><div class="actions">
        <button class="iconbtn" data-act="open" title="${t('edit')}"><svg class="ic"><use href="#i-edit"/></svg></button>
        <button class="iconbtn" data-act="dup" title="${t('duplicateSemester')}"><svg class="ic"><use href="#i-copy"/></svg></button>
        <button class="iconbtn" data-act="up" aria-label="${t('moveUp')}" ${i === 0 ? 'disabled' : ''}><svg class="ic"><use href="#i-up"/></svg></button>
        <button class="iconbtn" data-act="down" aria-label="${t('moveDown')}" ${i === cum.perSemester.length - 1 ? 'disabled' : ''}><svg class="ic"><use href="#i-down"/></svg></button>
        <button class="iconbtn danger" data-act="del" title="${t('deleteSemester')}"><svg class="ic"><use href="#i-trash"/></svg></button>
      </div></td>`;
    tr.querySelector('[data-act="open"]').onclick = () => { S.setActive(p.id); location.hash = 'calc'; };
    tr.querySelector('[data-act="dup"]').onclick = () => { S.duplicateSemester(p.id, t('semesterCopy', { name: p.name })); };
    tr.querySelector('[data-act="up"]').onclick = () => S.moveSemester(p.id, -1);
    tr.querySelector('[data-act="down"]').onclick = () => S.moveSemester(p.id, 1);
    tr.querySelector('[data-act="del"]').onclick = () => deleteSemester(p.id);
    tbody.appendChild(tr);
  });
  if (cum.prior) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>0</td><td><strong>${t('priorTitle')}</strong></td><td>—</td><td class="num">${cum.prior.credits}</td><td class="num">${fmt(cum.prior.gpa)}</td><td>—</td><td class="num">${fmt(cum.prior.gpa)}</td><td>—</td><td><div class="actions"><button class="iconbtn" title="${t('edit')}" aria-label="${t('edit')}"><svg class="ic"><use href="#i-edit"/></svg></button></div></td>`;
    tr.querySelector('button').onclick = openPriorModal;
    tbody.prepend(tr);
  }
  // أسماء للخلايا: على الموبايل كل فصل بيتعرض كبطاقة، ومعدله وتراكميه جنب اسمه
  const cells = [['s-no'], ['s-name'], ['s-count'], ['s-cr', 'credits'], ['s-gpa', 'semesterGPA'], ['s-delta', 'vsPrev'], ['s-cum', 'cgpaShort'], ['s-goal', 'semesterGoal'], ['s-act']];
  tbody.querySelectorAll('tr').forEach(tr => [...tr.children].forEach((td, i) => { td.classList.add(cells[i][0]); if (cells[i][1]) td.dataset.l = t(cells[i][1]); }));
  tfoot.innerHTML = `<tr><td colspan="3">${t('cumulativeGPA')}</td><td class="num">${cum.credits}</td><td></td><td></td><td class="num">${fmt(cum.gpa)}</td><td colspan="2"></td></tr>`;
}

async function deleteSemester(id) {
  if (!(await confirmDialog(t('confirmDeleteSemester'), { okLabel: t('remove') }))) return;
  const res = S.deleteSemester(id);
  if (res) toast(t('deleted'), { action: t('undo'), onAction: () => S.restoreSemester(res.removed, res.idx) });
}

// ---- فصل جديد (نافذة الترم/السنة) ----
function guessNextTerm() {
  const now = new Date();
  const m = now.getMonth();
  const term = m >= 8 || m <= 0 ? 'fall' : m <= 4 ? 'spring' : 'summer';
  return { term, year: now.getFullYear() - (m === 0 ? 1 : 0) };   // يناير لسه تبع ترم الخريف اللي فات
}
function openNewSemModal() {
  const g = guessNextTerm();
  $('nsTerm').value = g.term; $('nsYear').value = g.year; $('nsGoal').value = '';
  const sync = () => { $('nsName').value = t('termName', { term: t('termNames.' + $('nsTerm').value), year: $('nsYear').value }); };
  $('nsTerm').onchange = sync; $('nsYear').oninput = sync; sync();
  openModal('newSemModal');
  setTimeout(() => $('nsName').select(), 30);
  $('newSemForm').onsubmit = (e) => {
    e.preventDefault();
    const name = $('nsName').value.trim() || t('defaultSemesterName', { n: S.state.semesters.length + 1 });
    const goal = $('nsGoal').value === '' ? null : Number($('nsGoal').value);
    closeModal('newSemModal');
    S.addSemester(name, goal);
    if (currentView !== 'calc') location.hash = 'calc';
  };
}

function addCourse(mode) {
  const sem = S.activeSemester();
  if (!sem) { openNewSemModal(); return; }
  const c = S.addCourse(S.state.activeSemesterId, mode);
  if (c) setTimeout(() => { const row = document.querySelector(`.course-row[data-id="${escapeHtml(c.id)}"] .c-name`); if (row) row.focus(); }, 30);
}

// ---- تفاصيل المادة ----
function openCourseModal(sem, courseId) {
  const c = currentCourse(sem, courseId);
  if (!c) return;
  $('cmTitle').textContent = `${c.name || t('course')} — ${sem.name}`;
  $('cmCategory').value = c.category || '';
  $('cmCode').value = c.code || '';
  $('cmNote').value = c.note || '';
  // المواد السابقة (في فصول قبل هذا الفصل) المرشحة للإعادة
  const idx = S.state.semesters.indexOf(sem);
  const opts = [`<option value="">${t('retakeNone')}</option>`];
  for (let i = 0; i < idx; i++) {
    for (const o of S.state.semesters[i].courses) {
      if (!isGraded(o)) continue;
      const same = o.name.trim() && o.name.trim().toLowerCase() === c.name.trim().toLowerCase();
      opts.push(`<option value="${escapeHtml(o.id)}" ${c.retakeOf === o.id ? 'selected' : ''}>${same ? '★ ' : ''}${escapeHtml(o.name || '—')} (\u2066${escapeHtml(o.mode === 'raw' ? o.rawScore + '/' + o.rawTotal : o.grade)}\u2069) — ${escapeHtml(S.state.semesters[i].name)}</option>`);
    }
  }
  $('cmRetake').innerHTML = opts.join('');
  $('cmRetake').disabled = opts.length === 1;
  const patch = (p) => S.updateCourse(sem.id, c.id, p);
  $('cmCategory').onchange = e => patch({ category: e.target.value });
  $('cmCode').oninput = e => patch({ code: e.target.value.trim() });
  $('cmNote').oninput = e => patch({ note: e.target.value });
  $('cmRetake').onchange = e => patch({ retakeOf: e.target.value || null });
  $('cmUp').onclick = () => S.moveCourse(sem.id, c.id, -1);
  $('cmDown').onclick = () => S.moveCourse(sem.id, c.id, 1);
  openModal('courseModal');
}

// ---- لصق مواد ----
function openPasteModal() {
  const sem = S.activeSemester();
  if (!sem) { openNewSemModal(); return; }
  $('pasteText').value = '';
  $('pastePreview').textContent = '';
  openModal('pasteModal');
  setTimeout(() => $('pasteText').focus(), 30);
  const preview = () => { const rows = parseBulk($('pasteText').value, S.state.scale); $('pastePreview').textContent = rows.length ? t('pasteAdded', { n: rows.length }).replace(/^[^0-9]*/, '') && `${rows.length} ✓` : ''; return rows; };
  $('pasteText').oninput = preview;
  $('pasteAdd').onclick = () => {
    const rows = preview();
    if (!rows.length) { toast(t('pasteNone'), { type: 'err' }); return; }
    S.addCourses(sem.id, rows);
    closeModal('pasteModal');
    toast(t('pasteAdded', { n: rows.length }), { type: 'ok' });
  };
}

// ================= المخطِّط =================
function renderPlanner() {
  const cum = cumNow();
  const max = S.state.scale.max;
  const target = Number($('targetGpa').value);
  const planned = Number($('plannedCredits').value);
  const assumed = Number($('assumedGpa').value);
  $('targetGpa').max = max; $('assumedGpa').max = max;
  const pend = $('usePending');
  pend.hidden = !(cum.pendingCredits > 0) || planned === cum.pendingCredits;
  pend.textContent = t('usePending', { n: cum.pendingCredits });
  pend.onclick = () => { $('plannedCredits').value = cum.pendingCredits; renderPlanner(); };
  $('plannerSpread').innerHTML = '';
  const box = $('plannerResult');
  const line = $('plannerCredits');
  if (cum.gpa == null) { box.className = 'result-box'; box.innerHTML = `<p>${t('plannerNoData')}</p>`; line.textContent = ''; return; }
  if (!target || !planned) { box.className = 'result-box'; box.innerHTML = ''; line.textContent = ''; return; }
  const req = requiredGPA(cum.gpa, cum.credits, target, planned);
  let cls = 'result-box', body = '';
  const done = meets(cum.gpa, target);
  if (done) { cls += ' ok'; body = `<p>${t('plannerAchieved')}</p>`; }
  else if (req > max) { cls += ' bad'; body = `<span class="big">${fmtUp(req)}</span><p>${t('plannerImpossible', { max })}</p>`; }
  else { cls += ' ok'; body = `<span class="kpi-label">${t('requiredGPA')}</span><span class="big">${fmtUp(req)}</span><p>${t('plannerNeed', { gpa: fmtUp(req) })}</p>`; }
  box.className = cls; box.innerHTML = body;
  if (!done && target <= max) {
    const rows = spreadTarget(cum.gpa, cum.credits, target, planned, max, 6);
    const firstOk = rows.findIndex(r => r.reachable);
    $('plannerSpread').innerHTML = `<table class="table spread"><caption>${t('spreadTitle', { n: planned })}</caption><thead><tr><th>${t('spreadTerms')}</th><th>${t('spreadNeed')}</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${i === firstOk ? 'active' : ''}"><td>${r.terms}</td><td class="num">${r.reachable ? `${fmtUp(r.required)}<span class="spread-bar"><i style="width:${(r.required / max) * 100}%"></i></span>` : `<span class="muted">${t('spreadNo', { best: fmtDown(r.best) })}</span>`}</td></tr>`).join('')}</tbody></table>`;
  }
  const probEl = $('plannerProb');
  const tr = trend(cum.perSemester);
  if (tr && !done && req <= max) {
    const p = probabilityReach(tr.mean, tr.stdDev, req, max);
    const pct = Math.round(p * 100);
    probEl.className = 'prob ' + (pct >= 70 ? 'hi' : pct >= 40 ? 'mid' : 'lo');
    probEl.textContent = t('probReach', { p: pct }) + ' — ' + t(pct >= 70 ? 'probHigh' : pct >= 40 ? 'probMid' : 'probLow');
  } else probEl.textContent = '';
  if (assumed > 0) {
    const need = creditsNeeded(cum.gpa, cum.credits, target, assumed);
    if (done) line.textContent = '';
    else if (need == null) line.textContent = t('plannerCreditsImpossible', { assumed: fmt(assumed) });
    else line.textContent = t('plannerCreditsNeeded', { assumed: fmt(assumed), credits: Math.ceil(need) });
  } else line.textContent = '';
}

function renderRetake() {
  const sel = $('retakeCourse');
  const gsel = $('retakeGrade');
  const prev = sel.value;
  const options = [];
  const gone = excludedNow();
  for (const sem of S.state.semesters) {
    for (const c of sem.courses) {
      if (!isGraded(c) || gone.has(c.id)) continue;   // اللي اتبدلت بإعادة مش في التراكمي أصلاً
      const p = coursePoints(c, S.state.scale, S.state.rawMethod);
      const cr = Number(c.credits);
      if (p == null || !(cr > 0)) continue;
      options.push({ id: c.id, label: `${c.name || t('course')} — ${sem.name} (\u2066${c.mode === 'raw' ? c.rawScore + '/' + c.rawTotal : c.grade}\u2069)`, points: p, credits: cr });
    }
  }
  sel.innerHTML = options.map(o => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.label)}</option>`).join('');
  if (options.find(o => o.id === prev)) sel.value = prev;
  gsel.innerHTML = gradeOptions(gsel.value || S.state.scale.grades[0].key);
  const box = $('retakeResult');
  if (!options.length) { box.className = 'result-box'; box.innerHTML = `<p>${t('retakeNoCourses')}</p>`; return; }
  const chosen = options.find(o => o.id === sel.value) || options[0];
  const newPoints = pointsMap(S.state.scale)[gsel.value];
  const cum = cumNow();
  if (typeof newPoints !== 'number') { box.className = 'result-box'; box.innerHTML = ''; return; }
  const after = retakeEffect(cum, chosen.points, newPoints, chosen.credits, S.state.retakePolicy);
  const delta = after - cum.gpa;
  box.className = 'result-box ' + (delta > 0.0001 ? 'ok' : delta < -0.0001 ? 'bad' : '');
  box.innerHTML = `<span class="kpi-label">${t('retakeResult')}</span><span class="big">${fmt(after)}</span>
    <p>${fmt(cum.gpa)} → ${fmt(after)} <span class="delta ${delta >= 0 ? 'up' : 'down'}">${signed(delta)}</span></p>`;
}

// ---- ماذا لو ----
let whatif = {}; // courseId -> grade override (letter key) أو نقاط
function renderWhatIf(rebuild) {
  const sem = S.activeSemester();
  const wrap = $('whatifRows');
  if (!sem) { wrap.innerHTML = `<p class="muted">${t('plannerNoData')}</p>`; $('whatifSem').textContent = '—'; $('whatifCum').textContent = '—'; return; }
  if (rebuild) {
    wrap.innerHTML = '';
    for (const c of sem.courses) {
      if (!isGraded(c)) continue;
      const p = coursePoints(c, S.state.scale, S.state.rawMethod);
      const row = document.createElement('div');
      row.className = 'whatif-row' + (whatif[c.id] != null ? ' changed' : '');
      row.dataset.id = c.id;
      row.innerHTML = `<div><strong>${escapeHtml(c.name) || '—'}</strong><div class="orig">\u2066${escapeHtml(isPending(c) ? t('pendingShort') : c.mode === 'raw' ? c.rawScore + '/' + c.rawTotal : c.grade)}\u2069 · ${escapeHtml(c.credits)} ${t('creditsShort')}</div></div>
        <select>${gradeOptions(whatif[c.id] ?? bestLetter(p))}</select><span class="pts">${fmt(p)}</span>`;
      row.querySelector('select').onchange = (e) => { if (e.target.value) whatif[c.id] = e.target.value; else delete whatif[c.id]; row.classList.toggle('changed', !!e.target.value); renderWhatIf(false); };
      wrap.appendChild(row);
    }
    if (!wrap.children.length) wrap.innerHTML = `<p class="muted">${t('addCourses')}</p>`;
  }
  // حساب بالسيناريو
  const semCopy = { ...sem, courses: sem.courses.map(c => (whatif[c.id] != null && isGraded(c) ? { ...c, mode: 'letter', grade: whatif[c.id] } : c)) };
  const others = S.state.semesters.map(s => (s.id === sem.id ? semCopy : s));
  const st = semesterStats(semCopy, S.state.scale, S.state.rawMethod);
  const cum = cumulativeFor(S.state, others);
  const real = cumNow();
  const realSem = real.perSemester.find(p => p.id === sem.id);
  const dSem = realSem && realSem.gpa != null && st.gpa != null ? st.gpa - realSem.gpa : 0;
  const dCum = real.gpa != null && cum.gpa != null ? cum.gpa - real.gpa : 0;
  $('whatifSem').innerHTML = `${fmt(st.gpa)} <small class="delta ${dSem >= 0 ? 'up' : 'down'}" style="font-size:.8rem">${signed(dSem)}</small>`;
  $('whatifCum').innerHTML = `${fmt(cum.gpa)} <small class="delta ${dCum >= 0 ? 'up' : 'down'}" style="font-size:.8rem">${signed(dCum)}</small>`;
}
function bestLetter(p) {
  return p == null ? '' : letterForPoints(p, S.state.scale);
}

// ================= الإعدادات =================
let editingScale = null;
function renderScaleEditor() {
  editingScale = editingScale || JSON.parse(JSON.stringify(S.state.scale));
  const presetSel = $('scalePreset');
  presetSel.value = PRESETS[editingScale.id] ? editingScale.id : 'custom';
  const tbody = $('scaleTable').querySelector('tbody');
  tbody.innerHTML = '';
  editingScale.grades.forEach((g, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input type="text" maxlength="4" value="${escapeHtml(g.key)}"></td>
      <td><input type="number" step="0.01" min="0" value="${g.points}"></td>
      <td><input type="number" step="1" min="0" max="100" value="${g.minPercent == null ? '' : g.minPercent}"></td>
      <td><button class="iconbtn danger" title="${t('remove')}"><svg class="ic"><use href="#i-trash"/></svg></button></td>`;
    const [k, p, m] = tr.querySelectorAll('input');
    k.oninput = () => { g.key = k.value; markCustom(); };
    p.oninput = () => { g.points = Number(p.value); markCustom(); };
    m.oninput = () => { g.minPercent = m.value === '' ? null : Number(m.value); markCustom(); };
    tr.querySelector('button').onclick = () => { editingScale.grades.splice(i, 1); markCustom(); renderScaleEditor(); };
    tbody.appendChild(tr);
  });
  $('rawMethod').value = S.state.rawMethod;
  $('retakePolicy').value = S.state.retakePolicy;
}
function markCustom() { editingScale.id = 'custom'; $('scalePreset').value = 'custom'; }

function renderProfiles() {
  const list = S.listProfiles();
  const active = S.activeProfileId();
  $('profileList').innerHTML = list.map(p => `<div class="profile ${p.id === active ? 'active' : ''}" data-id="${escapeHtml(p.id)}">
      <svg class="ic"><use href="#i-user"/></svg><strong>${escapeHtml(p.name || (p.id === 'main' ? t('profileMain') : p.id))}</strong>
      ${p.id === active ? `<span class="badge">✓</span>` : `<button class="btn btn-sm" data-act="switch">${t('switchProfile')}</button>`}
      <button class="iconbtn" data-act="rename" title="${t('rename')}"><svg class="ic"><use href="#i-edit"/></svg></button>
      ${p.id !== 'main' ? `<button class="iconbtn danger" data-act="del" title="${t('deleteProfile')}"><svg class="ic"><use href="#i-trash"/></svg></button>` : ''}
    </div>`).join('');
  $('profileList').querySelectorAll('.profile').forEach(el => {
    const id = el.dataset.id;
    const sw = el.querySelector('[data-act="switch"]');
    if (sw) sw.onclick = () => { if (S.switchProfile(id)) { editingScale = null; whatif = {}; toast(t('profileSwitched', { name: (list.find(p => p.id === id) || {}).name || t('profileMain') }), { type: 'ok' }); } };
    el.querySelector('[data-act="rename"]').onclick = async () => { const name = await promptDialog(t('profileName'), (list.find(p => p.id === id) || {}).name || ''); if (name != null) { S.renameProfile(id, name); renderProfiles(); } };
    const del = el.querySelector('[data-act="del"]');
    if (del) del.onclick = async () => { if (await confirmDialog(t('confirmDeleteProfile'))) { S.deleteProfile(id); renderProfiles(); } };
  });
}

function renderSettings() {
  renderProfiles();
  $('studentName').value = S.state.studentName;
  $('university').value = S.state.university;
  $('major').value = S.state.major;
  $('degreeCredits').value = S.state.degreeCredits || '';
  $('maxCredits').value = S.state.maxCredits || '';
  $('honorsThreshold').value = S.state.honorsThreshold || '';
  $('probationThreshold').value = S.state.probationThreshold || '';
  const u = cloud.user();
  $('cloudText').textContent = u ? `${t('cloudSignedIn')} (${u.email || ''})` : t('cloudSignedOut');
  $('cloudAuthBtn').textContent = u ? t('logout') : t('login');
}

// ================= مقارنة الدفعة + الإدارة =================
function cohortStats() {
  const cum = cumNow();
  return { gpa: cum.gpa, credits: cum.credits, scaleMax: S.state.scale.max, university: S.state.university, semesters: S.state.semesters.length };
}
async function renderCohort() {
  const box = $('cohortBody');
  $('cohortOptIn').checked = !!S.state.cohortOptIn;
  if (!cloud.user()) { box.innerHTML = `<p class="muted">${t('cohortNeedLogin')}</p>`; $('cohortOptIn').disabled = true; return; }
  $('cohortOptIn').disabled = false;
  if (!S.state.cohortOptIn) { box.innerHTML = ''; return; }
  box.innerHTML = `<p class="muted">${t('cohortLoading')}</p>`;
  try {
    const rows = await cloud.cohortFetch(S.state.scale.max);
    const me = cohortStats();
    const others = rows.filter(r => typeof r.gpa === 'number');
    if (others.length < 3 || me.gpa == null) { box.innerHTML = `<p class="muted">${t('cohortNoData')}</p>`; return; }
    const vals = others.map(r => r.gpa).sort((a, b) => a - b);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const median = vals[Math.floor(vals.length / 2)];
    const below = vals.filter(v => v < me.gpa).length;
    const pctile = Math.round((below / vals.length) * 100);
    const top10 = vals[Math.floor(vals.length * 0.9)];
    const max = S.state.scale.max;
    const pos = (v) => `${(v / max) * 100}%`;
    const bins = 8; const counts = new Array(bins).fill(0);
    for (const v of vals) counts[Math.min(bins - 1, Math.floor((v / max) * bins))]++;
    const maxC = Math.max(...counts);
    box.innerHTML = `
      <div class="cohort-grid">
        <div class="kpi"><span class="kpi-label">${t('cohortYou')}</span><span class="kpi-value" style="color:var(--primary)">${fmt(me.gpa)}</span></div>
        <div class="kpi"><span class="kpi-label">${t('cohortAvg')}</span><span class="kpi-value">${fmt(avg)}</span></div>
        <div class="kpi"><span class="kpi-label">${t('cohortMedian')}</span><span class="kpi-value">${fmt(median)}</span></div>
        <div class="kpi"><span class="kpi-label">${t('cohortTop')}</span><span class="kpi-value">${fmt(top10)}</span></div>
        <div class="kpi"><span class="kpi-label">${t('cohortCount')}</span><span class="kpi-value">${vals.length}</span></div>
      </div>
      <p class="trend-note ${pctile >= 50 ? 'up' : 'flat'}"><svg class="ic"><use href="#i-users"/></svg>${t('cohortPercentile', { p: pctile })}</p>
      <div class="cohort-bar"><div class="seg"></div><div class="mark avg" style="inset-inline-start:${pos(avg)}"></div><span class="lbl avg" style="inset-inline-start:${pos(avg)}">${t('cohortAvg')} ${fmt(avg)}</span><div class="mark you" style="inset-inline-start:${pos(me.gpa)}"></div><span class="lbl you" style="inset-inline-start:${pos(me.gpa)}; top:32px">${t('cohortYou')} ${fmt(me.gpa)}</span></div>
      <h3 style="margin-top:1.5rem">${t('cohortDist')}</h3>
      <div style="display:flex;gap:4px;align-items:flex-end;height:90px">${counts.map((c, i) => `<div title="${fmt((i / bins) * max)}–${fmt(((i + 1) / bins) * max)}: ${c}" style="flex:1;background:${me.gpa >= (i / bins) * max && me.gpa < ((i + 1) / bins) * max ? 'var(--primary)' : 'var(--primary-soft)'};height:${maxC ? (c / maxC) * 100 : 0}%;border-radius:6px 6px 0 0"></div>`).join('')}</div>`;
  } catch (e) { console.warn(e); box.innerHTML = `<p class="muted">${t('cloudError')}</p>`; }
}
async function renderAdmin() {
  const box = $('adminBody');
  if (!(await cloud.isAdmin())) { box.innerHTML = `<p class="muted">${t('adminDenied')}</p>`; return; }
  box.innerHTML = `<p class="muted">${t('cohortLoading')}</p>`;
  const st = await cloud.adminStats();
  if (!st) { box.innerHTML = `<p class="muted">${t('cloudError')}</p>`; return; }
  box.innerHTML = `<div class="insight-grid">
      <div class="kpi"><span class="kpi-label">${t('adminUsers')}</span><span class="kpi-value">${st.users}</span></div>
      <div class="kpi"><span class="kpi-label">${t('adminRecent')}</span><span class="kpi-value">${st.recent}</span></div>
      <div class="kpi"><span class="kpi-label">${t('adminAvg')} (4.0)</span><span class="kpi-value">${fmt(st.avg4)}</span></div>
    </div>
    <h3>${t('adminScales')}</h3><div class="scale-chips">${Object.entries(st.byScale).map(([k, v]) => `<span class="chip">${escapeHtml(k)}: ${v}</span>`).join('')}</div>
    <h3 style="margin-top:1rem">${t('adminUniversities')}</h3><table class="table"><tbody>${st.byUni.map(([u, n]) => `<tr><td>${escapeHtml(u)}</td><td class="num">${n}</td></tr>`).join('') || '<tr><td>—</td></tr>'}</tbody></table>`;
}

// ================= الدخول =================
function renderAuthUI(u) {
  const txt = $('authBtnText');
  const btn = $('authBtn');
  if (u) {
    const name = (u.displayName || u.email || '').split('@')[0];
    txt.textContent = name;
    txt.removeAttribute('data-i18n');
    btn.className = 'btn btn-sm';
    btn.title = u.email || '';
  } else {
    txt.textContent = t('login');
    txt.setAttribute('data-i18n', 'login');
    btn.className = 'btn btn-primary btn-sm';
    btn.title = '';
  }
  $('syncStatus').hidden = !u;
  if (currentView === 'settings') renderSettings();
}

function authError(e) {
  const code = e && e.code;
  return t('authErrors.' + code) !== 'authErrors.' + code ? t('authErrors.' + code) : t('authErrors.default');
}

function setupAuth() {
  const err = $('authError');
  const email = $('authEmail');
  const pass = $('authPassword');
  const busy = (on) => ['signInBtn', 'signUpBtn', 'googleBtn'].forEach(id => { $(id).disabled = on; });

  $('authBtn').onclick = async () => {
    if (cloud.user()) {
      if (await confirmDialog(t('logout') + '؟', { okLabel: t('logout') })) { await cloud.signOut(); toast(t('signedOut')); }
    } else { err.textContent = ''; err.className = 'form-error'; openModal('authModal'); setTimeout(() => email.focus(), 30); }
  };
  $('cloudAuthBtn').onclick = () => $('authBtn').click();

  const run = async (fn) => {
    err.textContent = ''; err.className = 'form-error'; busy(true);
    try {
      const cred = await fn();
      closeModal('authModal');
      toast(t('welcome', { name: (cred.user.displayName || cred.user.email || '').split('@')[0] }), { type: 'ok' });
      pass.value = '';
    } catch (e) { console.warn(e); err.textContent = authError(e); }
    busy(false);
  };
  $('authForm').onsubmit = (e) => {
    e.preventDefault();
    if (!email.value || !pass.value) { err.textContent = t('fillBoth'); return; }
    run(() => cloud.signIn(email.value, pass.value));
  };
  $('signUpBtn').onclick = () => {
    if (!email.value || !pass.value) { err.textContent = t('fillBoth'); return; }
    run(() => cloud.signUp(email.value, pass.value));
  };
  $('googleBtn').onclick = () => run(() => cloud.signInGoogle());
  $('forgotBtn').onclick = async () => {
    if (!email.value) { err.textContent = t('fillEmail'); return; }
    try { await cloud.resetPassword(email.value); err.textContent = t('resetSent'); err.className = 'form-error ok'; }
    catch (e) { err.textContent = authError(e); }
  };
}

function resolveConflict(kind = 'both') {
  return new Promise(resolve => {
    const f = kind === 'foreign';
    $('mergeTitle').textContent = t(f ? 'foreignTitle' : 'mergeTitle');
    $('mergeText').textContent = t(f ? 'foreignText' : 'mergeText');
    const b = (c) => document.querySelector(`#mergeModal [data-choice="${c}"]`);
    b('merge').hidden = f;
    b('cloud').textContent = t(f ? 'foreignEmpty' : 'mergeCloud');
    b('local').textContent = t(f ? 'foreignMove' : 'mergeLocal');
    openModal('mergeModal');
    document.querySelectorAll('#mergeModal [data-choice]').forEach(b => { b.onclick = () => { closeModal('mergeModal'); resolve(b.dataset.choice); }; });
  });
}

// ================= المساعد =================
function renderAssistantQuick() {
  const q = $('assistantQuick');
  q.innerHTML = '';
  t('quick').forEach(s => { const b = document.createElement('button'); b.textContent = s; b.onclick = () => ask(s); q.appendChild(b); });
}
function addMsg(text, who) {
  const el = document.createElement('div');
  el.className = `msg ${who}`;
  el.textContent = text;
  $('assistantMsgs').appendChild(el);
  $('assistantMsgs').scrollTop = 1e9;
  return el;
}
function ask(text) {
  text = text.trim();
  if (!text) return;
  addMsg(text, 'user');
  $('assistantInput').value = '';
  const typing = addMsg('', 'bot');
  typing.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
  setTimeout(() => { typing.textContent = answer(text); $('assistantMsgs').scrollTop = 1e9; }, 450);
}
function setupAssistant() {
  const win = $('assistantWindow');
  $('assistantFab').onclick = () => {
    win.hidden = !win.hidden;
    if (!win.hidden) {
      if (!$('assistantMsgs').children.length) addMsg(t('assistantHello'), 'bot');
      $('assistantInput').focus();
    }
  };
  $('assistantClose').onclick = () => { win.hidden = true; };
  $('assistantForm').onsubmit = (e) => { e.preventDefault(); ask($('assistantInput').value); };
  renderAssistantQuick();
}

// ================= المشاركة والاستيراد =================
async function handleShare(code) {
  history.replaceState(null, '', location.pathname + '#calc');
  const shared = S.decodeShare(code);
  if (!shared) { toast(t('importBad'), { type: 'err' }); route(); return; }
  if (S.hasData()) {
    const ok = await confirmDialog(t('sharedLoaded'), { okLabel: t('keepShared'), danger: false });
    if (!ok) { route(); return; }
  }
  shared.lang = S.state.lang; shared.theme = S.state.theme;
  S.replaceState(shared, 'import');
  toast(t('importOk'), { type: 'ok' });
  route();
}

async function importFile(file) {
  if (!file) return;
  try {
    const data = await readJSONFile(file);
    if (!data || !Array.isArray(data.semesters)) throw new Error('bad');
    if (S.hasData() && !(await confirmDialog(t('importConfirm')))) return;
    const next = S.sanitize(data);
    next.lang = S.state.lang; next.theme = S.state.theme;
    S.replaceState(next, 'import');
    editingScale = null;
    toast(t('importOk'), { type: 'ok' });
  } catch { toast(t('importBad'), { type: 'err' }); }
}

async function shareImage() {
  try {
    const { blob, url } = await renderShareCard();
    $('shareImg').src = url;
    $('shareImgDownload').href = url;
    $('sharePreview').hidden = false;
    const nat = $('shareImgNative');
    const file = new File([blob], 'gpa.png', { type: 'image/png' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      nat.hidden = false;
      nat.onclick = () => navigator.share({ files: [file], title: t('appName') }).catch(() => {});
    } else nat.hidden = true;
    $('sharePreview').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    toast(t('imageReady'), { type: 'ok' });
  } catch (e) { console.error(e); toast(t('imageFail'), { type: 'err' }); }
}

async function handleShortLink(code) {
  history.replaceState(null, '', location.pathname + '#report');
  try {
    for (let i = 0; i < 20 && !cloud.ready(); i++) await new Promise(r => setTimeout(r, 150));
    const payload = await cloud.resolveShortLink(code);
    const shared = payload ? S.decodeShare(payload) : null;
    if (!shared) throw new Error('bad');
    S.enterPreview(shared);
    $('viewOnlyBar').hidden = false;
    $('tabbar').hidden = true;
    document.querySelectorAll('#mainnav a').forEach(a => { a.hidden = a.dataset.view !== 'report'; });
    currentView = 'report';
    route();
  } catch (e) { console.warn(e); toast(t('importBad'), { type: 'err' }); route(); }
}
function exitPreview() {
  S.exitPreview();
  $('viewOnlyBar').hidden = true;
  $('tabbar').hidden = false;
  document.querySelectorAll('#mainnav a').forEach(a => { if (a.id !== 'adminNav') a.hidden = false; });
  location.hash = 'calc';
}

function loadDemo() {
  S.loadDemo(t('demo'));
  editingScale = null;
  toast(t('demoLoaded'), { type: 'ok', ms: 5000 });
  if (currentView !== 'calc') location.hash = 'calc';
}

// ================= ربط الأحداث =================
function bind() {
  window.addEventListener('hashchange', route);
  $('tabMore').onclick = () => toggleNav(!$('mainnav').classList.contains('open'));
  document.addEventListener('click', e => { if (!e.target.closest('.mainnav, #tabMore')) toggleNav(false); });
  $('priorBtn').onclick = openPriorModal;
  $('priorBtn2').onclick = openPriorModal;

  $('themeBtn').onclick = () => { S.setSetting('theme', effectiveTheme() === 'dark' ? 'light' : 'dark'); applyTheme(); };
  $('langBtn').onclick = () => { S.setSetting('lang', S.state.lang === 'ar' ? 'en' : 'ar'); applyLang(); };
  $('undoBtn').onclick = () => { if (S.undo()) toast(t('undone')); };
  $('redoBtn').onclick = () => { if (S.redo()) toast(t('redone')); };

  $('newSemBtn').onclick = openNewSemModal;
  $('newSemBtn2').onclick = openNewSemModal;
  $('newSemBtn3').onclick = openNewSemModal;
  $('viewExit').onclick = exitPreview;
  $('addProfileBtn').onclick = async () => { const name = await promptDialog(t('profileName'), ''); if (name == null) return; const id = S.addProfile(name || t('addProfile')); S.switchProfile(id); editingScale = null; whatif = {}; toast(t('profileSwitched', { name: name || id }), { type: 'ok' }); };
  $('cohortOptIn').onchange = async (e) => { S.setSetting('cohortOptIn', e.target.checked); if (e.target.checked) { try { await cloud.cohortPublish(); } catch { /* ignore */ } } else cloud.cohortRemove(); renderCohort(); };
  initSchedule({ openModal, closeModal, confirmDialog, toast });
  initExtras();
  initPlan({ openModal, closeModal, confirmDialog, toast });
  cloud.setCohortStatsProvider(cohortStats);
  $('firstSemBtn').onclick = openNewSemModal;
  $('demoBtn').onclick = loadDemo;
  $('demoBtn2').onclick = async () => { if (!S.hasData() || await confirmDialog(t('importConfirm'))) loadDemo(); };
  $('addCourseBtn').onclick = () => addCourse();
  $('pasteBtn').onclick = openPasteModal;
  $('semName').addEventListener('change', e => S.renameSemester(S.state.activeSemesterId, e.target.value));
  $('semName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  document.querySelectorAll('#modeSeg button').forEach(b => {
    b.onclick = () => {
      const sem = S.activeSemester();
      if (!sem) return;
      S.switchSemesterMode(sem.id, b.dataset.mode, (c, m) => ({ ...c, ...convertCourse(c, m) }));
    };
  });

  // قائمة الفصل
  const menu = $('semMenu');
  $('semMenuBtn').onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; $('semMenuBtn').setAttribute('aria-expanded', String(!menu.hidden)); };
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.querySelector('[data-act="rename"]').onclick = async () => {
    const sem = S.activeSemester(); if (!sem) return;
    const name = await promptDialog(t('rename'), sem.name);
    if (name) S.renameSemester(sem.id, name);
  };
  menu.querySelector('[data-act="goal"]').onclick = async () => {
    const sem = S.activeSemester(); if (!sem) return;
    const v = await promptDialog(t('semesterGoal'), sem.goal == null ? '' : sem.goal, 'number');
    if (v === null) return;
    S.updateSemester(sem.id, { goal: v === '' ? null : Number(v) });
  };
  menu.querySelector('[data-act="duplicate"]').onclick = () => { const sem = S.activeSemester(); if (sem) S.duplicateSemester(sem.id, t('semesterCopy', { name: sem.name })); };
  menu.querySelector('[data-act="paste"]').onclick = openPasteModal;
  ['name', 'grade', 'credits'].forEach(by => {
    menu.querySelector(`[data-act="sort-${by}"]`).onclick = () => { const sem = S.activeSemester(); if (sem) S.sortCourses(sem.id, by, (c) => (isGraded(c) ? coursePoints(c, S.state.scale, S.state.rawMethod) : null)); };
  });
  menu.querySelector('[data-act="clear"]').onclick = async () => {
    const sem = S.activeSemester(); if (!sem || !sem.courses.length) return;
    if (!(await confirmDialog(t('confirmClear')))) return;
    const old = S.clearCourses(sem.id);
    toast(t('deleted'), { action: t('undo'), onAction: () => { old.forEach((c, i) => S.restoreCourse(sem.id, c, i)); } });
  };
  menu.querySelector('[data-act="delete"]').onclick = () => { const sem = S.activeSemester(); if (sem) deleteSemester(sem.id); };

  // المخطِّط
  ['targetGpa', 'plannedCredits', 'assumedGpa'].forEach(id => $(id).addEventListener('input', renderPlanner));
  $('retakeCourse').onchange = renderRetake;
  $('retakeGrade').onchange = renderRetake;
  $('whatifReset').onclick = () => { whatif = {}; renderWhatIf(true); };

  // الأدوات
  initTools();

  // التقرير
  $('printBtn').onclick = () => { renderReport($('reportBody')); window.print(); };
  window.addEventListener('beforeprint', () => renderReport($('reportBody')));
  $('shareImgBtn').onclick = shareImage;
  $('xlsxBtn').onclick = () => exportXLSX().catch(e => { console.error(e); toast(t('cloudError'), { type: 'err' }); });
  $('pdfBtn').onclick = async () => { toast(t('pdfMaking')); try { renderReport($('reportBody')); await exportPDF($('reportBody'), `gpa-${new Date().toISOString().slice(0, 10)}.pdf`); } catch (e) { console.error(e); toast(t('pdfFail'), { type: 'err' }); } };
  $('shortBtn').onclick = async () => {
    toast(t('shortLinkMaking'));
    try {
      const id = await cloud.createShortLink(S.encodeShare());
      const url = `${location.origin}${location.pathname}#s=${id}`;
      try { await navigator.clipboard.writeText(url); toast(t('linkCopied') + ' — ' + url, { type: 'ok', ms: 6000 }); } catch { window.prompt('URL', url); }
    } catch (e) { console.warn(e); toast(t('shortLinkFail'), { type: 'err' }); }
  };
  $('csvBtn').onclick = exportCSV;
  $('jsonBtn').onclick = exportJSON;
  $('jsonBtn2').onclick = exportJSON;
  $('importBtn').onclick = () => $('importFile').click();
  $('importBtn2').onclick = () => $('importFile').click();
  $('importFile').onchange = (e) => { importFile(e.target.files[0]); e.target.value = ''; };
  $('shareBtn').onclick = async () => {
    const url = shareURL();
    try { await navigator.clipboard.writeText(url); toast(t('linkCopied'), { type: 'ok' }); }
    catch { window.prompt('URL', url); }
  };

  // الإعدادات
  $('scalePreset').onchange = (e) => {
    if (e.target.value === 'custom') { editingScale.id = 'custom'; return; }
    editingScale = presetScale(e.target.value);
    renderScaleEditor();
  };
  $('addGradeBtn').onclick = () => { editingScale.grades.push({ key: '', points: 0, minPercent: null }); markCustom(); renderScaleEditor(); setTimeout(() => { const rows = $('scaleTable').querySelectorAll('tbody tr'); rows[rows.length - 1]?.querySelector('input').focus(); }, 20); };
  $('saveScaleBtn').onclick = () => {
    const norm = normalizeScale(editingScale);
    if (!norm.grades.length) { toast(t('scaleBad'), { type: 'err' }); return; }
    S.setScale(norm);
    editingScale = null;
    renderScaleEditor();
    toast(t('scaleSaved'), { type: 'ok' });
  };
  $('resetScaleBtn').onclick = () => { editingScale = presetScale('egypt4'); renderScaleEditor(); };
  $('rawMethod').onchange = (e) => S.setSetting('rawMethod', e.target.value);
  $('retakePolicy').onchange = (e) => S.setSetting('retakePolicy', e.target.value);
  $('studentName').addEventListener('change', e => S.setSetting('studentName', e.target.value.trim()));
  $('university').addEventListener('change', e => S.setSetting('university', e.target.value.trim()));
  $('major').addEventListener('change', e => S.setSetting('major', e.target.value.trim()));
  ['degreeCredits', 'maxCredits', 'honorsThreshold', 'probationThreshold'].forEach(id => $(id).addEventListener('change', e => S.setSetting(id, e.target.value === '' ? 0 : Number(e.target.value))));
  $('clearAllBtn').onclick = async () => {
    if (!(await confirmDialog(t('confirmClearAll')))) return;
    const next = S.defaultState();
    next.lang = S.state.lang; next.theme = S.state.theme; next.scale = S.state.scale;
    S.replaceState(next, 'clear');
    toast(t('deleted'), { action: t('undo'), onAction: () => S.undo() });
  };

  // النوافذ
  document.querySelectorAll('.modal-bg').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m && m.id !== 'mergeModal') closeModal(m.id); });
    m.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => closeModal(m.id); });
  });
  document.addEventListener('keydown', e => {
    const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
    if (e.key === 'Escape') { document.querySelectorAll('.modal-bg:not([hidden])').forEach(m => { if (m.id !== 'mergeModal') closeModal(m.id); }); $('assistantWindow').hidden = true; }
    if (e.ctrlKey && e.key === 'Enter' && currentView === 'calc') { e.preventDefault(); addCourse(); }
    if (e.ctrlKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && !(inField && e.target.tagName === 'TEXTAREA')) { e.preventDefault(); if (S.undo()) toast(t('undone')); else toast(t('nothingToUndo')); }
    if (e.ctrlKey && ((e.shiftKey && (e.key === 'z' || e.key === 'Z')) || e.key === 'y' || e.key === 'Y')) { e.preventDefault(); if (S.redo()) toast(t('redone')); }
    if (e.ctrlKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault(); S.persist();
      if (cloud.user()) cloud.push().then(() => toast(t('saved'), { type: 'ok' })).catch(() => toast(t('cloudError'), { type: 'err' }));
      else toast(t('saved'), { type: 'ok' });
    }
  });

  // الاستماع للحالة
  S.subscribe((state, reason) => {
    renderUndo();
    if (reason === 'course:update') {
      const sem = S.activeSemester();
      renderSummary();
      if (sem) document.querySelectorAll('.course-row').forEach(row => { const c = sem.courses.find(x => x.id === row.dataset.id); if (c) updateRowPoints(row, c); });
      // تحديث شارات التفاصيل بدون إعادة بناء
      if (sem && !$('courseModal').hidden) {
        document.querySelectorAll('.course-row').forEach(row => {
          const c = sem.courses.find(x => x.id === row.dataset.id); if (!c) return;
          const meta = [];
          if (c.retakeOf) meta.push(`<span class="badge">${t('retakeBadge')}</span>`);
          if (c.category) meta.push(`<span class="badge cat">${t('categories.' + c.category)}</span>`);
          if (c.note) meta.push(`<span class="note-txt">${escapeHtml(c.note)}</span>`);
          row.querySelector('.name-meta').innerHTML = meta.join('');
          row.querySelector('[data-act="info"]').classList.toggle('has-note', !!(c.note || c.category || c.retakeOf));
        });
      }
      return;
    }
    if (reason === 'semester:update') { renderSemChips(); renderSummary(); const sem = S.activeSemester(); if (sem && $('semName').value !== sem.name) $('semName').value = sem.name; if (currentView === 'semesters') renderSemTable(); return; }
    if (['schedule', 'tasks', 'attendance'].includes(reason)) { if (currentView === 'schedule') renderSchedule(); renderUpcoming($('upcomingBox')); return; }
    if (reason === 'curriculum') { if (currentView === 'plan') renderPlan(); return; }
    if (reason === 'setting:weekStart' || reason === 'setting:notifyTasks') { if (currentView === 'schedule') renderSchedule(); return; }
    if (reason === 'setting:cohortOptIn') return;
    if (reason === 'view' || reason === 'view:exit') { renderAll(); return; }
    if (['scale', 'setting:rawMethod', 'cloud:pull', 'import', 'clear', 'replace', 'undo', 'redo', 'profile:switch'].includes(reason)) { editingScale = null; whatif = {}; }
    if (reason === 'course:move' && !$('courseModal').hidden) { renderEditor(); renderSummary(); return; }
    renderAll();
  });
}

// ================= التشغيل =================
function boot() {
  S.load();
  applyTheme();
  setLang(S.state.lang);
  applyTranslations();
  $('langCode').textContent = S.state.lang === 'ar' ? 'EN' : 'ع';
  bind();
  setupAuth();
  setupAssistant();
  renderAll();
  route();
  setTimeout(() => checkReminders(false), 2000);

  cloud.init({
    onUser: (u) => { renderAuthUI(u); cloud.isAdmin().then(ok => { $('adminNav').hidden = !ok; }).catch(() => {}); if (currentView === 'insights') renderCohort(); },
    onStatus: (s) => { const el = $('syncStatus'); el.dataset.s = s; $('syncText').textContent = t(s === 'syncing' ? 'cloudSyncing' : s === 'synced' ? 'cloudSynced' : 'cloudError'); },
    resolveConflict,
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast(t('updated'), { ms: 6000 }); });
      });
    }).catch(() => {});
  }
}

boot();
void destroyInsightsCharts; void download;
