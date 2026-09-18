// سلالم الدرجات الجاهزة + أدوات مساعدة.
// كل سلم: id، الحد الأقصى، الدرجات بالترتيب من الأعلى للأقل،
// ولكل درجة: النقاط + أقل نسبة مئوية تحققها (للتحويل من الدرجة الخام).

export const PRESETS = {
  egypt4: {
    id: 'egypt4',
    max: 4,
    grades: [
      { key: 'A+', points: 4.0,  minPercent: 95 },
      { key: 'A',  points: 3.75, minPercent: 90 },
      { key: 'B+', points: 3.5,  minPercent: 85 },
      { key: 'B',  points: 3.0,  minPercent: 80 },
      { key: 'C+', points: 2.75, minPercent: 75 },
      { key: 'C',  points: 2.5,  minPercent: 70 },
      { key: 'D+', points: 2.25, minPercent: 65 },
      { key: 'D',  points: 2.0,  minPercent: 60 },
      { key: 'F',  points: 0.0,  minPercent: 0 },
    ],
  },
  us4: {
    id: 'us4',
    max: 4,
    grades: [
      { key: 'A',  points: 4.0, minPercent: 93 },
      { key: 'A-', points: 3.7, minPercent: 90 },
      { key: 'B+', points: 3.3, minPercent: 87 },
      { key: 'B',  points: 3.0, minPercent: 83 },
      { key: 'B-', points: 2.7, minPercent: 80 },
      { key: 'C+', points: 2.3, minPercent: 77 },
      { key: 'C',  points: 2.0, minPercent: 73 },
      { key: 'C-', points: 1.7, minPercent: 70 },
      { key: 'D+', points: 1.3, minPercent: 67 },
      { key: 'D',  points: 1.0, minPercent: 60 },
      { key: 'F',  points: 0.0, minPercent: 0 },
    ],
  },
  gulf5: {
    id: 'gulf5',
    max: 5,
    grades: [
      { key: 'A+', points: 5.0,  minPercent: 95 },
      { key: 'A',  points: 4.75, minPercent: 90 },
      { key: 'B+', points: 4.5,  minPercent: 85 },
      { key: 'B',  points: 4.0,  minPercent: 80 },
      { key: 'C+', points: 3.5,  minPercent: 75 },
      { key: 'C',  points: 3.0,  minPercent: 70 },
      { key: 'D+', points: 2.5,  minPercent: 65 },
      { key: 'D',  points: 2.0,  minPercent: 60 },
      { key: 'F',  points: 1.0,  minPercent: 0 },
    ],
  },
};

export const DEFAULT_SCALE_ID = 'egypt4';

export function cloneScale(scale) {
  return {
    id: scale.id,
    max: scale.max,
    grades: scale.grades.map(g => ({ ...g })),
  };
}

export function presetScale(id) {
  return cloneScale(PRESETS[id] || PRESETS[DEFAULT_SCALE_ID]);
}

/** خريطة { 'A+': 4, ... } */
export function pointsMap(scale) {
  const map = {};
  for (const g of scale.grades) map[g.key] = g.points;
  return map;
}

/** ترتيب الدرجات من الأعلى للأقل بحسب النقاط */
export function sortedGrades(scale) {
  return [...scale.grades].sort((a, b) => b.points - a.points);
}

/**
 * يبني سلماً مخصصاً من سلم قديم بصيغة { 'A+': 4, ... }
 * (الصيغة اللي كان بيحفظها الموقع القديم في Firestore).
 */
export function scaleFromLegacyPoints(points) {
  const base = PRESETS[DEFAULT_SCALE_ID];
  const grades = Object.entries(points)
    .filter(([, v]) => typeof v === 'number' && !Number.isNaN(v))
    .map(([key, pts]) => {
      const known = base.grades.find(g => g.key === key);
      return { key, points: pts, minPercent: known ? known.minPercent : null };
    })
    .sort((a, b) => b.points - a.points);
  if (!grades.length) return presetScale(DEFAULT_SCALE_ID);
  // نكمّل الحدود المئوية الناقصة بتوزيع خطي بين 60 و100
  const max = Math.max(...grades.map(g => g.points));
  grades.forEach((g, i) => {
    if (g.minPercent == null) {
      g.minPercent = i === grades.length - 1 ? 0 : Math.round(60 + (40 * g.points) / max);
    }
  });
  return { id: 'custom', max, grades };
}

/** يتأكد إن السلم صالح: مفيش مفاتيح مكررة أو فاضية، والحد الأقصى مضبوط */
export function normalizeScale(scale) {
  const seen = new Set();
  const grades = [];
  for (const g of scale.grades || []) {
    const key = String(g.key || '').trim();
    const points = Number(g.points);
    const minPercent = g.minPercent == null || g.minPercent === '' ? null : Number(g.minPercent);
    if (!key || seen.has(key) || Number.isNaN(points) || points < 0) continue;
    seen.add(key);
    grades.push({ key, points, minPercent: Number.isNaN(minPercent) ? null : minPercent });
  }
  grades.sort((a, b) => b.points - a.points);
  const max = grades.length ? Math.max(...grades.map(g => g.points)) : 4;
  return { id: scale.id || 'custom', max: max || 4, grades };
}
