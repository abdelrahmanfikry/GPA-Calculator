// طبقة البيانات: الحالة الواحدة للتطبيق + الحفظ المحلي + التراجع/الإعادة + الترحيل من الصيغة القديمة.
import { presetScale, DEFAULT_SCALE_ID, normalizeScale, scaleFromLegacyPoints } from './scales.js';

const BASE_KEY = 'gpa.v2';
const PROFILES_KEY = 'gpa.profiles';
let KEY = BASE_KEY;
const listeners = new Set();
const MODES = ['letter', 'numeric', 'raw', 'pf', 'w'];
const CATEGORIES = ['', 'major', 'elective', 'general'];

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function emptyCourse(mode = 'letter', scale) {
  void scale;
  // المادة الجديدة بتبدأ من غير درجة: قبل كده كانت بتتحسب A+ لوحدها وترفع المعدل
  return { id: uid(), name: '', code: '', mode, grade: mode === 'pf' ? 'P' : '', credits: 3, rawScore: '', rawTotal: 100, category: '', note: '', retakeOf: null };
}

export function emptySemester(name) {
  const now = Date.now();
  return { id: uid(), name, courses: [], goal: null, schedule: [], tasks: [], attendance: {}, createdAt: now, updatedAt: now };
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
    prior: null,               // سجل سابق قبل استخدام الموقع: { gpa, credits } — اختياري
    curriculum: [],            // خطة التخرج: مواد بمتطلبات سابقة
    cohortOptIn: false,        // المشاركة في مقارنة الدفعة (مجهولة)
    notifyTasks: false,        // تنبيهات المتصفح للمهام
    notifyLead: 1,             // نبّه قبل الموعد بكام يوم (0 = يوم الموعد بس)
    notifyTime: '',            // '' = أي وقت، أو HH:MM = بعد الساعة دي بس
    examCountdown: true,       // عدّاد الامتحانات في الصفحة الرئيسية
    countQuizzes: false,       // العدّاد يشمل الكويزات
    privacy: false,            // إخفاء أرقام المعدل (وضع الخصوصية)
    weekStart: 6,              // السبت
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
const VOLATILE = new Set(['semester:active', 'setting:lang', 'setting:theme', 'setting:onboarded', 'undo', 'redo', 'cloud:pull', 'view', 'view:exit', 'profile:switch']);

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

let previewBackup = null;
export function inPreview() { return previewBackup != null; }
/** عرض حالة مشتركة مؤقتاً (قراءة فقط) بدون لمس بيانات المستخدم المحفوظة */
export function enterPreview(next) {
  if (previewBackup == null) previewBackup = snapshot();
  const keep = { lang: state.lang, theme: state.theme };
  state = sanitize(next); state.lang = keep.lang; state.theme = keep.theme;
  ensureActive();
  notify('view');
}
export function exitPreview() {
  if (previewBackup == null) return;
  const keep = { lang: state.lang, theme: state.theme };
  state = sanitize(JSON.parse(previewBackup)); state.lang = keep.lang; state.theme = keep.theme;
  previewBackup = null;
  ensureActive();
  lastSnapshot = snapshot();
  notify('view:exit');
}

export function persist() {
  if (previewBackup != null) return;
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

// قفل الصفحة قبل ما مهلة الحفظ (150ms) تخلص كان بيضيّع آخر حرف
if (typeof addEventListener === 'function') addEventListener('pagehide', () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; persist(); } });

export function load() {
  KEY = keyFor(readProfiles().active);
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (raw) {
    try { state = sanitize(JSON.parse(raw)); } catch { state = defaultState(); }
  }
  ensureActive();
  lastSnapshot = snapshot();
  return state;
}

export function replaceState(next, reason = 'replace', { undoable = !VOLATILE.has(reason) } = {}) {
  if (undoable && lastSnapshot != null) { history.push(lastSnapshot); future.length = 0; }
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
  s.prior = sanitizePrior(s.prior);
  s.degreeCredits = Math.max(0, Number(s.degreeCredits) || 0);
  s.maxCredits = Math.max(0, Number(s.maxCredits) || 0);
  s.honorsThreshold = Number(s.honorsThreshold) || 0;
  s.probationThreshold = Number(s.probationThreshold) || 0;
  s.scale = s.scale && Array.isArray(s.scale.grades) && s.scale.grades.length ? normalizeScale(s.scale) : presetScale(DEFAULT_SCALE_ID);
  s.semesters = Array.isArray(s.semesters) ? s.semesters.map(sanitizeSemester).filter(Boolean) : [];
  s.curriculum = Array.isArray(s.curriculum) ? s.curriculum.map(sanitizeCurriculumItem).filter(Boolean) : [];
  s.cohortOptIn = !!s.cohortOptIn;
  s.notifyTasks = !!s.notifyTasks;
  s.notifyLead = [0, 1, 2, 3, 7].includes(Number(s.notifyLead)) ? Number(s.notifyLead) : 1;
  s.notifyTime = /^\d\d:\d\d$/.test(String(s.notifyTime || '')) ? s.notifyTime : '';
  s.examCountdown = s.examCountdown !== false;
  s.countQuizzes = !!s.countQuizzes;
  s.privacy = !!s.privacy;
  s.weekStart = [0, 1, 6].includes(Number(s.weekStart)) ? Number(s.weekStart) : 6;
  s.onboarded = !!s.onboarded;
  s.updatedAt = Number(s.updatedAt) || 0;
  // روابط الإعادة لازم تشير لمواد موجودة
  const ids = new Set(s.semesters.flatMap(x => x.courses.map(c => c.id)));
  for (const sem of s.semesters) for (const c of sem.courses) if (c.retakeOf && (!ids.has(c.retakeOf) || c.retakeOf === c.id)) c.retakeOf = null;
  return s;
}

