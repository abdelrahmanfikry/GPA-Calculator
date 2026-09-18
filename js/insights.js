// صفحة الإحصائيات والرؤى.
import { state } from './store.js';
import { cumulativeStats, worstCourses, gradeDistribution, byCategory, trend, achievements, projectedFinal, fmt, percentOf } from './gpa.js';
import { t, getLang } from './i18n.js';
import { escapeHtml } from './export.js';

let distChart = null;
let catChart = null;
const ACH_KEYS = ['firstCourse', 'twoSemesters', 'fourSemesters', 'eightSemesters', 'credits30', 'credits60', 'credits100', 'honors', 'excellent', 'perfectSemester', 'improving', 'comeback', 'goalHit'];

function colors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (k) => cs.getPropertyValue(k).trim();
  return { primary: v('--primary'), text: v('--text-2'), grid: v('--border'), success: v('--success'), warning: v('--warning'), danger: v('--danger'), info: v('--info'), surface: v('--surface') };
}

const PALETTE = ['#2563eb', '#0891b2', '#16a34a', '#84cc16', '#eab308', '#f97316', '#ef4444', '#a855f7', '#ec4899', '#64748b', '#334155'];

export function destroyInsightsCharts() {
  if (distChart) { distChart.destroy(); distChart = null; }
  if (catChart) { catChart.destroy(); catChart = null; }
}

