// رسمة الساعات والنقاط: عرض كل عمود = ساعات المادة، وارتفاعه = نقاطها.
// المساحة = نقاط الجودة، فالمعدل هو حرفياً متوسط الارتفاع — والخط الأحمر بيقع عليه.
import { fmt } from './gpa.js';
import { t } from './i18n.js';
import { escapeHtml } from './export.js';

/** items: [{ id, name, tag, credits, points|null, fail, off }] */
export function renderSkyline(box, items, { max, line = null, onPick = null, note = '' }) {
  const list = items.filter(x => x.credits > 0);
  box.hidden = !list.length;
  if (!list.length) { box.innerHTML = ''; return; }
  const ticks = Array.from({ length: Math.floor(max) + 1 }, (_, i) => i).filter(i => i > 0 && i <= max);
  const tier = (x) => (x.points == null ? 'wait' : x.fail ? 'fail' : x.points / max >= 0.9 ? 't4' : x.points / max >= 0.75 ? 't3' : x.points / max >= 0.6 ? 't2' : 't1');
  const Tag = onPick ? 'button' : 'div';
  box.innerHTML = `<div class="sky-plot">
      ${ticks.map(i => `<i class="sky-tick" style="bottom:${(i / max) * 100}%"><b>${i}</b></i>`).join('')}
      <div class="sky-bars">${list.map(x => {
        const label = `${x.name || t('course')}: ${x.points == null ? t('pendingShort') : `\u2066${x.tag}\u2069 = ${fmt(x.points)}`} · ${x.credits} ${t('creditsWord')}${x.off ? ` · ${t('notCounted')}` : ''}`;
        return `<${Tag} ${onPick ? 'type="button"' : 'role="img"'} class="sky-bar ${tier(x)}${x.off ? ' off' : ''}" data-id="${escapeHtml(x.id)}" style="flex-grow:${x.credits}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><span class="sky-fill" style="height:${x.points == null ? 100 : Math.max((x.points / max) * 100, 2)}%"><em>${escapeHtml(x.points == null ? '؟' : x.tag)}</em></span></${Tag}>`;
      }).join('')}</div>
      ${line != null ? `<div class="sky-line" style="bottom:${(line / max) * 100}%" aria-hidden="true"></div>` : ''}
    </div>
    <div class="sky-x" aria-hidden="true">${list.map(x => `<span style="flex-grow:${x.credits}">${x.credits}</span>`).join('')}</div>
    ${note ? `<p class="sky-note">${note}</p>` : ''}`;
  if (onPick) box.querySelectorAll('.sky-bar').forEach(b => { b.onclick = () => onPick(b.dataset.id); });
}
