// منطق الحساب الصافي — مفيش DOM هنا، عشان يتاختبر لوحده.
import { pointsMap, sortedGrades } from './scales.js';

/** الأوضاع اللي بتدخل في المعدل */
export const GRADED_MODES = ['letter', 'numeric', 'raw'];
/** pf = ناجح/راسب بدون تقدير (الساعات تُحسب للتخرج لو ناجح)، w = منسحب (لا يُحسب) */
export const ALL_MODES = ['letter', 'numeric', 'raw', 'pf', 'w'];

export function isGraded(course) { return GRADED_MODES.includes(course.mode); }

/** النسبة المئوية → رمز الدرجة حسب حدود السلم */
export function letterForPercent(percent, scale) {
  if (percent == null || Number.isNaN(percent)) return null;
  const grades = sortedGrades(scale).filter(g => g.minPercent != null);
  for (const g of grades) {
    if (percent + 1e-9 >= g.minPercent) return g.key;   // 1e-9: خطأ التقريب ما يضيّعش درجة على الحد
  }
  return grades.length ? grades[grades.length - 1].key : null;
}

/** أقرب رمز لعدد نقاط معيّن */
export function letterForPoints(points, scale) {
  if (points == null) return null;
  let best = null;
  for (const g of scale.grades) if (best == null || Math.abs(g.points - points) < Math.abs(best.points - points)) best = g;
  return best ? best.key : null;
}

/**
 * نقاط مادة واحدة حسب وضع الإدخال. بترجع null لو المدخلات ناقصة/غلط أو الوضع غير مُقدَّر.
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
      const percent = (s * 100) / t;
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
  if (course.rawScore === '' || course.rawTotal === '' || course.rawScore == null || Number.isNaN(s) || Number.isNaN(t) || t <= 0) return null;
  return (s * 100) / t;
}

export function validCredits(credits) {
  const c = Number(credits);
  return Number.isFinite(c) && c > 0 ? c : null;
}

/** مادة مسجّلة لسه من غير درجة (مش غلط، بس مستنية) */
export function isPending(course) {
  if (!isGraded(course)) return false;
  return course.mode === 'raw' ? course.rawScore === '' || course.rawScore == null : course.grade === '' || course.grade == null;
}

/** هل الرمز ده رسوب؟ (في السلم الخليجي F = 1.0 نقطة، فالنقاط وحدها مش كفاية) */
function isFailGrade(g) { return g.points <= 0 || /^(F|FF|راسب)$/i.test(g.key); }

/** أقل نقاط للنجاح في السلم */
export function passPoints(scale) {
  if (scale.passPoints != null) return scale.passPoints;
  const pass = scale.grades.filter(g => !isFailGrade(g)).map(g => g.points);
  return pass.length ? Math.min(...pass) : 0;
}

/** هل المادة ناجحة (تُحسب ساعاتها للتخرج)؟ الدرجة الخام بتتقاس بحد النسبة مش بالنقاط */
export function coursePassed(course, scale, method) {
  if (course.mode === 'w') return false;
  if (course.mode === 'pf') return course.grade !== 'F';
  const p = coursePoints(course, scale, method);
  if (p == null) return false;
  const key = course.mode === 'letter' ? course.grade : course.mode === 'raw' ? letterForPercent(coursePercent(course), scale) : null;
  const g = key != null ? scale.grades.find(x => x.key === key) : null;
  return g ? !isFailGrade(g) : p + 1e-9 >= passPoints(scale);
}

/** الإعادة تحل محل القديمة بس لما يبقى ليها نتيجة فعلاً (مش منسحب ولا لسه بدون درجة) */
function retakeCounts(c, scale, method) {
  if (c.mode === 'w') return false;
  if (c.mode === 'pf') return c.grade !== 'F';
  if (validCredits(c.credits) == null || isPending(c)) return false;
  return scale ? coursePoints(c, scale, method) != null : true;
}