export function renderInsights(container) {
  destroyInsightsCharts();
  const { scale, rawMethod, retakePolicy, semesters } = state;
  const cum = cumulativeStats(semesters, scale, rawMethod, retakePolicy);
  const graded = cum.perSemester.filter(p => p.gpa != null);
  const ach = achievements(semesters, cum, scale);

  if (graded.length < 1) {
    container.innerHTML = `<div class="panel"><div class="empty-state"><svg class="ic big"><use href="#i-spark"/></svg><p>${t('noInsights')}</p></div></div>${achievementsHtml(ach)}`;
    return;
  }

  const tr = trend(cum.perSemester);
  const worst = worstCourses(semesters, scale, rawMethod, cum, 5);
  const dist = gradeDistribution(semesters, scale, rawMethod);
  const cats = byCategory(semesters, scale, rawMethod);
  const avgCredits = graded.length ? graded.reduce((a, p) => a + p.credits, 0) / graded.length : 0;

  let html = `<div class="panel"><h2><svg class="ic"><use href="#i-spark"/></svg> ${t('insightsTitle')}</h2>`;
  if (tr) {
    const slopeTxt = (tr.slope >= 0 ? '+' : '') + fmt(tr.slope);
    html += `<div class="trend-note ${tr.direction}"><svg class="ic"><use href="#i-${tr.direction === 'down' ? 'down' : tr.direction === 'up' ? 'up' : 'info'}"/></svg><span>${t('trend' + tr.direction[0].toUpperCase() + tr.direction.slice(1), { slope: slopeTxt })}</span></div>`;
  }
  html += `<div class="insight-grid">
    <div class="kpi"><span class="kpi-label">${t('cumulativeGPA')}</span><span class="kpi-value">${fmt(cum.gpa)}</span><span class="kpi-sub">${fmt(percentOf(cum.gpa, scale.max), 1)}% · ${cum.credits} ${t('creditsShort')}</span></div>
    ${tr ? `<div class="kpi"><span class="kpi-label">${t('kpiBest')}</span><span class="kpi-value">${fmt(tr.best.gpa)}</span><span class="kpi-sub">${escapeHtml(tr.best.name)}</span></div>
    <div class="kpi"><span class="kpi-label">${t('kpiWorst')}</span><span class="kpi-value">${fmt(tr.worst.gpa)}</span><span class="kpi-sub">${escapeHtml(tr.worst.name)}</span></div>
    <div class="kpi"><span class="kpi-label">${t('kpiNext')}</span><span class="kpi-value">${fmt(Math.max(0, Math.min(scale.max, tr.next)))}</span><span class="kpi-sub">±${fmt(tr.stdDev)}</span></div>
    <div class="kpi"><span class="kpi-label">${t('kpiStd')}</span><span class="kpi-value">${fmt(tr.stdDev)}</span></div>` : ''}
    <div class="kpi"><span class="kpi-label">${t('kpiAvgCredits')}</span><span class="kpi-value">${fmt(avgCredits, 1)}</span></div>
    <div class="kpi"><span class="kpi-label">${t('earnedCredits')}</span><span class="kpi-value">${cum.earned}</span><span class="kpi-sub">/ ${cum.attempted}</span></div>
  </div></div>`;

  // المواد الأكثر ضرراً
  html += `<div class="two-col"><div class="panel"><h2>${t('worstTitle')}</h2>`;
  if (!worst.length) html += `<p class="muted">${t('worstNone')}</p>`;
  else {
    html += `<p class="muted small">${t('worstIntro')}</p><div class="table-wrap"><table class="table"><thead><tr><th>${t('course')}</th><th>${t('grade')}</th><th>${t('impact')}</th><th>${t('ifRetaken', { max: scale.max })}</th></tr></thead><tbody>`;
    for (const w of worst) {
      const g = w.course.mode === 'raw' ? `${w.course.rawScore}/${w.course.rawTotal}` : w.course.grade;
      html += `<tr><td><strong>${escapeHtml(w.course.name) || '—'}</strong><div class="hint">${escapeHtml(w.semester.name)} · ${w.credits} ${t('creditsShort')}</div></td><td class="num">${escapeHtml(g)}</td><td class="num" style="color:var(--danger)">−${fmt(w.impact)}</td><td class="num" style="color:var(--success)">${fmt(w.ifRetaken)} <span class="hint">(+${fmt(w.gain)})</span></td></tr>`;
    }
    html += `</tbody></table></div>`;
  }
  html += `</div><div class="panel"><h2>${t('distTitle')}</h2><div class="chart-sm"><canvas id="distChart"></canvas></div></div></div>`;

  // حسب التصنيف + التوقع
  const catKeys = Object.keys(cats).filter(k => k !== 'other');
  html += `<div class="two-col"><div class="panel"><h2>${t('catTitle')}</h2>`;
  if (!catKeys.length) html += `<p class="muted">${t('catNone')}</p>`;
  else html += `<div class="chart-sm"><canvas id="catChart"></canvas></div>`;
  html += `</div><div class="panel"><h2>${t('projTitle')}</h2>`;
  const remaining = state.degreeCredits > 0 ? Math.max(0, state.degreeCredits - cum.earned) : 0;
  if (state.degreeCredits > 0 && remaining > 0) {
    const steps = [scale.max, scale.max * 0.9, scale.max * 0.8, scale.max * 0.7, scale.max * 0.6].map(x => Math.round(x * 100) / 100);
    html += `<p class="muted small">${t('projIntro', { n: remaining })}</p><div class="proj-grid">${steps.map(g => `<div class="kpi"><span class="kpi-label">${fmt(g)}</span><span class="kpi-value">${fmt(projectedFinal(cum, remaining, g))}</span></div>`).join('')}</div>`;
  } else if (state.degreeCredits > 0) {
    html += `<p class="muted">${t('degreeDone')}</p>`;
  } else {
    html += `<p class="muted">${t('projSet')}</p>`;
  }
  html += `</div></div>`;

  html += achievementsHtml(ach);
  container.innerHTML = html;

  if (!window.Chart) return;
  const c = colors();
  const rtl = getLang() === 'ar';
  const labels = Object.keys(dist.counts).filter(k => dist.counts[k] > 0);
  if (labels.length) {
    distChart = new Chart(document.getElementById('distChart'), {
      type: 'doughnut',
      data: { labels: [...labels, ...(dist.pf ? [t('mode.pf')] : [])], datasets: [{ data: [...labels.map(k => dist.counts[k]), ...(dist.pf ? [dist.pf] : [])], backgroundColor: PALETTE, borderColor: c.surface, borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', rtl, labels: { color: c.text, font: { family: 'Cairo' }, boxWidth: 12 } } } },
    });
  }
  if (catKeys.length) {
    catChart = new Chart(document.getElementById('catChart'), {
      type: 'bar',
      data: { labels: catKeys.map(k => t('categories.' + k)), datasets: [{ data: catKeys.map(k => cats[k].gpa), backgroundColor: PALETTE.slice(0, catKeys.length), borderRadius: 8 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { rtl, callbacks: { label: (ctx) => `${fmt(ctx.raw)} · ${cats[catKeys[ctx.dataIndex]].count} ${t('coursesCount')}` } } }, scales: { x: { min: 0, max: scale.max, ticks: { color: c.text }, grid: { color: c.grid } }, y: { ticks: { color: c.text, font: { family: 'Cairo' } }, grid: { display: false } } } },
    });
  }
}

function achievementsHtml(unlocked) {
  const set = new Set(unlocked);
  return `<div class="panel"><h2><svg class="ic"><use href="#i-star"/></svg> ${t('achievementsTitle')} <span class="hint">${set.size}/${ACH_KEYS.length}</span></h2><div class="ach-grid">${ACH_KEYS.map(k => {
    const [title, sub] = t('achievements.' + k);
    return `<div class="ach ${set.has(k) ? '' : 'locked'}"><svg class="ic"><use href="#i-star"/></svg><div class="ach-title">${title}</div><div class="ach-sub">${sub}</div></div>`;
  }).join('')}</div></div>`;
}
