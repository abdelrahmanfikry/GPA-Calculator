// صفحة الأدوات: حاسبة درجة المادة + محوّل المعدلات.
import { state } from './store.js';
import { courseGradeCalc, convertGPA, letterForPercent, fmt } from './gpa.js';
import { t } from './i18n.js';
import { escapeHtml } from './export.js';

const KEY = 'gpa.tools';
let comps = null;
let bound = false;

function defaultComps() {
  return [
    { name: t('comps.midterm'), weight: 20, score: '' },
    { name: t('comps.coursework'), weight: 20, score: '' },
    { name: t('comps.project'), weight: 10, score: '' },
    { name: t('comps.final'), weight: 50, score: '' },
  ];
}

function loadComps() {
  if (comps) return comps;
  try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && Array.isArray(raw.comps)) comps = raw.comps; } catch { /* ignore */ }
  if (!comps) comps = defaultComps();
  return comps;
}

function saveComps() { try { localStorage.setItem(KEY, JSON.stringify({ comps })); } catch { /* ignore */ } }

const $ = (id) => document.getElementById(id);

export function initTools() {
  if (bound) return;
  bound = true;
  $('gcAdd').onclick = () => { loadComps().push({ name: '', weight: 10, score: '' }); saveComps(); renderGradeCalc(); const rows = $('gcTable').querySelectorAll('tbody tr'); rows[rows.length - 1]?.querySelector('input').focus(); };
  $('cvValue').addEventListener('input', renderConverter);
  $('cvFrom').addEventListener('change', renderConverter);
}

export function renderTools() {
  renderGradeCalc();
  renderConverter();
}

function renderGradeCalc() {
  const list = loadComps();
  const tbody = $('gcTable').querySelector('tbody');
  tbody.innerHTML = '';
  list.forEach((c, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input type="text" maxlength="40" value="${escapeHtml(c.name)}" placeholder="${t('component')}"></td>
      <td><input type="number" min="0" max="100" step="1" value="${c.weight}"></td>
      <td><input type="number" min="0" max="100" step="0.5" value="${c.score === '' ? '' : c.score}" placeholder="—"></td>
      <td><button class="iconbtn danger" title="${t('remove')}"><svg class="ic"><use href="#i-trash"/></svg></button></td>`;
    const [n, w, s] = tr.querySelectorAll('input');
    n.oninput = () => { c.name = n.value; saveComps(); };
    w.oninput = () => { c.weight = w.value === '' ? 0 : Number(w.value); saveComps(); renderGcResults(); };
    s.oninput = () => { c.score = s.value === '' ? '' : Number(s.value); saveComps(); renderGcResults(); };
    tr.querySelector('button').onclick = () => { list.splice(i, 1); saveComps(); renderGradeCalc(); };
    tbody.appendChild(tr);
  });
  renderGcResults();
}

function renderGcResults() {
  const r = courseGradeCalc(loadComps(), state.scale);
  const warn = $('gcWeightWarn');
  warn.hidden = Math.abs(r.totalWeight - 100) < 0.01;
  warn.textContent = t('weightWarn', { sum: fmt(r.totalWeight, 0) });
  $('gcKpis').innerHTML = `
    <div class="kpi"><span class="kpi-label">${t('currentPct')}</span><span class="kpi-value">${r.currentPercent == null ? '—' : fmt(r.currentPercent, 1) + '%'}</span><span class="kpi-sub"><bdi dir="ltr">${r.letterNow ? escapeHtml(r.letterNow) : ''}</bdi></span></div>
    <div class="kpi"><span class="kpi-label">${t('maxPossible')}</span><span class="kpi-value">${r.maxPossible == null ? '—' : fmt(r.maxPossible, 1) + '%'}</span><span class="kpi-sub"><bdi dir="ltr">${r.maxPossible == null ? '' : escapeHtml(letterForPercent(r.maxPossible, state.scale) || '')}</bdi></span></div>
    <div class="kpi"><span class="kpi-label">${t('remainingWeight')}</span><span class="kpi-value">${fmt(r.remaining, 0)}%</span></div>`;
  const tbody = $('gcNeeded').querySelector('tbody');
  tbody.innerHTML = r.targets.map(x => {
    let cell, cls;
    if (x.needed == null) { cls = x.reachable ? 'sec' : 'bad'; cell = x.reachable ? t('secured') : t('unreachable'); }
    else if (x.needed <= 0) { cls = 'sec'; cell = t('secured'); }
    else if (x.needed > 100) { cls = 'bad'; cell = `${fmt(x.needed, 1)}% — ${t('unreachable')}`; }
    else { cls = 'ok'; cell = `${fmt(x.needed, 1)}%`; }
    return `<tr><td><strong><bdi dir="ltr">${escapeHtml(x.key)}</bdi></strong> <span class="hint">≥${x.minPercent}%</span></td><td class="${cls}">${cell}</td></tr>`;
  }).join('');
}

function renderConverter() {
  const v = Number($('cvValue').value);
  const from = Number($('cvFrom').value);
  const box = $('cvResult');
  if (Number.isNaN(v) || $('cvValue').value === '' || v < 0 || v > from) { box.innerHTML = ''; return; }
  const targets = [4, 5, 100].filter(x => x !== from);
  const pct = convertGPA(v, from, 100);
  const letter = letterForPercent(pct, state.scale);
  box.innerHTML = `<div class="cv-results">${targets.map(to => `<div class="kpi"><span class="kpi-label">${t(to === 100 ? 'scale100' : to === 5 ? 'scale5' : 'scale4')}</span><span class="kpi-value">${fmt(convertGPA(v, from, to), to === 100 ? 1 : 2)}${to === 100 ? '%' : ''}</span></div>`).join('')}
    <div class="kpi"><span class="kpi-label">${t('letterEquiv')}</span><span class="kpi-value"><bdi dir="ltr">${letter ? escapeHtml(letter) : '—'}</bdi></span></div></div>`;
}
