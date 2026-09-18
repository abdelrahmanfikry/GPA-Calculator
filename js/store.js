// طبقة البيانات: الحالة الواحدة للتطبيق + الحفظ المحلي + التراجع/الإعادة + الترحيل من الصيغة القديمة.
import { presetScale, DEFAULT_SCALE_ID, normalizeScale, scaleFromLegacyPoints } from './scales.js';

const KEY = 'gpa.v2';
const listeners = new Set();
const MODES = ['letter', 'numeric', 'raw', 'pf', 'w'];
const CATEGORIES = ['', 'major', 'elective', 'general'];

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function emptyCourse(mode = 'letter', scale) {
  const first = scale && scale.grades.length ? scale.grades[0].key : 'A';
  return { id: uid(), name: '', mode, grade: mode === 'letter' ? first : mode === 'pf' ? 'P' : '', credits: 3, rawScore: '', rawTotal: 100, category: '', note: '', retakeOf: null };
}

export function emptySemester(name) {
  const now = Date.now();
  return { id: uid(), name, courses: [], goal: null, createdAt: now, updatedAt: now };
}

export function defaultState() {
  return {
    version: 2,
    lang: 'ar',
    theme: 'auto',
    studentName: '',
    university: '',
    major: '',
    scale: presetScale(DEFAULT_SCALE_ID),
    rawMethod: 'thresholds',
    defaultMode: 'letter',
    retakePolicy: 'replace',
    degreeCredits: 0,          // 0 = غير مفعّل
    maxCredits: 18,            // تنبيه عند تجاوزها
    honorsThreshold: 3.5,
    probationThreshold: 2.0,
    semesters: [],
    activeSemesterId: null,
    onboarded: false,
    updatedAt: 0,
  };
}

export let state = defaultState();

// ---------- التراجع / الإعادة ----------
const history = [];
const future = [];
const MAX_HISTORY = 60;
let lastSnapshot = null;
let lastReason = '';
let lastReasonAt = 0;
const VOLATILE = new Set(['semester:active', 'setting:lang', 'setting:theme', 'setting:onboarded', 'undo', 'redo', 'cloud:pull']);

function snapshot() { return JSON.stringify(state); }

export function canUndo() { return history.length > 0; }
export function canRedo() { return future.length > 0; }

export function undo() {
  if (!history.length) return false;
  future.push(snapshot());
  const s = JSON.parse(history.pop());
  s.lang = state.lang; s.theme = state.theme;
  state = sanitize(s); ensureActive();
  lastSnapshot = snapshot();
  persist(); notify('undo');
  return true;
}

export function redo() {
  if (!future.length) return false;
  history.push(snapshot());
  const s = JSON.parse(future.pop());
  s.lang = state.lang; s.theme = state.theme;
  state = sanitize(s); ensureActive();
  lastSnapshot = snapshot();
  persist(); notify('redo');
  return true;
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let saveTimer = null;
function notify(reason) {
  for (const fn of listeners) { try { fn(state, reason); } catch (e) { console.error(e); } }
}

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ممكن يكون ممنوع */ }
}

/** أي تعديل بيعدّي من هنا: بيحدّث الطابع الزمني، يحفظ محلياً، يسجّل للتراجع، ويبلّغ المستمعين */
export function commit(reason = 'change', { touch = true } = {}) {
  if (touch) state.updatedAt = Date.now();
  if (!VOLATILE.has(reason) && lastSnapshot != null) {
    // الكتابة المتتابعة في نفس الحقل تُدمج في خطوة واحدة
    const now = Date.now();
    const coalesce = reason === 'course:update' && lastReason === 'course:update' && now - lastReasonAt < 1200;
    if (!coalesce) {
      history.push(lastSnapshot);
      if (history.length > MAX_HISTORY) history.shift();
      future.length = 0;
    }
    lastReason = reason; lastReasonAt = now;
  }
  lastSnapshot = snapshot();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 150);
  notify(reason);
}

