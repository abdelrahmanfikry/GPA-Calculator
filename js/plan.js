// صفحة خطة التخرج: مواد البرنامج بمتطلباتها، الحالة، والمتاح الترم الجاي، وتوزيع الباقي.
import * as S from './store.js';
import { curriculumStatus, planRemaining, parseCurriculum } from './gpa.js';
import { t } from './i18n.js';
import { escapeHtml } from './export.js';

const $ = (id) => document.getElementById(id);
let ctx = null;
let bound = false;
let editingItem = null;

export function initPlan(c) {
  ctx = c;
  if (bound) return;
  bound = true;
  $('planAddBtn').onclick = () => openItemModal(null);
  $('planPasteBtn').onclick = () => { $('planPasteText').value = ''; $('planPastePreview').textContent = ''; ctx.openModal('planPasteModal'); setTimeout(() => $('planPasteText').focus(), 30); };
  $('planPasteText').oninput = () => { const n = parseCurriculum($('planPasteText').value).length; $('planPastePreview').textContent = n ? `${n} ✓` : ''; };
  $('planPasteAdd').onclick = () => {
    const rows = parseCurriculum($('planPasteText').value);
    if (!rows.length) { ctx.toast(t('pasteNone'), { type: 'err' }); return; }
    S.addCurriculumItems(rows); ctx.closeModal('planPasteModal'); ctx.toast(t('pasteAdded', { n: rows.length }), { type: 'ok' });
  };
  $('planClearBtn').onclick = async () => { if (await ctx.confirmDialog(t('planClear') + '؟')) S.clearCurriculum(); };
  $('planItemForm').onsubmit = (e) => { e.preventDefault(); saveItem(); };
  $('planItemDelete').onclick = () => { if (editingItem) { S.deleteCurriculumItem(editingItem); ctx.closeModal('planItemModal'); } };
  ['planStartTerm', 'planStartYear', 'planIncludeSummer', 'planMaxCreditsIn'].forEach(id => $(id).addEventListener('change', renderGenerated));
}

export function renderPlan() {
  const cur = S.state.curriculum;
  $('planEmpty').hidden = cur.length > 0;
  $('planBody').hidden = cur.length === 0;
  if (!cur.length) return;
  const status = curriculumStatus(cur, S.state.semesters, S.state.scale, S.state.rawMethod, S.state.activeSemesterId);
  const counts = { passed: 0, inProgress: 0, available: 0, locked: 0 };
  let creditsLeft = 0;
  for (const [, r] of status) { counts[r.status]++; if (r.status !== 'passed') creditsLeft += r.item.credits; }
  $('planKpis').innerHTML = `
    <div class="kpi"><span class="kpi-label">${t('planKpis.total')}</span><span class="kpi-value">${cur.length}</span></div>
    <div class="kpi"><span class="kpi-label">${t('planKpis.passed')}</span><span class="kpi-value" style="color:var(--success)">${counts.passed}</span></div>
    <div class="kpi"><span class="kpi-label">${t('planKpis.available')}</span><span class="kpi-value" style="color:var(--primary)">${counts.available}</span></div>
    <div class="kpi"><span class="kpi-label">${t('planKpis.locked')}</span><span class="kpi-value" style="color:var(--text-3)">${counts.locked}</span></div>
    <div class="kpi"><span class="kpi-label">${t('planKpis.creditsLeft')}</span><span class="kpi-value">${creditsLeft}</span></div>`;
  const pct = cur.length ? (counts.passed / cur.length) * 100 : 0;
  $('planBar').style.width = pct + '%';

  // المتاح الترم الجاي
  const avail = [...status.values()].filter(r => r.status === 'available').sort((a, b) => a.item.level - b.item.level);
  $('planAvailable').innerHTML = avail.length ? avail.map(r => `<span class="chip ${r.retake ? 'retake' : ''}" title="${escapeHtml(r.item.name)}">${escapeHtml(r.item.code || r.item.name)}${r.retake ? ` · ${t('planRetake')}` : ''} <small>${r.item.credits}${t('creditsShort')}</small></span>`).join('') : `<span class="muted">—</span>`;

  // الجدول
  const byLevel = new Map();
  for (const r of status.values()) { const l = r.item.level || 0; if (!byLevel.has(l)) byLevel.set(l, []); byLevel.get(l).push(r); }
  const levels = [...byLevel.keys()].sort((a, b) => a - b);
  $('planTable').innerHTML = levels.map(l => `
    <tbody>
      <tr class="lvl"><td colspan="7">${l ? `${t('planLevel')} ${l}` : '—'}</td></tr>
      ${byLevel.get(l).map(r => `<tr class="st-${r.status}" data-id="${r.item.id}">
        <td><strong>${escapeHtml(r.item.code)}</strong></td><td>${escapeHtml(r.item.name)}</td><td class="num">${r.item.credits}</td>
        <td>${r.item.prereqs.map(p => `<span class="chip sm">${escapeHtml(p)}</span>`).join(' ') || '—'}</td>
        <td>${r.item.category ? t('categories.' + r.item.category) : '—'}</td>
        <td>${r.item.terms.length ? r.item.terms.map(x => t('termNames.' + x)).join(' / ') : '—'}</td>
        <td><span class="pstatus ${r.status}">${t('planStatus.' + r.status)}${r.retake ? ` (${t('planRetake')})` : ''}</span></td>
      </tr>`).join('')}
    </tbody>`).join('');
  $('planTable').querySelectorAll('tr[data-id]').forEach(tr => { tr.onclick = () => openItemModal(tr.dataset.id); });

  renderGenerated();
}