/** خريطة الإعادة: المادة الجديدة ← القديمة، من غير الحلقات (أ تعيد ب وب تعيد أ) */
function retakeLinks(semesters) {
  const all = new Map();
  for (const s of semesters) for (const c of s.courses) all.set(c.id, c);
  const links = new Map();
  for (const [id, c] of all) if (c.retakeOf && c.retakeOf !== id && all.has(c.retakeOf)) links.set(id, c.retakeOf);
  for (const id of [...links.keys()]) {
    const seen = new Set([id]);
    let cur = links.get(id);
    while (cur != null) { if (seen.has(cur)) { links.delete(id); break; } seen.add(cur); cur = links.get(cur); }
  }
  return { all, links };
}

/**
 * معرّفات المواد المستبعدة من التراكمي بسبب الإعادة.
 * policy 'replace': المادة القديمة تخرج من التراكمي (تبقى في معدل فصلها).
 * policy 'average': الاثنان يُحسبان. policy 'none': نفس average.
 */
export function replacedCourseIds(semesters, policy, scale = null, method = 'thresholds') {
  const out = new Set();
  if (policy !== 'replace') return out;
  const { all, links } = retakeLinks(semesters);
  for (const [id, old] of links) if (retakeCounts(all.get(id), scale, method)) out.add(old);
  return out;
}

/** ساعات اتحسبت مرتين لأن المادة وإعادتها ناجحين (ساعات التخرج بتتحسب مرة واحدة) */
function duplicateEarned(semesters, scale, method) {
  const { all, links } = retakeLinks(semesters);
  const root = (id) => { while (links.has(id)) id = links.get(id); return id; };
  const groups = new Map();
  for (const [id, c] of all) {
    if (!links.has(id) && ![...links.values()].includes(id)) continue;
    const cr = validCredits(c.credits);
    if (cr == null || !coursePassed(c, scale, method)) continue;
    const k = root(id);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(cr);
  }
  let dup = 0;
  for (const list of groups.values()) dup += list.reduce((a, b) => a + b, 0) - Math.max(...list);
  return dup;
}

/** السجل السابق (معدل وساعات قبل استخدام الموقع)؛ null لو ناقص أو غير منطقي */
export function validPrior(prior, scale) {
  if (!prior) return null;
  const credits = validCredits(prior.credits);
  if (credits == null || prior.gpa === '' || prior.gpa == null) return null;
  const gpa = Number(prior.gpa);
  if (!Number.isFinite(gpa) || gpa < 0 || gpa > scale.max + 1e-9) return null;
  return { gpa, credits };
}

/** إحصائيات فصل: المعدل، الساعات، عدد المواد الصالحة/الغلط، الساعات المكتسبة */
export function semesterStats(semester, scale, method, excluded = new Set()) {
  let quality = 0;
  let credits = 0;         // ساعات داخلة في المعدل
  let earned = 0;          // ساعات مكتسبة للتخرج (بما فيها ناجح بدون تقدير)
  let attempted = 0;       // كل الساعات المسجلة (عدا المنسحب)
  let valid = 0;
  let invalid = 0;         // ناقصة أو غلط (بما فيها اللي لسه بدون درجة)
  let pending = 0, pendingCredits = 0;
  let rawScore = 0;
  let rawTotal = 0;
  let allRaw = semester.courses.length > 0;
  let cumQuality = 0, cumCredits = 0; // للتراكمي بعد استبعاد المعادة
  for (const c of semester.courses) {
    const cr = validCredits(c.credits);
    if (c.mode === 'w') { allRaw = false; continue; }
    if (c.mode === 'pf') {
      allRaw = false;
      if (cr == null) { invalid++; continue; }
      attempted += cr;
      if (c.grade !== 'F') earned += cr;
      continue;
    }
    const p = coursePoints(c, scale, method);
    if (p == null || cr == null) {
      invalid++; allRaw = false;
      if (cr != null && isPending(c)) { pending++; pendingCredits += cr; }
      continue;
    }
    quality += p * cr;
    credits += cr;
    attempted += cr;
    if (coursePassed(c, scale, method)) earned += cr;
    valid++;
    if (!excluded.has(c.id)) { cumQuality += p * cr; cumCredits += cr; }
    if (c.mode === 'raw') { rawScore += Number(c.rawScore); rawTotal += Number(c.rawTotal); }
    else allRaw = false;
  }
  return {
    gpa: credits > 0 ? quality / credits : null,
    quality,
    credits,
    earned,
    attempted,
    valid,
    invalid,
    pending,
    pendingCredits,
    count: semester.courses.length,
    cumQuality,
    cumCredits,
    raw: allRaw && rawTotal > 0 ? { score: rawScore, total: rawTotal } : null,
  };
}