export function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (raw) {
    try { state = sanitize(JSON.parse(raw)); } catch { state = defaultState(); }
  }
  ensureActive();
  lastSnapshot = snapshot();
  return state;
}

export function replaceState(next, reason = 'replace') {
  if (!VOLATILE.has(reason) && lastSnapshot != null) { history.push(lastSnapshot); future.length = 0; }
  state = sanitize(next);
  ensureActive();
  lastSnapshot = snapshot();
  persist();
  notify(reason);
}

/** يضمن إن الحالة بالشكل الصحيح حتى لو جت من ملف/سحابة قديمة */
export function sanitize(input) {
  const base = defaultState();
  const s = { ...base, ...(input || {}) };
  s.version = 2;
  s.lang = s.lang === 'en' ? 'en' : 'ar';
  s.theme = ['light', 'dark', 'auto'].includes(s.theme) ? s.theme : 'auto';
  s.studentName = String(s.studentName || '').slice(0, 80);
  s.university = String(s.university || '').slice(0, 80);
  s.major = String(s.major || '').slice(0, 80);
  s.rawMethod = s.rawMethod === 'linear' ? 'linear' : 'thresholds';
  s.defaultMode = ['letter', 'numeric', 'raw'].includes(s.defaultMode) ? s.defaultMode : 'letter';
  s.retakePolicy = ['replace', 'average'].includes(s.retakePolicy) ? s.retakePolicy : 'replace';
  s.degreeCredits = Math.max(0, Number(s.degreeCredits) || 0);
  s.maxCredits = Math.max(0, Number(s.maxCredits) || 0);
  s.honorsThreshold = Number(s.honorsThreshold) || 0;
  s.probationThreshold = Number(s.probationThreshold) || 0;
  s.scale = s.scale && Array.isArray(s.scale.grades) && s.scale.grades.length ? normalizeScale(s.scale) : presetScale(DEFAULT_SCALE_ID);
  s.semesters = Array.isArray(s.semesters) ? s.semesters.map(sanitizeSemester).filter(Boolean) : [];
  s.onboarded = !!s.onboarded;
  s.updatedAt = Number(s.updatedAt) || 0;
  // روابط الإعادة لازم تشير لمواد موجودة
  const ids = new Set(s.semesters.flatMap(x => x.courses.map(c => c.id)));
  for (const sem of s.semesters) for (const c of sem.courses) if (c.retakeOf && !ids.has(c.retakeOf)) c.retakeOf = null;
  return s;
}

function sanitizeSemester(sem, i) {
  if (!sem || typeof sem !== 'object') return null;
  const now = Date.now();
  return {
    id: String(sem.id || uid()),
    name: String(sem.name || `Semester ${i + 1}`).slice(0, 80),
    courses: Array.isArray(sem.courses) ? sem.courses.map(sanitizeCourse).filter(Boolean) : [],
    goal: sem.goal == null || sem.goal === '' || Number.isNaN(Number(sem.goal)) ? null : Number(sem.goal),
    createdAt: Number(sem.createdAt) || now,
    updatedAt: Number(sem.updatedAt) || now,
  };
}

function sanitizeCourse(c) {
  if (!c || typeof c !== 'object') return null;
  const mode = MODES.includes(c.mode) ? c.mode : 'letter';
  return {
    id: String(c.id || uid()),
    name: String(c.name || '').slice(0, 120),
    mode,
    grade: c.grade == null ? '' : String(c.grade).slice(0, 12),
    credits: c.credits === '' || c.credits == null ? '' : Number(c.credits),
    rawScore: c.rawScore == null ? '' : c.rawScore === '' ? '' : Number(c.rawScore),
    rawTotal: c.rawTotal == null ? '' : c.rawTotal === '' ? '' : Number(c.rawTotal),
    category: CATEGORIES.includes(c.category) ? c.category : '',
    note: String(c.note || '').slice(0, 300),
    retakeOf: c.retakeOf ? String(c.retakeOf) : null,
  };
}