/** المعرّفات بتتحط جوه خصائص HTML، وممكن تيجي من رابط مشاركة أو ملف — حروف وأرقام بس */
function cleanId(v) { return String(v ?? '').replace(/[^\w-]/g, '').slice(0, 64); }
function numOr(v, d) { if (v === '' || v == null) return d; const n = Number(v); return Number.isFinite(n) ? n : d; }
function sanitizePrior(p) {
  if (!p || typeof p !== 'object') return null;
  const gpa = numOr(p.gpa, ''), credits = numOr(p.credits, '');
  if (gpa === '' && credits === '') return null;
  return { gpa: gpa === '' ? '' : Math.max(0, gpa), credits: credits === '' ? '' : Math.max(0, credits) };
}

function sanitizeSemester(sem, i) {
  if (!sem || typeof sem !== 'object') return null;
  const now = Date.now();
  return {
    id: cleanId(sem.id) || uid(),
    name: String(sem.name || `Semester ${i + 1}`).slice(0, 80),
    courses: Array.isArray(sem.courses) ? sem.courses.map(sanitizeCourse).filter(Boolean) : [],
    goal: sem.goal == null || sem.goal === '' || !Number.isFinite(Number(sem.goal)) ? null : Number(sem.goal),
    schedule: Array.isArray(sem.schedule) ? sem.schedule.map(sanitizeSlot).filter(Boolean) : [],
    tasks: Array.isArray(sem.tasks) ? sem.tasks.map(sanitizeTask).filter(Boolean) : [],
    attendance: sem.attendance && typeof sem.attendance === 'object' ? Object.fromEntries(Object.entries(sem.attendance).map(([k, v]) => [cleanId(k), { absent: Math.max(0, Number(v && v.absent) || 0), max: Math.max(0, Number(v && v.max) || 0) }])) : {},
    createdAt: Number(sem.createdAt) || now,
    updatedAt: Number(sem.updatedAt) || now,
  };
}

function sanitizeCourse(c) {
  if (!c || typeof c !== 'object') return null;
  const mode = MODES.includes(c.mode) ? c.mode : 'letter';
  return {
    id: cleanId(c.id) || uid(),
    name: String(c.name || '').slice(0, 120),
    code: String(c.code || '').slice(0, 20),
    mode,
    grade: c.grade == null ? '' : String(c.grade).slice(0, 12),
    credits: numOr(c.credits, ''),
    rawScore: numOr(c.rawScore, ''),
    rawTotal: numOr(c.rawTotal, ''),
    category: CATEGORIES.includes(c.category) ? c.category : '',
    note: String(c.note || '').slice(0, 300),
    retakeOf: cleanId(c.retakeOf) || null,
  };
}