/** المعدل التراكمي عبر كل الفصول (مرجّح بالساعات) مع سياسة الإعادة والسجل السابق (اختياري) */
export function cumulativeStats(semesters, scale, method, policy = 'replace', prior = null) {
  const excluded = replacedCourseIds(semesters, policy, scale, method);
  const before = validPrior(prior, scale);
  let quality = before ? before.gpa * before.credits : 0;
  let credits = before ? before.credits : 0;
  let earned = credits;
  let termAttempted = 0;
  let courses = 0, pending = 0, pendingCredits = 0;
  const perSemester = [];
  for (const s of semesters) {
    const st = semesterStats(s, scale, method, excluded);
    perSemester.push({ id: s.id, name: s.name, goal: s.goal ?? null, ...st });
    quality += st.cumQuality;
    credits += st.cumCredits;
    earned += st.earned;
    termAttempted += st.attempted;
    courses += st.valid;
    pending += st.pending;
    pendingCredits += st.pendingCredits;
  }
  earned -= duplicateEarned(semesters, scale, method);
  // التراكمي كما كان بعد كل فصل: الإعادة بتأثر من فصلها هي، مش بأثر رجعي + الفرق عن الفصل السابق
  let prev = null;
  perSemester.forEach((ps, i) => {
    const upto = semesters.slice(0, i + 1);
    const ex = replacedCourseIds(upto, policy, scale, method);
    let q = before ? before.gpa * before.credits : 0, c = before ? before.credits : 0;
    for (const s of upto) { const st = semesterStats(s, scale, method, ex); q += st.cumQuality; c += st.cumCredits; }
    ps.cumulative = c > 0 ? q / c : null;
    ps.delta = prev != null && ps.gpa != null ? ps.gpa - prev : null;
    if (ps.gpa != null) prev = ps.gpa;
  });
  return {
    gpa: credits > 0 ? quality / credits : null, quality, credits, earned,
    attempted: termAttempted + (before ? before.credits : 0), termAttempted,
    courses, pending, pendingCredits, perSemester, excludedCount: excluded.size, prior: before,
  };
}

/** التراكمي لحالة التطبيق كاملة — الباب الوحيد اللي كل الشاشات بتحسب منه */
export function cumulativeFor(state, semesters = state.semesters) {
  return cumulativeStats(semesters, state.scale, state.rawMethod, state.retakePolicy, state.prior);
}

/** المعدل المطلوب في الفصل الجاي عشان توصل للهدف */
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

/**
 * تأثير إعادة مادة على التراكمي.
 * 'replace': القديمة تتبدل بالجديدة. 'average': الاثنين يتحسبوا، فالساعات بتزيد كمان.
 */
export function retakeEffect(cumulative, oldPoints, newPoints, credits, policy = 'replace') {
  if (!cumulative.credits) return null;
  if (policy !== 'replace') return (cumulative.quality + newPoints * credits) / (cumulative.credits + credits);
  return (cumulative.quality - oldPoints * credits + newPoints * credits) / cumulative.credits;
}

/** توزيع الهدف على عدد فصول: المتوسط المطلوب في كل فصل لو قسّمت الطريق على 1، 2، … فصول */
export function spreadTarget(currentGPA, currentCredits, targetGPA, perTerm, max, terms = 6) {
  if (currentGPA == null || !(perTerm > 0)) return [];
  return Array.from({ length: terms }, (_, i) => {
    const credits = perTerm * (i + 1);
    const required = requiredGPA(currentGPA, currentCredits, targetGPA, credits);
    return { terms: i + 1, credits, required, reachable: required <= max + 1e-9, best: (currentGPA * currentCredits + max * credits) / (currentCredits + credits) };
  });
}

/** التراكمي النهائي المتوقع لو أكملت الساعات المتبقية بمعدل معين */
export function projectedFinal(cum, remainingCredits, assumedGPA) {
  if (remainingCredits <= 0) return cum.gpa;
  const total = cum.credits + remainingCredits;
  return (cum.quality + assumedGPA * remainingCredits) / total;
}