export function ensureActive() {
  if (!state.semesters.find(s => s.id === state.activeSemesterId)) {
    state.activeSemesterId = state.semesters.length ? state.semesters[state.semesters.length - 1].id : null;
  }
}

export function activeSemester() {
  return state.semesters.find(s => s.id === state.activeSemesterId) || null;
}

export function findCourse(courseId) {
  for (const s of state.semesters) { const c = s.courses.find(x => x.id === courseId); if (c) return { semester: s, course: c }; }
  return null;
}

/** كل أسماء المواد المستخدمة (للإكمال التلقائي) */
export function courseNames() {
  const set = new Set();
  for (const s of state.semesters) for (const c of s.courses) if (c.name.trim()) set.add(c.name.trim());
  return [...set].sort();
}

// ---------- عمليات الفصول ----------
export function addSemester(name, goal = null) {
  const sem = emptySemester(name);
  sem.goal = goal;
  state.semesters.push(sem);
  state.activeSemesterId = sem.id;
  commit('semester:add');
  return sem;
}

export function duplicateSemester(id, name) {
  const src = state.semesters.find(x => x.id === id);
  if (!src) return null;
  const sem = emptySemester(name || src.name);
  sem.courses = src.courses.map(c => ({ ...c, id: uid(), retakeOf: null }));
  state.semesters.splice(state.semesters.indexOf(src) + 1, 0, sem);
  state.activeSemesterId = sem.id;
  commit('semester:add');
  return sem;
}

export function updateSemester(id, patch) {
  const s = state.semesters.find(x => x.id === id);
  if (!s) return;
  if (patch.name != null) patch.name = String(patch.name).trim().slice(0, 80) || s.name;
  Object.assign(s, patch);
  s.updatedAt = Date.now();
  commit('semester:update');
}

export function renameSemester(id, name) { updateSemester(id, { name }); }

export function deleteSemester(id) {
  const idx = state.semesters.findIndex(x => x.id === id);
  if (idx < 0) return null;
  const [removed] = state.semesters.splice(idx, 1);
  ensureActive();
  commit('semester:delete');
  return { removed, idx };
}

export function restoreSemester(sem, idx) {
  state.semesters.splice(Math.min(idx, state.semesters.length), 0, sem);
  state.activeSemesterId = sem.id;
  commit('semester:restore');
}

export function moveSemester(id, dir) {
  const i = state.semesters.findIndex(x => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= state.semesters.length) return;
  [state.semesters[i], state.semesters[j]] = [state.semesters[j], state.semesters[i]];
  commit('semester:move');
}

export function setActive(id) {
  if (state.activeSemesterId === id) return;
  state.activeSemesterId = id;
  commit('semester:active', { touch: false });
}

// ---------- عمليات المواد ----------
export function addCourse(semId, mode, data) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return null;
  const c = { ...emptyCourse(mode || state.defaultMode, state.scale), ...(data || {}) };
  s.courses.push(c);
  s.updatedAt = Date.now();
  commit('course:add');
  return c;
}

/** إضافة عدة مواد مرة واحدة (لصق من إكسل) */
export function addCourses(semId, list) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s || !list.length) return 0;
  for (const d of list) s.courses.push({ ...emptyCourse(d.mode || 'letter', state.scale), ...d, id: uid() });
  s.updatedAt = Date.now();
  commit('course:add');
  return list.length;
}

export function updateCourse(semId, courseId, patch) {
  const s = state.semesters.find(x => x.id === semId);
  const c = s && s.courses.find(x => x.id === courseId);
  if (!c) return;
  Object.assign(c, patch);
  s.updatedAt = Date.now();
  commit('course:update');
}

export function deleteCourse(semId, courseId) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return null;
  const idx = s.courses.findIndex(x => x.id === courseId);
  if (idx < 0) return null;
  const [removed] = s.courses.splice(idx, 1);
  s.updatedAt = Date.now();
  commit('course:delete');
  return { removed, idx };
}

