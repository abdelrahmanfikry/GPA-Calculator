// التصدير: CSV، JSON، رابط مشاركة، وتقرير الطباعة (اللي بيطلع PDF من المتصفح بدعم كامل للعربي).
import { state, encodeShare } from './store.js';
import { cumulativeFor, coursePoints, coursePercent, letterForPercent, fmt, standing, percentOf, replacedCourseIds } from './gpa.js';
import { t, formatDate } from './i18n.js';

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function download(filename, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function gradeLabel(c) {
  if (c.mode === 'raw') return `${c.rawScore}/${c.rawTotal}`;
  if (c.mode === 'pf') return c.grade === 'F' ? t('fail') : t('pass');
  if (c.mode === 'w') return t('withdrawn');
  return c.grade === '' || c.grade == null ? '' : String(c.grade);
}

/** اسم مادة بيبدأ بـ = أو @ كان إكسل هينفّذه كمعادلة */
function csvSafe(v) { const s = String(v ?? ''); return typeof v === 'string' && /^[=@+\-\t]/.test(s) && Number.isNaN(Number(s)) ? "'" + s : s; }

export function exportCSV() {
  const rows = [...(state.prior ? [['Previous record', '', '', state.prior.gpa, '', state.prior.credits], []] : []), ['Semester', 'Course', 'Mode', 'Grade', 'Points', 'Credits', 'Percent', 'Category', 'Retake', 'Note']];
  for (const s of state.semesters) {
    for (const c of s.courses) {
      const p = coursePoints(c, state.scale, state.rawMethod);
      const pct = coursePercent(c);
      rows.push([s.name, c.name, c.mode, gradeLabel(c), p == null ? '' : p.toFixed(2), c.credits, pct == null ? '' : pct.toFixed(1), c.category || '', c.retakeOf ? 'yes' : '', c.note || '']);
    }
  }
  const cum = cumulativeFor(state);
  rows.push([]);
  rows.push(['Cumulative GPA', fmt(cum.gpa), 'Credits', cum.credits, 'Earned', cum.earned]);
  const csv = '﻿' + rows.map(r => r.map(v => `"${csvSafe(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  download(`gpa-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportJSON() {
  const { lang, theme, activeSemesterId, ...data } = state; // eslint-disable-line no-unused-vars
  download(`gpa-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'gpa-calculator', exportedAt: new Date().toISOString(), data }, null, 2), 'application/json');
}

export function readJSONFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        const parsed = JSON.parse(r.result);
        resolve(parsed && parsed.data ? parsed.data : parsed);
      } catch (e) { reject(e); }
    };
    r.onerror = reject;
    r.readAsText(file);
  });
}

export function shareURL() {
  const base = location.origin + location.pathname;
  return `${base}#share=${encodeShare()}`;
}

/** يبني HTML التقرير داخل الحاوية (نفس الصفحة، والطباعة بتخفي الباقي) */
export function renderReport(container) {
  const cum = cumulativeFor(state);
  const excluded = replacedCourseIds(state.semesters, state.retakePolicy, state.scale, state.rawMethod);
  const st = standing(cum.gpa, state.scale.max);
  const pct = percentOf(cum.gpa, state.scale.max);
  const meta = [state.university, state.major].filter(Boolean).join(' · ');
  let html = `
    <header class="report-head">
      <div>
        <h2>${t('reportTitle')}</h2>
        ${state.studentName ? `<p class="report-student">${t('student')}: <strong>${escapeHtml(state.studentName)}</strong></p>` : ''}
        ${meta ? `<p class="report-meta">${escapeHtml(meta)}</p>` : ''}
        <p class="muted">${t('generatedOn')}: ${formatDate(Date.now())}</p>
      </div>
      <div class="report-kpis">
        <div class="kpi"><span class="kpi-label">${t('cumulativeGPA')}</span><span class="kpi-value">${fmt(cum.gpa)}</span><span class="muted">/ ${state.scale.max}</span></div>
        <div class="kpi"><span class="kpi-label">${t('percentage')}</span><span class="kpi-value">${fmt(pct, 1)}%</span></div>
        <div class="kpi"><span class="kpi-label">${t('totalCredits')}</span><span class="kpi-value">${cum.credits}</span></div>
        <div class="kpi"><span class="kpi-label">${t('earnedCredits')}</span><span class="kpi-value">${cum.earned}</span></div>
        <div class="kpi"><span class="kpi-label">${t('standingLabel')}</span><span class="kpi-value small">${st ? t('standing.' + st) : '—'}</span></div>
      </div>
    </header>`;
  if (cum.prior) html += `<p class="report-prior">${t('priorLine', { gpa: fmt(cum.prior.gpa), credits: cum.prior.credits })}</p>`;

  if (!state.semesters.length) {
    html += `<p class="empty">${t('noSemesters')}</p>`;
  }
  for (const ps of cum.perSemester) {
    const sem = state.semesters.find(s => s.id === ps.id);
    html += `<section class="report-sem">
      <div class="report-sem-head">
        <h3>${escapeHtml(sem.name)}</h3>
        <div class="report-sem-stats">
          <span>${t('semesterGPA')}: <strong>${fmt(ps.gpa)}</strong></span>
          <span>${t('cgpaShort')}: <strong>${fmt(ps.cumulative)}</strong></span>
          <span>${t('credits')}: <strong>${ps.credits}</strong></span>
          ${ps.goal != null ? `<span>${t('semesterGoal')}: <strong>${fmt(ps.goal)}</strong></span>` : ''}
          ${ps.raw ? `<span>${t('total')}: <strong>${ps.raw.score} / ${ps.raw.total}</strong> (${fmt((ps.raw.score / ps.raw.total) * 100, 1)}%)</span>` : ''}
        </div>
      </div>
      <table class="report-table">
        <thead><tr><th>#</th><th>${t('course')}</th><th>${t('category')}</th><th>${t('grade')}</th><th>${t('scalePoints')}</th><th>${t('credits')}</th></tr></thead>
        <tbody>`;
    sem.courses.forEach((c, i) => {
      const p = coursePoints(c, state.scale, state.rawMethod);
      const pctc = coursePercent(c);
      let g = `<bdi dir="${c.mode === 'pf' || c.mode === 'w' ? 'auto' : 'ltr'}">${escapeHtml(gradeLabel(c))}</bdi>`;
      if (c.mode === 'raw' && pctc != null) {
        const letter = letterForPercent(pctc, state.scale);
        g += ` <span class="muted">(${fmt(pctc, 1)}%${letter ? ' · ' + escapeHtml(letter) : ''})</span>`;
      }
      const flags = [];
      if (c.retakeOf) flags.push(t('retakeBadge'));
      if (excluded.has(c.id)) flags.push(t('replacedBadge') === 'replacedBadge' ? t('notCounted') : t('replacedBadge'));
      if (c.mode === 'pf' || c.mode === 'w') flags.push(t('notCounted'));
      const invalid = ['letter', 'numeric', 'raw'].includes(c.mode) && p == null;
      html += `<tr class="${invalid ? 'row-invalid' : ''}"><td>${i + 1}</td><td>${escapeHtml(c.name) || '<span class="muted">—</span>'}${flags.length ? ` <span class="muted small">(${flags.join(' · ')})</span>` : ''}${c.note ? `<div class="hint">${escapeHtml(c.note)}</div>` : ''}</td><td>${c.category ? t('categories.' + c.category) : '—'}</td><td>${g}</td><td>${fmt(p)}</td><td>${escapeHtml(c.credits)}</td></tr>`;
    });
    html += `</tbody></table></section>`;
  }

  html += `<section class="report-scale">
    <h3>${t('scaleTitle')}</h3>
    <div class="scale-chips">${state.scale.grades.map(g => `<span class="chip" dir="ltr">${escapeHtml(g.key)} = ${g.points}${g.minPercent != null ? ` <span class="muted">(≥${g.minPercent}%)</span>` : ''}</span>`).join('')}</div>
  </section>`;
  container.innerHTML = html;
}