export function percentOf(gpa, max) {
  if (gpa == null || !max) return null;
  return (gpa / max) * 100;
}

/** التقدير العام (نسبي على الحد الأقصى عشان يشتغل مع 4 و5) */
export function standing(gpa, max) {
  if (gpa == null) return null;
  const r = gpa / max + 1e-9;
  if (max === 5) return r >= 0.9 ? 'excellent' : r >= 0.75 ? 'veryGood' : r >= 0.55 ? 'good' : r >= 0.4 ? 'pass' : 'fail';   // نظام الـ5: 4.50 / 3.75 / 2.75 / 2.00
  if (r >= 0.925) return 'excellent';
  if (r >= 0.75) return 'veryGood';
  if (r >= 0.625) return 'good';
  if (r >= 0.5) return 'pass';
  return 'fail';
}

export function fmt(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return roundTo(Number(n), digits).toFixed(digits);
}
/** تقريب عادي (النص لفوق) من غير غلط الكسور الثنائية: 2.675 ← 2.68 مش 2.67 */
export function roundTo(n, digits = 2) { const f = 10 ** digits; return Math.sign(n) * Math.round(Math.abs(n) * f + 1e-7) / f; }
/** للأرقام «المطلوبة»: نقرّب لفوق، لأن 3.501 لو اتعرضت 3.50 مش هتوصّل للهدف */
export function fmtUp(n, digits = 2) { if (n == null || !Number.isFinite(n)) return '—'; const f = 10 ** digits; return (Math.ceil(n * f - 1e-6) / f).toFixed(digits); }
/** أقصى حاجة ممكنة: نقرّب لتحت، عشان ما نعرضش رقم مش هيتوصل له */
export function fmtDown(n, digits = 2) { if (n == null || !Number.isFinite(n)) return '—'; const f = 10 ** digits; return (Math.floor(n * f + 1e-6) / f).toFixed(digits); }
/** الفرق بإشارته، معزول الاتجاه عشان الإشارة ما تنطّش الناحية التانية في العربي */
export function signed(n, digits = 2) { return `\u2066${n >= 0 ? '+' : ''}${fmt(n, digits)}\u2069`; }
/** المقارنة بالرقم زي ما بيظهر في كشف الدرجات (خانتين) */
export function meets(gpa, goal) { return gpa != null && goal != null && roundTo(gpa) + 1e-9 >= goal; }

// ================= رؤى وإحصائيات =================

/** المواد الأكثر ضرراً بالتراكمي: الأثر = (التراكمي - نقاط المادة) × ساعاتها */
export function worstCourses(semesters, scale, method, cum, limit = 5, policy = 'replace') {
  const out = [];
  if (cum.gpa == null) return out;
  const excluded = replacedCourseIds(semesters, 'replace', scale, method);   // اللي اتعادت خلاص مش مرشحة تاني
  for (const s of semesters) {
    for (const c of s.courses) {
      if (!isGraded(c) || excluded.has(c.id)) continue;
      const p = coursePoints(c, scale, method);
      const cr = validCredits(c.credits);
      if (p == null || cr == null) continue;
      const impact = (cum.gpa - p) * cr;
      if (impact <= 0) continue;
      // لو أعادها بأعلى درجة، التراكمي يبقى كام
      const ifRetaken = retakeEffect(cum, p, scale.max, cr, policy);
      out.push({ course: c, semester: s, points: p, credits: cr, impact, ifRetaken, gain: ifRetaken - cum.gpa });
    }
  }
  return out.sort((a, b) => b.impact - a.impact).slice(0, limit);
}

/** توزيع التقديرات (عدد المواد لكل رمز) */
export function gradeDistribution(semesters, scale, method) {
  const counts = {};
  for (const g of sortedGrades(scale)) counts[g.key] = 0;
  let pf = 0;
  for (const s of semesters) for (const c of s.courses) {
    if (c.mode === 'pf') { pf++; continue; }
    if (!isGraded(c)) continue;
    const p = coursePoints(c, scale, method);
    if (p == null) continue;
    const key = c.mode === 'letter' ? c.grade : letterForPoints(p, scale);
    if (key != null) counts[key] = (counts[key] || 0) + 1;
  }
  return { counts, pf };
}