export function restoreCourse(semId, course, idx) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return;
  s.courses.splice(Math.min(idx, s.courses.length), 0, course);
  s.updatedAt = Date.now();
  commit('course:restore');
}

export function duplicateCourse(semId, courseId) {
  const s = state.semesters.find(x => x.id === semId);
  const c = s && s.courses.find(x => x.id === courseId);
  if (!c) return;
  const copy = { ...c, id: uid(), retakeOf: null };
  s.courses.splice(s.courses.indexOf(c) + 1, 0, copy);
  s.updatedAt = Date.now();
  commit('course:add');
}

export function moveCourse(semId, courseId, dir) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return;
  const i = s.courses.findIndex(x => x.id === courseId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= s.courses.length) return;
  [s.courses[i], s.courses[j]] = [s.courses[j], s.courses[i]];
  s.updatedAt = Date.now();
  commit('course:move');
}

export function sortCourses(semId, by, pointsOf) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return;
  const cmp = {
    name: (a, b) => a.name.localeCompare(b.name),
    credits: (a, b) => Number(b.credits) - Number(a.credits),
    grade: (a, b) => (pointsOf(b) ?? -1) - (pointsOf(a) ?? -1),
  }[by];
  if (cmp) { s.courses.sort(cmp); s.updatedAt = Date.now(); commit('course:move'); }
}

export function clearCourses(semId) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return null;
  const old = s.courses;
  s.courses = [];
  s.updatedAt = Date.now();
  commit('course:clear');
  return old;
}

/** تحويل كل مواد فصل لوضع إدخال جديد مع الحفاظ على القيمة قدر الإمكان */
export function switchSemesterMode(semId, mode, converter) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return;
  s.courses = s.courses.map(c => (['pf', 'w'].includes(c.mode) ? c : converter(c, mode)));
  s.updatedAt = Date.now();
  state.defaultMode = mode;
  commit('course:mode');
}

export function setScale(scale) {
  state.scale = normalizeScale(scale);
  commit('scale');
}

export function setSetting(key, value) {
  state[key] = value;
  commit('setting:' + key);
}

// ---------- بيانات تجريبية ----------
export function loadDemo(names) {
  const s = defaultState();
  s.lang = state.lang; s.theme = state.theme;
  s.studentName = names.student;
  s.degreeCredits = 136;
  const mk = (name, courses, goal) => {
    const sem = emptySemester(name); sem.goal = goal;
    sem.courses = courses.map(([n, g, cr, cat]) => ({ ...emptyCourse('letter', s.scale), name: n, grade: g, credits: cr, category: cat || '' }));
    return sem;
  };
  const [n1, n2, n3, n4] = names.semesters;
  const [c1, c2, c3, c4] = names.courses;
  s.semesters = [
    mk(n1, [[c1[0], 'B+', 3, 'major'], [c1[1], 'A', 3, 'major'], [c1[2], 'C+', 3, 'general'], [c1[3], 'B', 2, 'general'], [c1[4], 'A+', 3, 'major']], 3.3),
    mk(n2, [[c2[0], 'B', 3, 'major'], [c2[1], 'C', 3, 'major'], [c2[2], 'B+', 3, 'elective'], [c2[3], 'A', 2, 'general'], [c2[4], 'B', 3, 'major']], 3.3),
    mk(n3, [[c3[0], 'A', 3, 'major'], [c3[1], 'A+', 3, 'major'], [c3[2], 'B+', 3, 'elective'], [c3[3], 'A', 3, 'major'], [c3[4], 'B+', 2, 'general']], 3.5),
    mk(n4, [[c4[0], 'A+', 3, 'major'], [c4[1], 'A', 3, 'major'], [c4[2], 'A', 3, 'elective'], [c4[3], 'B+', 3, 'major']], 3.7),
  ];
  // إعادة مادة: الفصل الرابع يعيد C من الفصل الثاني
  const old = s.semesters[1].courses[1];
  s.semesters[3].courses.push({ ...emptyCourse('letter', s.scale), name: old.name, grade: 'B+', credits: 3, category: 'major', retakeOf: old.id });
  s.semesters[3].courses.push({ ...emptyCourse('pf', s.scale), name: c4[4], grade: 'P', credits: 1, category: 'general' });
  s.activeSemesterId = s.semesters[3].id;
  s.onboarded = true;
  replaceState(s, 'import');
}

