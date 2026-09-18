// نقطة الدخول: ربط الحالة بالواجهة.
import * as S from './store.js';
import { PRESETS, presetScale, sortedGrades, pointsMap, normalizeScale } from './scales.js';
import { coursePoints, coursePercent, letterForPercent, semesterStats, cumulativeStats, requiredGPA, creditsNeeded, retakeEffect, standing, percentOf, fmt } from './gpa.js';
import { t, setLang, getLang, applyTranslations, formatDate } from './i18n.js';
import * as cloud from './cloud.js';
import { exportCSV, exportJSON, readJSONFile, shareURL, renderReport, escapeHtml } from './export.js';
import { answer } from './assistant.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['calc', 'semesters', 'planner', 'report', 'settings'];
let currentView = 'calc';
let miniChart = null;
let trendChart = null;

// ================= أدوات واجهة =================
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
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
}

function openModal(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
function closeModal(id) { $(id).hidden = true; document.body.style.overflow = ''; }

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

function promptDialog(title, value = '') {
  return new Promise(resolve => {
    $('promptTitle').textContent = title;
    const input = $('promptInput');
    input.value = value;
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
}

// ================= التنقل =================
function route() {
  let hash = location.hash.replace('#', '');
  if (hash.startsWith('share=')) { handleShare(hash.slice(6)); return; }
  if (!VIEWS.includes(hash)) hash = 'calc';
  currentView = hash;
  VIEWS.forEach(v => { $(`view-${v}`).hidden = v !== hash; });
  document.querySelectorAll('#mainnav a').forEach(a => a.classList.toggle('active', a.dataset.view === hash));
  $('mainnav').classList.remove('open');
  if (hash === 'semesters') { renderSemTable(); renderTrendChart(); }
  if (hash === 'planner') { renderPlanner(); renderRetake(); }
  if (hash === 'report') renderReport($('reportBody'));
  if (hash === 'settings') { renderScaleEditor(); renderSettings(); }
  if (hash === 'calc') renderMiniChart();
}

// ================= الرسم =================
function renderAll() {
  renderSemChips();
  renderEditor();
  renderSummary();
  if (currentView === 'semesters') { renderSemTable(); renderTrendChart(); }
  if (currentView === 'planner') { renderPlanner(); renderRetake(); }
  if (currentView === 'report') renderReport($('reportBody'));
  if (currentView === 'settings') { renderScaleEditor(); renderSettings(); }
}

function renderSemChips() {
  const wrap = $('semChips');
  wrap.innerHTML = '';
  S.state.semesters.forEach(sem => {
    const st = semesterStats(sem, S.state.scale, S.state.rawMethod);
    const b = document.createElement('button');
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
  if (!sem.courses.length) {
    list.innerHTML = `<div class="empty-inline">${t('addCourses')}</div>`;
  }
  sem.courses.forEach(c => list.appendChild(courseRow(sem, c)));
}

function gradeOptions(selected) {
  return sortedGrades(S.state.scale).map(g => `<option value="${escapeHtml(g.key)}" ${g.key === selected ? 'selected' : ''}>${escapeHtml(g.key)}</option>`).join('');
}

function courseRow(sem, c) {
  const row = document.createElement('div');
  row.className = 'course-row';
  row.dataset.id = c.id;
  let gradeHtml = '';
  if (c.mode === 'letter') {
    gradeHtml = `<select class="c-grade" aria-label="${t('grade')}">${gradeOptions(c.grade)}</select>`;
  } else if (c.mode === 'numeric') {
    gradeHtml = `<input class="c-grade" type="number" inputmode="decimal" step="0.01" min="0" max="${S.state.scale.max}" placeholder="${t('gradePointsPh')}" value="${escapeHtml(c.grade)}" aria-label="${t('grade')}">`;
  } else {
    gradeHtml = `<input class="c-raw" type="number" inputmode="decimal" step="0.5" min="0" placeholder="${t('score')}" value="${escapeHtml(c.rawScore)}" aria-label="${t('score')}"><span class="sep">/</span><input class="c-total" type="number" inputmode="decimal" step="1" min="1" placeholder="${t('total')}" value="${escapeHtml(c.rawTotal)}" aria-label="${t('total')}">`;
  }
  row.innerHTML = `
    <input class="c-name" type="text" maxlength="120" placeholder="${t('courseNamePh')}" value="${escapeHtml(c.name)}" aria-label="${t('course')}">
    <div class="grade-cell">
      <select class="mode" aria-label="${t('mode.letter')}">
        <option value="letter" ${c.mode === 'letter' ? 'selected' : ''}>${t('modeShort.letter')}</option>
        <option value="numeric" ${c.mode === 'numeric' ? 'selected' : ''}>${t('modeShort.numeric')}</option>
        <option value="raw" ${c.mode === 'raw' ? 'selected' : ''}>${t('modeShort.raw')}</option>
      </select>
      ${gradeHtml}
    </div>
    <input class="c-credits" type="number" inputmode="decimal" step="0.5" min="0.5" max="12" value="${escapeHtml(c.credits)}" aria-label="${t('credits')}">
    <span class="pts"></span>
    <div class="row-actions">
      <button class="iconbtn" data-act="dup" title="${t('duplicate')}"><svg class="ic"><use href="#i-copy"/></svg></button>
      <button class="iconbtn danger" data-act="del" title="${t('remove')}"><svg class="ic"><use href="#i-trash"/></svg></button>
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
    const converted = convertCourse({ ...c, ...currentCourse(sem, c.id) }, e.target.value);
    S.updateCourse(sem.id, c.id, converted);
    const fresh = courseRow(sem, currentCourse(sem, c.id));
    row.replaceWith(fresh);
    fresh.querySelector('.c-grade, .c-raw')?.focus();
  });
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
  const p = coursePoints(c, S.state.scale, S.state.rawMethod);
  const el = row.querySelector('.pts');
  const cr = Number(c.credits);
  const valid = p != null && !Number.isNaN(cr) && cr > 0;
  row.classList.toggle('invalid', !valid);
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
  const p = coursePoints(c, scale, S.state.rawMethod);
  const out = { mode, grade: '', rawScore: '', rawTotal: c.rawTotal || 100 };
  if (mode === 'letter') {
    if (p != null) {
      let best = null;
      for (const g of scale.grades) if (best == null || Math.abs(g.points - p) < Math.abs(best.points - p)) best = g;
      out.grade = best ? best.key : scale.grades[0].key;
    } else out.grade = scale.grades[0].key;
  } else if (mode === 'numeric') {
    out.grade = p != null ? String(Math.round(p * 100) / 100) : '';
  } else if (mode === 'raw') {
    out.rawTotal = 100;
    if (p != null) {
      // نرجّع أقل نسبة للرمز لو موجودة، وإلا خطّياً
      const g = scale.grades.find(x => x.points === p && x.minPercent != null);
      out.rawScore = g ? g.minPercent : Math.round((p / scale.max) * 100);
    }
  }
  return out;
}

function renderSummary() {
  const sem = S.activeSemester();
  const cum = cumulativeStats(S.state.semesters, S.state.scale, S.state.rawMethod);
  const st = sem ? semesterStats(sem, S.state.scale, S.state.rawMethod) : { gpa: null, credits: 0, invalid: 0, raw: null };
  const max = S.state.scale.max;
  $('scaleMax1').textContent = max;
  $('semGpa').textContent = fmt(st.gpa);
  $('cumGpa').textContent = fmt(cum.gpa);
  $('semPct').textContent = st.gpa == null ? '—' : fmt(percentOf(st.gpa, max), 1) + '%';
  $('semCredits').textContent = st.credits;
  $('cumCredits').textContent = cum.credits;
  const stKey = standing(st.gpa, max);
  const badge = $('standingBadge');
  badge.textContent = stKey ? t('standing.' + stKey) : '';
  badge.className = 'standing-badge' + (stKey ? ' st-' + stKey : '');
  $('standingMsg').textContent = t('standingMsg.' + (stKey || 'none'));
  const warn = $('invalidWarn');
  warn.hidden = !st.invalid;
  if (st.invalid) warn.textContent = t('invalidRows', { n: st.invalid });
  const rt = $('rawTotal');
  rt.hidden = !st.raw;
  if (st.raw) rt.innerHTML = `${t('total')}: <strong>${st.raw.score} / ${st.raw.total}</strong> (${fmt((st.raw.score / st.raw.total) * 100, 1)}%)`;
  // تحديث شرائح الفصول (المعدل جنب الاسم)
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
  return { primary: cs.getPropertyValue('--primary').trim(), text: cs.getPropertyValue('--text-2').trim(), grid: cs.getPropertyValue('--border').trim(), success: cs.getPropertyValue('--success').trim() };
}

function renderMiniChart(cum) {
  if (!window.Chart) return;
  cum = cum || cumulativeStats(S.state.semesters, S.state.scale, S.state.rawMethod);
  const data = cum.perSemester.filter(p => p.gpa != null);
  const canvas = $('miniChart');
  canvas.parentElement.hidden = data.length < 2;
  if (data.length < 2) { if (miniChart) { miniChart.destroy(); miniChart = null; } return; }
  const c = chartColors();
  const cfg = {
    type: 'line',
    data: { labels: data.map(p => p.name), datasets: [
      { data: data.map(p => p.gpa), borderColor: c.primary, backgroundColor: c.primary + '22', fill: true, tension: .35, pointRadius: 3 },
      { data: data.map(p => p.cumulative), borderColor: c.success, borderDash: [4, 4], tension: .35, pointRadius: 0 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { rtl: getLang() === 'ar' } }, scales: { x: { display: false }, y: { min: 0, max: S.state.scale.max, ticks: { color: c.text, font: { size: 10 } }, grid: { color: c.grid } } } },
  };
  if (miniChart) { miniChart.data = cfg.data; miniChart.options = cfg.options; miniChart.update(); }
  else miniChart = new Chart(canvas, cfg);
}

function renderTrendChart() {
  if (!window.Chart) return;
  const cum = cumulativeStats(S.state.semesters, S.state.scale, S.state.rawMethod);
  const data = cum.perSemester;
  const c = chartColors();
  const cfg = {
    type: 'bar',
    data: { labels: data.map(p => p.name), datasets: [
      { type: 'bar', label: t('trendSem'), data: data.map(p => p.gpa), backgroundColor: c.primary + 'aa', borderRadius: 6, order: 2 },
      { type: 'line', label: t('trendCum'), data: data.map(p => p.cumulative), borderColor: c.success, backgroundColor: c.success, tension: .3, order: 1 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: c.text, font: { family: 'Cairo' } }, rtl: getLang() === 'ar' } }, scales: { x: { ticks: { color: c.text }, grid: { display: false } }, y: { min: 0, max: S.state.scale.max, ticks: { color: c.text }, grid: { color: c.grid } } } },
  };
  if (trendChart) { trendChart.data = cfg.data; trendChart.options = cfg.options; trendChart.update(); }
  else trendChart = new Chart($('trendChart'), cfg);
}

// ================= جدول الفصول =================
function renderSemTable() {
  const cum = cumulativeStats(S.state.semesters, S.state.scale, S.state.rawMethod);
  const tbody = $('semTable').querySelector('tbody');
  const tfoot = $('semTable').querySelector('tfoot');
  tbody.innerHTML = '';
  if (!cum.perSemester.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty">${t('noSemesters')}</td></tr>`;
    tfoot.innerHTML = '';
    return;
  }
  cum.perSemester.forEach((p, i) => {
    const tr = document.createElement('tr');
    if (p.id === S.state.activeSemesterId) tr.classList.add('active');
    tr.innerHTML = `<td>${i + 1}</td><td><strong>${escapeHtml(p.name)}</strong></td><td>${p.count}</td><td class="num">${p.credits}</td><td class="num">${fmt(p.gpa)}</td><td class="num">${fmt(p.cumulative)}</td>
      <td><div class="actions">
        <button class="iconbtn" data-act="open" title="${t('edit')}"><svg class="ic"><use href="#i-edit"/></svg></button>
        <button class="iconbtn" data-act="up" ${i === 0 ? 'disabled' : ''}><svg class="ic"><use href="#i-up"/></svg></button>
        <button class="iconbtn" data-act="down" ${i === cum.perSemester.length - 1 ? 'disabled' : ''}><svg class="ic"><use href="#i-down"/></svg></button>
        <button class="iconbtn danger" data-act="del" title="${t('deleteSemester')}"><svg class="ic"><use href="#i-trash"/></svg></button>
      </div></td>`;
    tr.querySelector('[data-act="open"]').onclick = () => { S.setActive(p.id); location.hash = 'calc'; };
    tr.querySelector('[data-act="up"]').onclick = () => S.moveSemester(p.id, -1);
    tr.querySelector('[data-act="down"]').onclick = () => S.moveSemester(p.id, 1);
    tr.querySelector('[data-act="del"]').onclick = () => deleteSemester(p.id);
    tbody.appendChild(tr);
  });
  tfoot.innerHTML = `<tr><td colspan="3">${t('cumulativeGPA')}</td><td class="num">${cum.credits}</td><td></td><td class="num">${fmt(cum.gpa)}</td><td></td></tr>`;
}

async function deleteSemester(id) {
  if (!(await confirmDialog(t('confirmDeleteSemester'), { okLabel: t('remove') }))) return;
  const res = S.deleteSemester(id);
  if (res) toast(t('deleted'), { action: t('undo'), onAction: () => S.restoreSemester(res.removed, res.idx) });
}

function addSemester() {
  const n = S.state.semesters.length + 1;
  S.addSemester(t('defaultSemesterName', { n }));
  if (currentView !== 'calc') location.hash = 'calc';
  setTimeout(() => { $('semName').focus(); $('semName').select(); }, 50);
}

function addCourse() {
  const sem = S.activeSemester();
  if (!sem) { addSemester(); }
  const c = S.addCourse(S.state.activeSemesterId);
  if (c) setTimeout(() => { const row = document.querySelector(`.course-row[data-id="${c.id}"] .c-name`); if (row) row.focus(); }, 30);
}

// ================= المخطِّط =================
function renderPlanner() {
  const cum = cumulativeStats(S.state.semesters, S.state.scale, S.state.rawMethod);
  const max = S.state.scale.max;
  const target = Number($('targetGpa').value);
  const planned = Number($('plannedCredits').value);
  const assumed = Number($('assumedGpa').value);
  $('targetGpa').max = max; $('assumedGpa').max = max;
  const box = $('plannerResult');
  const line = $('plannerCredits');
  if (cum.gpa == null) { box.className = 'result-box'; box.innerHTML = `<p>${t('plannerNoData')}</p>`; line.textContent = ''; return; }
  if (!target || !planned) { box.className = 'result-box'; box.innerHTML = ''; line.textContent = ''; return; }
  const req = requiredGPA(cum.gpa, cum.credits, target, planned);
  let cls = 'result-box', body = '';
  if (cum.gpa >= target) { cls += ' ok'; body = `<p>${t('plannerAchieved')}</p>`; }
  else if (req > max) { cls += ' bad'; body = `<span class="big">${fmt(req)}</span><p>${t('plannerImpossible', { max })}</p>`; }
  else { cls += ' ok'; body = `<span class="kpi-label">${t('requiredGPA')}</span><span class="big">${fmt(req)}</span><p>${t('plannerNeed', { gpa: fmt(req) })}</p>`; }
  box.className = cls; box.innerHTML = body;
  if (assumed > 0) {
    const need = creditsNeeded(cum.gpa, cum.credits, target, assumed);
    if (cum.gpa >= target) line.textContent = '';
    else if (need == null) line.textContent = t('plannerCreditsImpossible', { assumed: fmt(assumed) });
    else line.textContent = t('plannerCreditsNeeded', { assumed: fmt(assumed), credits: Math.ceil(need) });
  } else line.textContent = '';
}

function renderRetake() {
  const sel = $('retakeCourse');
  const gsel = $('retakeGrade');
  const prev = sel.value;
  const options = [];
  for (const sem of S.state.semesters) {
    for (const c of sem.courses) {
      const p = coursePoints(c, S.state.scale, S.state.rawMethod);
      const cr = Number(c.credits);
      if (p == null || !(cr > 0)) continue;
      options.push({ id: c.id, label: `${c.name || t('course')} — ${sem.name} (${c.mode === 'raw' ? c.rawScore + '/' + c.rawTotal : c.grade})`, points: p, credits: cr });
    }
  }
  sel.innerHTML = options.map(o => `<option value="${o.id}">${escapeHtml(o.label)}</option>`).join('');
  if (options.find(o => o.id === prev)) sel.value = prev;
  gsel.innerHTML = gradeOptions(gsel.value);
  const box = $('retakeResult');
  if (!options.length) { box.className = 'result-box'; box.innerHTML = `<p>${t('retakeNoCourses')}</p>`; return; }
  const chosen = options.find(o => o.id === sel.value) || options[0];
  const newPoints = pointsMap(S.state.scale)[gsel.value];
  const cum = cumulativeStats(S.state.semesters, S.state.scale, S.state.rawMethod);
  const after = retakeEffect(cum, chosen.points, newPoints, chosen.credits);
  const delta = after - cum.gpa;
  box.className = 'result-box ' + (delta > 0.0001 ? 'ok' : delta < -0.0001 ? 'bad' : '');
  box.innerHTML = `<span class="kpi-label">${t('retakeResult')}</span><span class="big">${fmt(after)}</span>
    <p>${fmt(cum.gpa)} → ${fmt(after)} <span class="delta ${delta >= 0 ? 'up' : 'down'}">(${delta >= 0 ? '+' : ''}${fmt(delta)})</span></p>`;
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
}
function markCustom() { editingScale.id = 'custom'; $('scalePreset').value = 'custom'; }

function renderSettings() {
  $('studentName').value = S.state.studentName;
  const u = cloud.user();
  $('cloudText').textContent = u ? `${t('cloudSignedIn')} (${u.email || ''})` : t('cloudSignedOut');
  $('cloudAuthBtn').textContent = u ? t('logout') : t('login');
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

function resolveConflict() {
  return new Promise(resolve => {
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

// ================= ربط الأحداث =================
function bind() {
  window.addEventListener('hashchange', route);
  $('navToggle').onclick = () => $('mainnav').classList.toggle('open');
  document.addEventListener('click', e => { if (!e.target.closest('.mainnav, .navtoggle')) $('mainnav').classList.remove('open'); });

  $('themeBtn').onclick = () => { S.setSetting('theme', effectiveTheme() === 'dark' ? 'light' : 'dark'); applyTheme(); };
  $('langBtn').onclick = () => { S.setSetting('lang', S.state.lang === 'ar' ? 'en' : 'ar'); applyLang(); };

  $('newSemBtn').onclick = addSemester;
  $('newSemBtn2').onclick = addSemester;
  $('firstSemBtn').onclick = addSemester;
  $('addCourseBtn').onclick = () => addCourse();
  $('semName').addEventListener('change', e => S.renameSemester(S.state.activeSemesterId, e.target.value));
  $('semName').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  document.querySelectorAll('#modeSeg button').forEach(b => {
    b.onclick = () => {
      const mode = b.dataset.mode;
      const sem = S.activeSemester();
      if (!sem) return;
      S.switchSemesterMode(sem.id, mode, (c, m) => ({ ...c, ...convertCourse(c, m) }));
    };
  });

  // قائمة الفصل
  const menu = $('semMenu');
  $('semMenuBtn').onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.querySelector('[data-act="rename"]').onclick = async () => {
    const sem = S.activeSemester(); if (!sem) return;
    const name = await promptDialog(t('rename'), sem.name);
    if (name) S.renameSemester(sem.id, name);
  };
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

  // التقرير
  $('printBtn').onclick = () => { renderReport($('reportBody')); window.print(); };
  window.addEventListener('beforeprint', () => renderReport($('reportBody')));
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
  $('studentName').addEventListener('change', e => S.setSetting('studentName', e.target.value.trim()));
  $('clearAllBtn').onclick = async () => {
    if (!(await confirmDialog(t('confirmClearAll')))) return;
    const next = S.defaultState();
    next.lang = S.state.lang; next.theme = S.state.theme; next.scale = S.state.scale;
    S.replaceState(next, 'clear');
    toast(t('deleted'));
  };

  // النوافذ
  document.querySelectorAll('.modal-bg').forEach(m => {
    m.addEventListener('click', e => { if (e.target === m && m.id !== 'mergeModal') closeModal(m.id); });
    m.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => closeModal(m.id); });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { document.querySelectorAll('.modal-bg:not([hidden])').forEach(m => { if (m.id !== 'mergeModal') closeModal(m.id); }); $('assistantWindow').hidden = true; }
    if (e.ctrlKey && e.key === 'Enter' && currentView === 'calc') { e.preventDefault(); addCourse(); }
    if (e.ctrlKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault(); S.persist();
      if (cloud.user()) cloud.push().then(() => toast(t('saved'), { type: 'ok' })).catch(() => toast(t('cloudError'), { type: 'err' }));
      else toast(t('saved'), { type: 'ok' });
    }
  });

  // الاستماع للحالة
  S.subscribe((state, reason) => {
    if (reason === 'course:update') {
      const sem = S.activeSemester();
      renderSummary();
      if (sem) document.querySelectorAll('.course-row').forEach(row => { const c = sem.courses.find(x => x.id === row.dataset.id); if (c) updateRowPoints(row, c); });
      return;
    }
    if (reason === 'semester:rename') { renderSemChips(); const sem = S.activeSemester(); if (sem && $('semName').value !== sem.name) $('semName').value = sem.name; if (currentView === 'semesters') renderSemTable(); return; }
    if (reason === 'scale' || reason === 'setting:rawMethod' || reason === 'cloud:pull' || reason === 'import' || reason === 'clear' || reason === 'replace') editingScale = null;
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

  cloud.init({
    onUser: (u) => renderAuthUI(u),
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