/** المعدل حسب تصنيف المادة (تخصص / اختياري / متطلب عام) */
export function byCategory(semesters, scale, method) {
  const acc = {};
  for (const s of semesters) for (const c of s.courses) {
    if (!isGraded(c)) continue;
    const p = coursePoints(c, scale, method);
    const cr = validCredits(c.credits);
    if (p == null || cr == null) continue;
    const k = c.category || 'other';
    acc[k] = acc[k] || { quality: 0, credits: 0, count: 0 };
    acc[k].quality += p * cr; acc[k].credits += cr; acc[k].count++;
  }
  for (const k of Object.keys(acc)) acc[k].gpa = acc[k].quality / acc[k].credits;
  return acc;
}

/** اتجاه المعدل: ميل خط الانحدار عبر الفصول + توقع الفصل القادم */
export function trend(perSemester) {
  const pts = perSemester.filter(p => p.gpa != null).map((p, i) => [i, p.gpa]);
  if (pts.length < 2) return null;
  const n = pts.length;
  const mx = pts.reduce((a, [x]) => a + x, 0) / n;
  const my = pts.reduce((a, [, y]) => a + y, 0) / n;
  let num = 0, den = 0;
  for (const [x, y] of pts) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  const slope = den ? num / den : 0;
  const next = my + slope * (n - mx);
  const best = perSemester.reduce((b, p) => (p.gpa != null && (b == null || p.gpa > b.gpa) ? p : b), null);
  const worst = perSemester.reduce((b, p) => (p.gpa != null && (b == null || p.gpa < b.gpa) ? p : b), null);
  const variance = pts.reduce((a, [, y]) => a + (y - my) ** 2, 0) / n;
  return { slope, next, best, worst, mean: my, stdDev: Math.sqrt(variance), direction: slope > 0.02 ? 'up' : slope < -0.02 ? 'down' : 'flat' };
}

/** الإنجازات: قائمة مفاتيح محققة */
export function achievements(semesters, cum, scale) {
  const out = [];
  const total = semesters.reduce((a, s) => a + s.courses.length, 0);
  const ratio = cum.gpa != null ? cum.gpa / scale.max : 0;
  if (total >= 1) out.push('firstCourse');
  if (semesters.length >= 2) out.push('twoSemesters');
  if (semesters.length >= 4) out.push('fourSemesters');
  if (semesters.length >= 8) out.push('eightSemesters');
  if (cum.credits >= 30) out.push('credits30');
  if (cum.credits >= 60) out.push('credits60');
  if (cum.credits >= 100) out.push('credits100');
  if (ratio >= 0.75 && cum.credits >= 12) out.push('honors');
  if (ratio >= 0.925 && cum.credits >= 12) out.push('excellent');
  if (cum.perSemester.some(p => p.gpa != null && p.gpa >= scale.max - 1e-9 && p.credits >= 9)) out.push('perfectSemester');
  let streak = 0, maxStreak = 0;
  for (const p of cum.perSemester) { if (p.delta != null && p.delta > 0) { streak++; maxStreak = Math.max(maxStreak, streak); } else if (p.delta != null) streak = 0; }
  if (maxStreak >= 2) out.push('improving');
  if (cum.perSemester.some(p => p.delta != null && p.delta >= 0.3)) out.push('comeback');
  if (cum.perSemester.some(p => p.goal != null && p.gpa != null && meets(p.gpa, p.goal))) out.push('goalHit');
  return out;
}

// ================= أدوات =================

/**
 * حاسبة درجة المادة: مكونات {name, weight, score(نسبة 0-100 أو '')}
 * بترجع: النسبة الحالية المؤكدة، الوزن المتبقي، والدرجة المطلوبة (%) في المتبقي لكل رمز.
 */