function sanitizeSlot(x) {
  if (!x || typeof x !== 'object') return null;
  const day = Number(x.day);
  if (Number.isNaN(day) || day < 0 || day > 6) return null;
  const time = (v, d) => (/^\d{2}:\d{2}$/.test(String(v)) ? String(v) : d);
  return { id: cleanId(x.id) || uid(), courseId: cleanId(x.courseId) || null, title: String(x.title || '').slice(0, 80), day, start: time(x.start, '09:00'), end: time(x.end, '10:00'), room: String(x.room || '').slice(0, 40), kind: ['lecture', 'section', 'lab', 'other'].includes(x.kind) ? x.kind : 'lecture' };
}
function sanitizeTask(x) {
  if (!x || typeof x !== 'object') return null;
  return { id: cleanId(x.id) || uid(), courseId: cleanId(x.courseId) || null, title: String(x.title || '').slice(0, 120), due: /^\d{4}-\d{2}-\d{2}$/.test(String(x.due)) ? String(x.due) : '', type: ['assignment', 'quiz', 'exam', 'project', 'other'].includes(x.type) ? x.type : 'assignment', done: !!x.done, createdAt: Number(x.createdAt) || Date.now() };
}
function sanitizeCurriculumItem(x) {
  if (!x || typeof x !== 'object') return null;
  const code = String(x.code || '').trim().slice(0, 20);
  const name = String(x.name || '').trim().slice(0, 120);
  if (!code && !name) return null;
  return {
    id: cleanId(x.id) || uid(), code, name,
    credits: Math.max(0, Number(x.credits) || 0),
    category: CATEGORIES.includes(x.category) ? x.category : '',
    prereqs: Array.isArray(x.prereqs) ? x.prereqs.map(p => String(p).trim()).filter(Boolean).slice(0, 10) : [],
    terms: Array.isArray(x.terms) ? x.terms.filter(t => ['fall', 'spring', 'summer'].includes(t)) : [],
    level: Math.max(0, Number(x.level) || 0),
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

// ---------- الجدول ----------
function semById(id) { return state.semesters.find(x => x.id === id); }

export function addSlot(semId, slot) {
  const s = semById(semId); if (!s) return null;
  const x = sanitizeSlot({ ...slot, id: uid() }); if (!x) return null;
  s.schedule.push(x); s.updatedAt = Date.now(); commit('schedule'); return x;
}
export function updateSlot(semId, slotId, patch) {
  const s = semById(semId); const x = s && s.schedule.find(y => y.id === slotId); if (!x) return;
  Object.assign(x, sanitizeSlot({ ...x, ...patch })); s.updatedAt = Date.now(); commit('schedule');
}
export function deleteSlot(semId, slotId) {
  const s = semById(semId); if (!s) return;
  s.schedule = s.schedule.filter(y => y.id !== slotId); s.updatedAt = Date.now(); commit('schedule');
}

// ---------- المهام ----------
export function addTask(semId, task) {
  const s = semById(semId); if (!s) return null;
  const x = sanitizeTask({ ...task, id: uid(), createdAt: Date.now() }); if (!x) return null;
  s.tasks.push(x); s.updatedAt = Date.now(); commit('tasks'); return x;
}
export function updateTask(semId, taskId, patch) {
  const s = semById(semId); const x = s && s.tasks.find(y => y.id === taskId); if (!x) return;
  Object.assign(x, sanitizeTask({ ...x, ...patch })); s.updatedAt = Date.now(); commit('tasks');
}
export function deleteTask(semId, taskId) {
  const s = semById(semId); if (!s) return null;
  const idx = s.tasks.findIndex(y => y.id === taskId); if (idx < 0) return null;
  const [removed] = s.tasks.splice(idx, 1); s.updatedAt = Date.now(); commit('tasks'); return removed;
}

// ---------- الغياب ----------
export function setAttendance(semId, courseId, patch) {
  const s = semById(semId); if (!s) return;
  const cur = s.attendance[courseId] || { absent: 0, max: 0 };
  s.attendance[courseId] = { absent: Math.max(0, Number(patch.absent ?? cur.absent) || 0), max: Math.max(0, Number(patch.max ?? cur.max) || 0) };
  s.updatedAt = Date.now(); commit('attendance');
}

// ---------- خطة التخرج ----------
export function addCurriculumItem(item) {
  const x = sanitizeCurriculumItem({ ...item, id: uid() }); if (!x) return null;
  state.curriculum.push(x); commit('curriculum'); return x;
}
export function addCurriculumItems(list) {
  let n = 0;
  for (const it of list) { const x = sanitizeCurriculumItem({ ...it, id: uid() }); if (x) { state.curriculum.push(x); n++; } }
  if (n) commit('curriculum');
  return n;
}
export function updateCurriculumItem(id, patch) {
  const x = state.curriculum.find(y => y.id === id); if (!x) return;
  Object.assign(x, sanitizeCurriculumItem({ ...x, ...patch })); commit('curriculum');
}
export function deleteCurriculumItem(id) {
  state.curriculum = state.curriculum.filter(y => y.id !== id); commit('curriculum');
}
export function clearCurriculum() { state.curriculum = []; commit('curriculum'); }

// ---------- البروفايلات (أكثر من طالب/برنامج على نفس الجهاز) ----------
function readProfiles() {
  try { const p = JSON.parse(localStorage.getItem(PROFILES_KEY) || 'null'); if (p && Array.isArray(p.list) && p.list.length) return p; } catch { /* ignore */ }
  return { active: 'main', list: [{ id: 'main', name: '' }] };
}
function writeProfiles(p) { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(p)); } catch { /* ignore */ } }
export function keyFor(id) { return id === 'main' ? BASE_KEY : BASE_KEY + '.' + id; }
export function listProfiles() { return readProfiles().list; }
export function activeProfileId() { return readProfiles().active; }
export function addProfile(name) {
  const p = readProfiles();
  const id = uid();
  p.list.push({ id, name: String(name || '').slice(0, 40) });
  writeProfiles(p);
  return id;
}
export function renameProfile(id, name) {
  const p = readProfiles(); const x = p.list.find(y => y.id === id); if (!x) return;
  x.name = String(name || '').slice(0, 40); writeProfiles(p); notify('profiles');
}
export function deleteProfile(id) {
  if (id === 'main') return false;
  const p = readProfiles();
  p.list = p.list.filter(y => y.id !== id);
  try { localStorage.removeItem(keyFor(id)); } catch { /* ignore */ }
  if (p.active === id) { p.active = 'main'; writeProfiles(p); switchProfile('main'); }
  else { writeProfiles(p); notify('profiles'); }
  return true;
}
/** تبديل البروفايل النشط: يحفظ الحالي، يحمّل الآخر، ويبلّغ الواجهة كأنه استبدال كامل */
export function switchProfile(id) {
  const p = readProfiles();
  if (!p.list.find(y => y.id === id)) return false;
  persist();
  p.active = id; writeProfiles(p);
  KEY = keyFor(id);
  const keep = { lang: state.lang, theme: state.theme };
  history.length = 0; future.length = 0;
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* ignore */ }
  let next = null;
  if (raw) { try { next = sanitize(JSON.parse(raw)); } catch { next = null; } }
  state = next || defaultState();
  state.lang = keep.lang; state.theme = keep.theme;
  ensureActive();
  lastSnapshot = snapshot();
  persist();
  notify('profile:switch');
  return true;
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
  // جدول ومهام للفصل الأخير
  const last = s.semesters[3];
  const cid = (i) => last.courses[i].id;
  last.schedule = [
    { id: uid(), courseId: cid(0), day: 6, start: '09:00', end: '10:30', room: 'A101', kind: 'lecture', title: '' },
    { id: uid(), courseId: cid(1), day: 6, start: '11:00', end: '12:30', room: 'B204', kind: 'lecture', title: '' },
    { id: uid(), courseId: cid(2), day: 0, start: '10:00', end: '11:30', room: 'C12', kind: 'lecture', title: '' },
    { id: uid(), courseId: cid(0), day: 1, start: '13:00', end: '14:30', room: 'Lab 3', kind: 'lab', title: '' },
    { id: uid(), courseId: cid(3), day: 2, start: '09:00', end: '10:30', room: 'A105', kind: 'lecture', title: '' },
    { id: uid(), courseId: cid(2), day: 3, start: '12:00', end: '13:30', room: 'C12', kind: 'section', title: '' },
  ];
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };   // تاريخ محلي (مش UTC)
  last.tasks = [
    { id: uid(), courseId: cid(0), title: names.tasks[0], due: d(2), type: 'assignment', done: false, createdAt: Date.now() },
    { id: uid(), courseId: cid(2), title: names.tasks[1], due: d(5), type: 'quiz', done: false, createdAt: Date.now() },
    { id: uid(), courseId: cid(1), title: names.tasks[2], due: d(12), type: 'project', done: false, createdAt: Date.now() },
    { id: uid(), courseId: cid(3), title: names.tasks[3], due: d(-3), type: 'assignment', done: true, createdAt: Date.now() },
  ];
  last.attendance = { [cid(0)]: { absent: 2, max: 4 }, [cid(1)]: { absent: 4, max: 4 }, [cid(2)]: { absent: 0, max: 3 } };
  // خطة تخرج مبسّطة تطابق أسماء المواد التجريبية
  const allNames = names.courses.flat();
  s.curriculum = allNames.map((n, i) => ({ id: uid(), code: 'C' + String(101 + i), name: n, credits: 3, category: i % 5 === 2 ? 'elective' : i % 5 === 3 ? 'general' : 'major', prereqs: i >= 5 && i % 5 === 0 ? ['C' + String(101 + i - 5)] : [], terms: [], level: Math.floor(i / 5) + 1 }));
  names.future.forEach((n, i) => s.curriculum.push({ id: uid(), code: 'C' + String(201 + i), name: n, credits: 3, category: 'major', prereqs: [i < 2 ? 'C116' : 'C201'], terms: i % 2 ? ['spring'] : ['fall'], level: 5 }));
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
  return s.semesters.some(x => x.courses.length > 0) || s.semesters.length > 1 || !!s.prior;
}

// ---------- مشاركة عبر الرابط ----------
export function encodeShare(s = state) {
  const payload = {
    n: s.studentName, pr: s.prior || undefined, sc: s.scale, rm: s.rawMethod, rp: s.retakePolicy,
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
    s.prior = p.pr || null;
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