// ---------- الترحيل من الموقع القديم ----------
export function migrateLegacy(allResults, legacyPoints) {
  const s = defaultState();
  if (legacyPoints && typeof legacyPoints === 'object' && Object.keys(legacyPoints).length) {
    s.scale = scaleFromLegacyPoints(legacyPoints);
  }
  const letters = new Set(s.scale.grades.map(g => g.key));
  (Array.isArray(allResults) ? allResults : []).forEach((r, i) => {
    const sem = emptySemester(String(r.note || '').trim() || `Semester ${i + 1}`);
    const ts = Date.parse(r.date);
    if (!Number.isNaN(ts)) { sem.createdAt = ts; sem.updatedAt = ts; }
    (r.courses || []).forEach(c => {
      const isRaw = c.rawScore !== undefined && c.rawTotal !== undefined && c.rawScore !== '' && c.rawTotal !== '';
      let mode = 'numeric';
      if (isRaw) mode = 'raw';
      else if (typeof c.grade === 'string' && letters.has(c.grade.trim())) mode = 'letter';
      sem.courses.push({
        ...emptyCourse(mode, s.scale),
        name: String(c.name || ''),
        grade: mode === 'letter' ? c.grade.trim() : mode === 'numeric' ? String(c.grade ?? '') : '',
        credits: c.credits === '' || c.credits == null ? 3 : Number(c.credits),
        rawScore: isRaw ? Number(c.rawScore) : '',
        rawTotal: isRaw ? Number(c.rawTotal) : 100,
      });
    });
    s.semesters.push(sem);
  });
  return s;
}

/** دمج حالتين: الفصول بالمعرّف، الأحدث يكسب؛ الإعدادات من الأحدث */
export function mergeStates(a, b) {
  const newer = (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
  const older = newer === a ? b : a;
  const out = sanitize({ ...older, ...newer });
  const byId = new Map();
  for (const s of [...older.semesters, ...newer.semesters]) {
    const prev = byId.get(s.id);
    if (!prev || (s.updatedAt || 0) >= (prev.updatedAt || 0)) byId.set(s.id, s);
  }
  out.semesters = [...byId.values()].sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
  out.updatedAt = Date.now();
  return out;
}

export function hasData(s = state) {
  return s.semesters.some(x => x.courses.length > 0) || s.semesters.length > 1;
}

// ---------- مشاركة عبر الرابط ----------
export function encodeShare(s = state) {
  const payload = {
    n: s.studentName, sc: s.scale, rm: s.rawMethod, rp: s.retakePolicy,
    sem: s.semesters.map(x => ({ n: x.name, g: x.goal, c: x.courses.map(c => [c.name, c.mode, c.grade, c.credits, c.rawScore, c.rawTotal, c.category, c.id, c.retakeOf]) })),
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShare(str) {
  try {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
    const p = JSON.parse(new TextDecoder().decode(bytes));
    const s = defaultState();
    s.studentName = p.n || '';
    if (p.sc) s.scale = normalizeScale(p.sc);
    s.rawMethod = p.rm === 'linear' ? 'linear' : 'thresholds';
    s.retakePolicy = p.rp === 'average' ? 'average' : 'replace';
    s.semesters = (p.sem || []).map((x, i) => {
      const sem = emptySemester(x.n || `Semester ${i + 1}`);
      sem.goal = x.g ?? null;
      sem.courses = (x.c || []).map(([name, mode, grade, credits, rawScore, rawTotal, category, id, retakeOf]) => ({ id: id || uid(), name, mode, grade, credits, rawScore, rawTotal, category: category || '', note: '', retakeOf: retakeOf || null }));
      return sem;
    });
    return sanitize(s);
  } catch { return null; }
}