export function courseGradeCalc(components, scale) {
  let doneWeight = 0, gained = 0, remaining = 0;
  for (const c of components) {
    const w = Number(c.weight);
    if (Number.isNaN(w) || w <= 0) continue;
    if (c.score === '' || c.score == null || Number.isNaN(Number(c.score))) { remaining += w; continue; }
    doneWeight += w;
    gained += (Number(c.score) / 100) * w;
  }
  const totalWeight = doneWeight + remaining;
  const currentPercent = doneWeight > 0 ? (gained / doneWeight) * 100 : null;
  const lockedPercent = totalWeight > 0 ? (gained / totalWeight) * 100 : null; // لو المتبقي صفر درجات
  const maxPossible = totalWeight > 0 ? ((gained + remaining) / totalWeight) * 100 : null;
  const targets = sortedGrades(scale).filter(g => g.minPercent != null).map(g => {
    let needed = null;
    if (remaining > 0 && totalWeight > 0) {
      needed = ((g.minPercent / 100) * totalWeight - gained) / remaining * 100;
    }
    return { key: g.key, minPercent: g.minPercent, needed, reachable: needed == null ? lockedPercent >= g.minPercent : needed <= 100 + 1e-9 };
  });
  return { doneWeight, remaining, totalWeight, currentPercent, lockedPercent, maxPossible, targets, letterNow: currentPercent == null ? null : letterForPercent(currentPercent, scale) };
}

/** تحويل معدل من سلم لآخر عبر النسبة المئوية (خطّي) */
export function convertGPA(value, fromMax, toMax) {
  if (value == null || Number.isNaN(value) || !fromMax || !toMax) return null;
  return (value / fromMax) * toMax;
}

