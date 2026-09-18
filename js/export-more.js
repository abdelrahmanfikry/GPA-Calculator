// تصدير Excel حقيقي (SheetJS) وPDF مباشر (html2canvas + jsPDF) — المكتبات تُحمَّل عند الحاجة فقط.
import { state } from './store.js';
import { cumulativeStats, coursePoints, coursePercent, fmt } from './gpa.js';
import { t } from './i18n.js';
import { gradeLabel, download } from './export.js';

const loaded = {};
function loadScript(src) {
  if (loaded[src]) return loaded[src];
  loaded[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('load ' + src)); };
    document.head.appendChild(s);
  });
  return loaded[src];
}

export async function exportXLSX() {
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const XLSX = window.XLSX;
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: state.lang === 'ar' }] };
  const cum = cumulativeStats(state.semesters, state.scale, state.rawMethod, state.retakePolicy);

  // ورقة الملخص
  const summary = [
    [t('reportTitle')], [],
    [t('student'), state.studentName || ''], [t('university'), state.university || ''], [t('majorLabel'), state.major || ''], [],
    [t('cumulativeGPA'), Number(fmt(cum.gpa))], [t('totalCredits'), cum.credits], [t('earnedCredits'), cum.earned], [],
    [t('semesterCol'), t('coursesCount'), t('credits'), t('semesterGPA'), t('cgpaShort'), t('semesterGoal')],
    ...cum.perSemester.map(p => [p.name, p.count, p.credits, p.gpa == null ? '' : Number(fmt(p.gpa)), p.cumulative == null ? '' : Number(fmt(p.cumulative)), p.goal ?? '']),
  ];
  const ws0 = XLSX.utils.aoa_to_sheet(summary);
  ws0['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws0, t('reportTitle').slice(0, 30));

  // ورقة لكل فصل
  const used = new Set();
  for (const s of state.semesters) {
    const rows = [[t('course'), t('planCode'), t('grade'), t('scalePoints'), t('credits'), t('percentage'), t('category'), t('note')]];
    for (const c of s.courses) {
      const p = coursePoints(c, state.scale, state.rawMethod);
      const pct = coursePercent(c);
      rows.push([c.name, c.code || '', gradeLabel(c), p == null ? '' : Number(fmt(p)), c.credits, pct == null ? '' : Number(fmt(pct, 1)), c.category ? t('categories.' + c.category) : '', c.note || '']);
    }
    const ps = cum.perSemester.find(x => x.id === s.id);
    rows.push([]); rows.push([t('semesterGPA'), '', '', ps && ps.gpa != null ? Number(fmt(ps.gpa)) : '', ps ? ps.credits : '']);
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 26 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 30 }];
    let name = s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'S';
    let k = 2; const base = name; while (used.has(name)) name = `${base} (${k++})`; used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  // ورقة كل المواد
  const all = [[t('semesterCol'), t('course'), t('planCode'), t('grade'), t('scalePoints'), t('credits'), t('category')]];
  for (const s of state.semesters) for (const c of s.courses) { const p = coursePoints(c, state.scale, state.rawMethod); all.push([s.name, c.name, c.code || '', gradeLabel(c), p == null ? '' : Number(fmt(p)), c.credits, c.category ? t('categories.' + c.category) : '']); }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(all), 'All');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  download(`gpa-${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

/** PDF مباشر من عنصر التقرير: يرسم الـ DOM لصورة ثم يقسمها على صفحات A4 */
export async function exportPDF(el, filename = 'gpa-report.pdf') {
  await Promise.all([
    loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'),
    loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'),
  ]);
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#fff';
  const canvas = await window.html2canvas(el, { scale: 2, backgroundColor: bg, useCORS: true, logging: false, windowWidth: Math.max(el.scrollWidth, 900) });
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const pw = pdf.internal.pageSize.getWidth();
  const ph = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const imgW = pw - margin * 2;
  const pxPerMm = canvas.width / imgW;
  const pageHpx = Math.floor((ph - margin * 2) * pxPerMm);
  let y = 0, first = true;
  while (y < canvas.height) {
    const h = Math.min(pageHpx, canvas.height - y);
    const slice = document.createElement('canvas');
    slice.width = canvas.width; slice.height = h;
    slice.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (!first) pdf.addPage();
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, imgW, h / pxPerMm);
    first = false; y += h;
  }
  pdf.save(filename);
}
