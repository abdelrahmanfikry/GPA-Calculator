// مشاركة كصورة: كارت 1080×1080 مرسوم بالكانفاس (بدون مكتبات).
import { state } from './store.js';
import { cumulativeStats, standing, percentOf, fmt } from './gpa.js';
import { t, getLang } from './i18n.js';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export async function renderShareCard() {
  const S = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rtl = getLang() === 'ar';
  const cum = cumulativeStats(state.semesters, state.scale, state.rawMethod, state.retakePolicy);
  const st = standing(cum.gpa, state.scale.max);
  try { await document.fonts.load('800 120px Cairo'); await document.fonts.load('700 40px Cairo'); } catch { /* ignore */ }
  const font = (w, s) => `${w} ${s}px Cairo, "Segoe UI", sans-serif`;

  // خلفية متدرجة
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, '#1e3a8a'); g.addColorStop(0.6, '#1d4ed8'); g.addColorStop(1, '#0ea5e9');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // دوائر زخرفية
  ctx.globalAlpha = 0.12; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(S * 0.9, S * 0.1, 260, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(S * 0.1, S * 0.95, 200, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;

  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.font = font(700, 40);
  ctx.fillText(t('appName'), S / 2, 110);
  if (state.studentName) { ctx.font = font(600, 44); ctx.fillStyle = '#fff'; ctx.fillText(state.studentName, S / 2, 175); }
  if (state.university || state.major) { ctx.font = font(400, 30); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText([state.university, state.major].filter(Boolean).join(' · '), S / 2, 220); }

  // الكارت الأبيض
  roundRect(ctx, 110, 270, S - 220, 520, 48);
  ctx.fillStyle = 'rgba(255,255,255,.96)'; ctx.fill();
  ctx.fillStyle = '#475569'; ctx.font = font(700, 34);
  ctx.fillText(t('cumulativeGPA'), S / 2, 345);
  ctx.fillStyle = '#1d4ed8'; ctx.font = font(800, 190);
  ctx.fillText(fmt(cum.gpa), S / 2, 530);
  ctx.fillStyle = '#94a3b8'; ctx.font = font(600, 36);
  ctx.fillText(`/ ${state.scale.max}  ·  ${fmt(percentOf(cum.gpa, state.scale.max), 1)}%`, S / 2, 590);
  if (st) {
    const colors = { excellent: '#16a34a', veryGood: '#0891b2', good: '#2563eb', pass: '#d97706', fail: '#dc2626' };
    ctx.font = font(800, 38);
    const label = t('standing.' + st);
    const w = ctx.measureText(label).width + 80;
    roundRect(ctx, S / 2 - w / 2, 630, w, 74, 37);
    ctx.fillStyle = colors[st] + '22'; ctx.fill();
    ctx.fillStyle = colors[st]; ctx.fillText(label, S / 2, 682);
  }

  // صف الأرقام
  const stats = [[String(state.semesters.length), t('semesters')], [String(cum.credits), t('credits')], [String(cum.courses), t('coursesCount')]];
  const bw = 250, gap = 30, x0 = (S - (bw * 3 + gap * 2)) / 2;
  stats.forEach(([v, l], i) => {
    const x = x0 + i * (bw + gap);
    roundRect(ctx, x, 830, bw, 130, 28); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = font(800, 54); ctx.fillText(v, x + bw / 2, 895);
    ctx.font = font(600, 26); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(l, x + bw / 2, 940);
  });

  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = font(600, 26);
  ctx.fillText('abdelrahmanfikry.github.io/GPA', S / 2, 1030);

  return new Promise(resolve => canvas.toBlob(b => resolve({ blob: b, url: canvas.toDataURL('image/png') }), 'image/png'));
}
