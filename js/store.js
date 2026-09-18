// طبقة البيانات: الحالة الواحدة للتطبيق + الحفظ المحلي + الترحيل من الصيغة القديمة.
import { presetScale, DEFAULT_SCALE_ID, normalizeScale, scaleFromLegacyPoints } from './scales.js';

const KEY = 'gpa.v2';
const listeners = new Set();

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function emptyCourse(mode = 'letter', scale) {
  const first = scale && scale.grades.length ? scale.grades[0].key : 'A';
  return { id: uid(), name: '', mode, grade: mode === 'letter' ? first : '', credits: 3, rawScore: '', rawTotal: 100 };
}

export function emptySemester(name) {
  const now = Date.now();
  return { id: uid(), name, courses: [], createdAt: now, updatedAt: now };
}

export function defaultState() {
  return {
    version: 2,
    lang: navigator.language && navigator.language.startsWith('ar') ? 'ar' : 'ar',
    theme: 'auto',
    studentName: '',
    scale: presetScale(DEFAULT_SCALE_ID),
    rawMethod: 'thresholds',
    defaultMode: 'letter',
    semesters: [],
    activeSemesterId: null,
    updatedAt: 0,
  };
}

export let state = defaultState();

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let saveTimer = null;
function notify(reason) {
  for (const fn of listeners) { try { fn(state, reason); } catch (e) { console.error(e); } }
}

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ممكن يكون ممنوع */ }
}

/** أي تعديل بيعدّي من هنا: بيحدّث الطابع الزمني، يحفظ محلياً، ويبلّغ المستمعين */
export function commit(reason = 'change', { touch = true } = {}) {
  if (touch) state.updatedAt = Date.now();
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
  return state;
}

export function replaceState(next, reason = 'replace') {
  state = sanitize(next);
  ensureActive();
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
  s.rawMethod = s.rawMethod === 'linear' ? 'linear' : 'thresholds';
  s.defaultMode = ['letter', 'numeric', 'raw'].includes(s.defaultMode) ? s.defaultMode : 'letter';
  s.scale = s.scale && Array.isArray(s.scale.grades) && s.scale.grades.length ? normalizeScale(s.scale) : presetScale(DEFAULT_SCALE_ID);
  s.semesters = Array.isArray(s.semesters) ? s.semesters.map(sanitizeSemester).filter(Boolean) : [];
  s.updatedAt = Number(s.updatedAt) || 0;
  return s;
}

function sanitizeSemester(sem, i) {
  if (!sem || typeof sem !== 'object') return null;
  const now = Date.now();
  return {
    id: String(sem.id || uid()),
    name: String(sem.name || `Semester ${i + 1}`).slice(0, 80),
    courses: Array.isArray(sem.courses) ? sem.courses.map(sanitizeCourse).filter(Boolean) : [],
    createdAt: Number(sem.createdAt) || now,
    updatedAt: Number(sem.updatedAt) || now,
  };
}

function sanitizeCourse(c) {
  if (!c || typeof c !== 'object') return null;
  const mode = ['letter', 'numeric', 'raw'].includes(c.mode) ? c.mode : 'letter';
  return {
    id: String(c.id || uid()),
    name: String(c.name || '').slice(0, 120),
    mode,
    grade: c.grade == null ? '' : String(c.grade).slice(0, 12),
    credits: c.credits === '' || c.credits == null ? '' : Number(c.credits),
    rawScore: c.rawScore == null ? '' : c.rawScore === '' ? '' : Number(c.rawScore),
    rawTotal: c.rawTotal == null ? '' : c.rawTotal === '' ? '' : Number(c.rawTotal),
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

// ---------- عمليات ----------
export function addSemester(name) {
  const sem = emptySemester(name);
  state.semesters.push(sem);
  state.activeSemesterId = sem.id;
  commit('semester:add');
  return sem;
}

export function renameSemester(id, name) {
  const s = state.semesters.find(x => x.id === id);
  if (!s) return;
  s.name = String(name || '').trim().slice(0, 80) || s.name;
  s.updatedAt = Date.now();
  commit('semester:rename');
}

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

export function addCourse(semId, mode) {
  const s = state.semesters.find(x => x.id === semId);
  if (!s) return null;
  const c = emptyCourse(mode || state.defaultMode, state.scale);
  s.courses.push(c);
  s.updatedAt = Date.now();
  commit('course:add');
  return c;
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
  const copy = { ...c, id: uid() };
  s.courses.splice(s.courses.indexOf(c) + 1, 0, copy);
  s.updatedAt = Date.now();
  commit('course:add');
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
  s.courses = s.courses.map(c => converter(c, mode));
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

// ---------- الترحيل من الموقع القديم ----------
/**
 * الصيغة القديمة في Firestore:
 *   results/{uid}.allResults = [{ gpa, percentage, date, note, courses: [{ name, grade, credits, rawScore?, rawTotal? }] }]
 *   gradeScales/{uid}.gradePoints = { 'A+': 4, ... }
 */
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
        id: uid(),
        name: String(c.name || ''),
        mode,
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
  const payload = { n: s.studentName, sc: s.scale, rm: s.rawMethod, sem: s.semesters.map(x => ({ n: x.name, c: x.courses.map(c => [c.name, c.mode, c.grade, c.credits, c.rawScore, c.rawTotal]) })) };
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
    s.semesters = (p.sem || []).map((x, i) => {
      const sem = emptySemester(x.n || `Semester ${i + 1}`);
      sem.courses = (x.c || []).map(([name, mode, grade, credits, rawScore, rawTotal]) => ({ id: uid(), name, mode, grade, credits, rawScore, rawTotal }));
      return sem;
    });
    return sanitize(s);
  } catch { return null; }
}