/** تحليل نص ملصوق: كل سطر "اسم, درجة, ساعات" أو بتاب */
export function parseBulk(text, scale) {
  const letters = new Map(scale.grades.map(g => [g.key.toUpperCase(), g.key]));
  const rows = [];
  for (const raw of westernDigits(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\t|,|،|;|؛|\|/).map(s => s.trim()).filter(s => s !== '');
    if (parts.length < 2) continue;
    const name = parts[0];
    const grade = parts[1].replace(/\s*%$/, '');
    let credits = parts[2] != null ? Number(parts[2]) : 3;
    if (!Number.isFinite(credits) || credits <= 0) credits = 3;
    const m = grade.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (m) rows.push({ name, mode: 'raw', rawScore: Number(m[1]), rawTotal: Number(m[2]), credits });
    else if (letters.has(grade.toUpperCase())) rows.push({ name, mode: 'letter', grade: letters.get(grade.toUpperCase()), credits });
    else if (/^p(ass)?$|^ناجح$/i.test(grade)) rows.push({ name, mode: 'pf', grade: 'P', credits });
    else if (/^w$|^منسحب$/i.test(grade)) rows.push({ name, mode: 'w', grade: '', credits });
    else if (Number.isFinite(Number(grade)) && Number(grade) >= 0) {
      const n = Number(grade);
      if (n <= scale.max && !/%$/.test(parts[1])) rows.push({ name, mode: 'numeric', grade: String(n), credits });
      else if (n <= 100) rows.push({ name, mode: 'raw', rawScore: n, rawTotal: 100, credits });
    }
  }
  return rows;
}
/** ٣٫٥ ← 3.5 */
export function westernDigits(s) { return String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.'); }

// ================= النجاح، الاحتمالات، خطة التخرج =================

/** دالة التوزيع التراكمي للتوزيع الطبيعي المعياري */
export function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/** احتمال تحقيق معدل مطلوب في الفصل القادم بناءً على متوسطك التاريخي وتذبذبك */
export function probabilityReach(mean, sd, required, max) {
  if (mean == null || required == null) return null;
  if (required > max) return 0;
  const s = Math.max(sd || 0, 0.12); // حد أدنى للتذبذب حتى لا يكون التوقع مطلقاً
  return 1 - normalCdf((required - mean) / s);
}

/**
 * حالة كل مادة في خطة التخرج بمقارنة الكود/الاسم مع المواد المسجلة.
 * status: passed | inProgress | available | locked  (+ retake=true لو سبق الرسوب فيها)
 */
export function curriculumStatus(curriculum, semesters, scale, method, activeSemesterId) {
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const byKey = new Map();
  for (const sem of semesters) {
    for (const c of sem.courses) {
      const keys = [norm(c.code), norm(c.name)].filter(Boolean);
      const passed = coursePassed(c, scale, method);
      const graded = isGraded(c) ? coursePoints(c, scale, method) != null : c.mode === 'pf';
      const inProgress = sem.id === activeSemesterId && !graded && c.mode !== 'w';
      for (const k of keys) {
        const prev = byKey.get(k);
        const cur = { passed, inProgress, attempted: c.mode !== 'w', course: c, semester: sem };
        if (!prev || (passed && !prev.passed) || (inProgress && !prev.passed)) byKey.set(k, cur);
      }
    }
  }
  const codeToItem = new Map(curriculum.map(it => [norm(it.code), it]));
  const result = new Map();
  const statusOf = (it) => {
    const hit = byKey.get(norm(it.code)) || byKey.get(norm(it.name));
    if (hit && hit.passed) return 'passed';
    if (hit && hit.inProgress) return 'inProgress';
    return hit && hit.attempted ? 'failed' : null;
  };
  for (const it of curriculum) result.set(it.id, { item: it, status: statusOf(it) });
  for (const [, r] of result) {
    if (r.status && r.status !== 'failed') continue;
    const ok = r.item.prereqs.every(code => {
      const pit = codeToItem.get(norm(code));
      if (!pit) return true; // متطلب غير معرّف في الخطة → نتجاوزه
      return result.get(pit.id).status === 'passed';
    });
    if (r.status === 'failed') r.retake = true;
    r.status = ok ? 'available' : 'locked';
  }
  return result;
}

/**
 * توزيع المواد المتبقية على فصول قادمة (greedy): يحترم المتطلبات السابقة،
 * الحد الأقصى للساعات، والفصول التي تُطرح فيها المادة.
 */
export function planRemaining(curriculum, statusMap, { maxCredits = 18, startTerm = 'fall', startYear = new Date().getFullYear(), includeSummer = false, maxTerms = 16 } = {}) {
  const norm = (s) => String(s || '').trim().toLowerCase();
  const passed = new Set([...statusMap.values()].filter(r => r.status === 'passed').map(r => norm(r.item.code)));
  const inProg = new Set([...statusMap.values()].filter(r => r.status === 'inProgress').map(r => norm(r.item.code)));
  let remaining = [...statusMap.values()].filter(r => r.status !== 'passed' && r.status !== 'inProgress').map(r => r.item);
  const order = includeSummer ? ['fall', 'spring', 'summer'] : ['fall', 'spring'];
  let ti = Math.max(0, order.indexOf(startTerm));
  let year = startYear;
  const plan = [];
  const done = new Set([...passed, ...inProg]);
  const defined = (code) => curriculum.some(x => norm(x.code) === norm(code));
  let guard = 0;
  while (remaining.length && guard++ < maxTerms) {
    const term = order[ti];
    const cap = term === 'summer' ? Math.min(maxCredits, 9) : maxCredits;
    const candidates = remaining
      .filter(it => (!it.terms.length || it.terms.includes(term)) && it.prereqs.every(p => done.has(norm(p)) || !defined(p)))
      .sort((a, b) => (a.level - b.level) || (prereqCount(b, curriculum) - prereqCount(a, curriculum)));
    const picked = [];
    let credits = 0;
    for (const it of candidates) {
      if (credits + it.credits > cap) continue;
      picked.push(it); credits += it.credits;
    }
    plan.push({ term, year, courses: picked, credits });
    for (const it of picked) done.add(norm(it.code));
    remaining = remaining.filter(it => !picked.includes(it));
    ti = (ti + 1) % order.length;
    if (ti === 0) year++;
  }
  return { plan, unplaced: remaining };
}
/** كم مادة تعتمد على هذه المادة (لتقديمها في الترتيب) */
function prereqCount(item, curriculum) {
  const c = String(item.code).trim().toLowerCase();
  return curriculum.filter(x => x.prereqs.some(p => String(p).trim().toLowerCase() === c)).length;
}

/** تحليل خطة مُلصقة: كل سطر "الكود, الاسم, الساعات, المتطلبات(مفصولة بـ +), التصنيف, الفصول, المستوى" */
export function parseCurriculum(text) {
  const out = [];
  const catMap = { major: 'major', elective: 'elective', general: 'general', 'تخصص': 'major', 'اختياري': 'elective', 'عام': 'general', 'متطلب عام': 'general' };
  const termMap = { fall: 'fall', spring: 'spring', summer: 'summer', 'خريف': 'fall', 'أول': 'fall', 'اول': 'fall', 'ربيع': 'spring', 'ثاني': 'spring', 'تاني': 'spring', 'صيف': 'summer', 'صيفي': 'summer' };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\t|,|;|\|/).map(s => s.trim());
    if (parts.length < 2) continue;
    const [code, name, credits, prereqs, category, terms, level] = parts;
    out.push({
      code, name, credits: Number(credits) || 3,
      prereqs: prereqs ? prereqs.split(/\+|\/|&/).map(s => s.trim()).filter(Boolean) : [],
      category: catMap[(category || '').trim().toLowerCase()] || catMap[(category || '').trim()] || '',
      terms: terms ? terms.split(/\+|\//).map(s => s.trim().toLowerCase()).map(s => termMap[s]).filter(Boolean) : [],
      level: Number(level) || 0,
    });
  }
  return out;
}