function guessStart() {
  const m = new Date().getMonth();
  return m >= 8 || m <= 0 ? 'fall' : m <= 4 ? 'spring' : 'summer';
}

function renderGenerated() {
  const cur = S.state.curriculum;
  if (!cur.length) return;
  if (!$('planStartTerm').value) $('planStartTerm').value = guessStart();
  if (!$('planStartYear').value) $('planStartYear').value = new Date().getFullYear() + (guessStart() === 'fall' && new Date().getMonth() <= 0 ? 0 : 0);
  if (!$('planMaxCreditsIn').value) $('planMaxCreditsIn').value = S.state.maxCredits || 18;
  const status = curriculumStatus(cur, S.state.semesters, S.state.scale, S.state.rawMethod, S.state.activeSemesterId);
  const { plan, unplaced } = planRemaining(cur, status, {
    maxCredits: Number($('planMaxCreditsIn').value) || 18,
    startTerm: $('planStartTerm').value,
    startYear: Number($('planStartYear').value) || new Date().getFullYear(),
    includeSummer: $('planIncludeSummer').checked,
  });
  const nonEmpty = plan.filter(p => p.courses.length);
  const last = nonEmpty[nonEmpty.length - 1];
  $('planResult').innerHTML = (nonEmpty.length ? `<p class="trend-note up"><svg class="ic"><use href="#i-cap"/></svg>${t('planEta', { term: t('termName', { term: t('termNames.' + last.term), year: last.year }) })}</p>` : '') +
    `<div class="plan-terms">${nonEmpty.map(p => `<div class="plan-term"><h4>${t('termName', { term: t('termNames.' + p.term), year: p.year })} <span class="hint">${p.credits} ${t('creditsShort')}</span></h4><ul>${p.courses.map(c => `<li><strong>${escapeHtml(c.code)}</strong> ${escapeHtml(c.name)} <small>${c.credits}${t('creditsShort')}</small></li>`).join('')}</ul></div>`).join('')}</div>` +
    (unplaced.length ? `<p class="warn">${t('planUnplaced', { n: unplaced.length })}: ${unplaced.map(u => escapeHtml(u.code)).join(', ')}</p>` : '');
}

function openItemModal(id) {
  editingItem = id;
  const x = id ? S.state.curriculum.find(y => y.id === id) : null;
  $('planItemTitle').textContent = id ? t('edit') : t('planAdd');
  $('piCode').value = x ? x.code : '';
  $('piName').value = x ? x.name : '';
  $('piCredits').value = x ? x.credits : 3;
  $('piPrereqs').value = x ? x.prereqs.join(' + ') : '';
  $('piCategory').value = x ? x.category : '';
  $('piLevel').value = x ? x.level || '' : '';
  ['fall', 'spring', 'summer'].forEach(k => { $('pi_' + k).checked = x ? x.terms.includes(k) : false; });
  $('planItemDelete').hidden = !id;
  ctx.openModal('planItemModal');
  setTimeout(() => $('piCode').focus(), 30);
}
function saveItem() {
  const data = {
    code: $('piCode').value.trim(), name: $('piName').value.trim(), credits: Number($('piCredits').value) || 0,
    prereqs: $('piPrereqs').value.split(/\+|,|\//).map(s => s.trim()).filter(Boolean), category: $('piCategory').value,
    level: Number($('piLevel').value) || 0, terms: ['fall', 'spring', 'summer'].filter(k => $('pi_' + k).checked),
  };
  if (!data.code && !data.name) { $('piCode').focus(); return; }
  if (editingItem) S.updateCurriculumItem(editingItem, data); else S.addCurriculumItem(data);
  ctx.closeModal('planItemModal');
}
