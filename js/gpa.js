// منطق الحساب الصافي — مفيش DOM هنا، عشان يتاختبر لوحده.
import { pointsMap, sortedGrades } from './scales.js';

/** النسبة المئوية → رمز الدرجة حسب حدود السلم */
export function letterForPercent(percent, scale) {
  if (percent == null || Number.isNaN(percent)) return null;
  const grades = sortedGrades(scale).filter(g => g.minPercent != null);
  for (const g of grades) {
    if (percent >= g.minPercent) return g.key;
  }
  return grades.length ? grades[grades.length - 1].key : null;
}

/**
 * نقاط مادة واحدة حسب وضع الإدخال.
 * بترجع null لو المدخلات ناقصة/غلط.
 * method: 'thresholds' (النسبة → رمز → نقاط) أو 'linear' (النسبة × الحد الأقصى).
 */
export function coursePoints(course, scale, method = 'thresholds') {
  const map = pointsMap(scale);
  switch (course.mode) {
    case 'letter': {
      const p = map[course.grade];
      return typeof p === 'number' ? p : null;
    }
    case 'numeric': {
      const p = Number(course.grade);
      if (course.grade === '' || course.grade == null || Number.isNaN(p) || p < 0 || p > scale.max) return null;
      return p;
    }
    case 'raw': {
      const s = Number(course.rawScore);
      const t = Number(course.rawTotal);
      if (course.rawScore === '' || course.rawTotal === '' || Number.isNaN(s) || Number.isNaN(t) || t <= 0 || s < 0 || s > t) return null;
      const percent = (s / t) * 100;
      if (method === 'linear') return (percent / 100) * scale.max;
      const letter = letterForPercent(percent, scale);
      return letter != null && typeof map[letter] === 'number' ? map[letter] : (percent / 100) * scale.max;
    }
    default:
      return null;
  }
}

export function coursePercent(course) {
  if (course.mode !== 'raw') return null;
  const s = Number(course.rawScore);
  const t = Number(course.rawTotal);
  if (Number.isNaN(s) || Number.isNaN(t) || t <= 0) return null;
  return (s / t) * 100;
}

export function validCredits(credits) {
  const c = Number(credits);
  return !Number.isNaN(c) && c > 0 ? c : null;
}

/** إحصائيات فصل: المعدل، الساعات، عدد المواد الصالحة/الغلط */
export function semesterStats(semester, scale, method) {
  let quality = 0;
  let credits = 0;
  let valid = 0;
  let invalid = 0;
  let rawScore = 0;
  let rawTotal = 0;
  let allRaw = semester.courses.length > 0;
  for (const c of semester.courses) {
    const p = coursePoints(c, scale, method);
    const cr = validCredits(c.credits);
    if (p == null || cr == null) { invalid++; continue; }
    quality += p * cr;
    credits += cr;
    valid++;
    if (c.mode === 'raw') { rawScore += Number(c.rawScore); rawTotal += Number(c.rawTotal); }
    else allRaw = false;
  }
  return {
    gpa: credits > 0 ? quality / credits : null,
    quality,
    credits,
    valid,
    invalid,
    count: semester.courses.length,
    raw: allRaw && rawTotal > 0 ? { score: rawScore, total: rawTotal } : null,
  };
}

/** المعدل التراكمي عبر كل الفصول (مرجّح بالساعات) */
export function cumulativeStats(semesters, scale, method) {
  let quality = 0;
  let credits = 0;
  let courses = 0;
  const perSemester = [];
  for (const s of semesters) {
    const st = semesterStats(s, scale, method);
    perSemester.push({ id: s.id, name: s.name, ...st });
    quality += st.quality;
    credits += st.credits;
    courses += st.valid;
  }
  // المعدل التراكمي بعد كل فصل (للرسم البياني)
  let runQ = 0, runC = 0;
  for (const ps of perSemester) {
    runQ += ps.quality; runC += ps.credits;
    ps.cumulative = runC > 0 ? runQ / runC : null;
  }
  return { gpa: credits > 0 ? quality / credits : null, quality, credits, courses, perSemester };
}

/**
 * المعدل المطلوب في الفصل الجاي عشان توصل للهدف.
 * بيرجع رقم (ممكن يكون أكبر من الحد الأقصى = مستحيل، أو أقل من صفر = محقق أصلاً).
 */
export function requiredGPA(currentGPA, currentCredits, targetGPA, plannedCredits) {
  if (!plannedCredits || plannedCredits <= 0) return null;
  const cur = currentGPA == null ? 0 : currentGPA;
  return (targetGPA * (currentCredits + plannedCredits) - cur * currentCredits) / plannedCredits;
}

/** كم ساعة بمعدل معين تحتاجها عشان توصل للهدف (لو ممكن) */
export function creditsNeeded(currentGPA, currentCredits, targetGPA, assumedGPA) {
  if (currentGPA == null) return targetGPA <= assumedGPA ? 0 : null;
  if (assumedGPA <= targetGPA) return null;
  if (currentGPA >= targetGPA) return 0;
  return (currentCredits * (targetGPA - currentGPA)) / (assumedGPA - targetGPA);
}

/** تأثير إعادة مادة: المعدل الجديد لو الدرجة القديمة اتبدلت بالجديدة */
export function retakeEffect(cumulative, oldPoints, newPoints, credits) {
  if (!cumulative.credits) return null;
  const q = cumulative.quality - oldPoints * credits + newPoints * credits;
  return q / cumulative.credits;
}

export function percentOf(gpa, max) {
  if (gpa == null || !max) return null;
  return (gpa / max) * 100;
}

/** التقدير العام (نسبي على الحد الأقصى عشان يشتغل مع 4 و5) */
export function standing(gpa, max) {
  if (gpa == null) return null;
  const r = gpa / max;
  if (r >= 0.925) return 'excellent';
  if (r >= 0.75) return 'veryGood';
  if (r >= 0.625) return 'good';
  if (r >= 0.5) return 'pass';
  return 'fail';
}

export function fmt(n, digits = 2) {
  if (n == null || Number.isNaN(n)) return '—';
  return Number(n).toFixed(digits);
}