// ================= الجدول والمهام =================
export function slotMinutes(t) { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }

/** تعارضات الجدول: أزواج المحاضرات المتداخلة في نفس اليوم */
export function scheduleConflicts(schedule) {
  const out = [];
  for (let i = 0; i < schedule.length; i++) for (let j = i + 1; j < schedule.length; j++) {
    const a = schedule[i], b = schedule[j];
    if (a.day !== b.day) continue;
    if (slotMinutes(a.start) < slotMinutes(b.end) && slotMinutes(b.start) < slotMinutes(a.end)) out.push([a, b]);
  }
  return out;
}

/** المهام مصنّفة: متأخرة، اليوم، هذا الأسبوع، لاحقاً، بدون تاريخ، منجزة */
export function groupTasks(tasks, today = new Date()) {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const day = (d) => { const x = new Date(d + 'T00:00:00'); return Math.round((x - t0) / 86400000); };
  const g = { overdue: [], today: [], week: [], later: [], noDate: [], done: [] };
  for (const t of tasks) {
    if (t.done) { g.done.push(t); continue; }
    if (!t.due) { g.noDate.push(t); continue; }
    const n = day(t.due);
    if (n < 0) g.overdue.push(t); else if (n === 0) g.today.push(t); else if (n <= 7) g.week.push(t); else g.later.push(t);
  }
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
  for (const k of Object.keys(g)) g[k].sort(byDue);
  return g;
}

// ---------- عدّاد الامتحانات والتنبيهات (دوال نقية) ----------
/** YYYY-MM-DD بالتوقيت المحلي (مش UTC) */
export function localISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const dayDiff = (due, now) => Math.round((new Date(due + 'T00:00:00') - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);

/** أقرب الامتحانات اللي لسه ماخلصتش (والكويزات لو quizzes=true) مع عدد الأيام الباقية */
export function upcomingExams(tasks, today = new Date(), { limit = 3, quizzes = false } = {}) {
  return (tasks || [])
    .filter(x => x && !x.done && x.due && (x.type === 'exam' || (quizzes && x.type === 'quiz')))
    .map(x => ({ ...x, days: dayDiff(x.due, today) }))
    .filter(x => x.days >= 0)
    .sort((a, b) => a.days - b.days || String(a.title).localeCompare(String(b.title)))
    .slice(0, limit);
}

/** المهام اللي تستحق تنبيه الآن: مستحقة خلال leadDays يوم (0 = اليوم بس)، ولو اتحدد وقت يبقى بعده بس */
export function tasksToRemind(tasks, now = new Date(), leadDays = 1, time = '') {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || '');
  if (m && now.getHours() * 60 + now.getMinutes() < Number(m[1]) * 60 + Number(m[2])) return [];
  const lead = Math.max(0, Number(leadDays) || 0);
  return (tasks || [])
    .filter(x => x && !x.done && x.due)
    .map(x => ({ ...x, days: dayDiff(x.due, now) }))
    .filter(x => x.days >= 0 && x.days <= lead)
    .sort((a, b) => a.days - b.days);
}
