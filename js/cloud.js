// Firebase: الدخول + المزامنة + الروابط القصيرة + مقارنة الدفعة + الإدارة.
// نفس مشروع الموقع القديم عشان الحسابات القديمة تشتغل.
// التخزين في results/{uid}: الحقول القديمة (allResults) تُترك كما هي،
// البروفايل الأساسي في الحقل v2، والبروفايلات الأخرى في profiles.<id>.
import { state, replaceState, defaultState, migrateLegacy, mergeStates, hasData, sanitize, subscribe, activeProfileId, listProfiles } from './store.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBRPCAJcbGNfG9xNLi7yEHPwGr_xRm2Nxo',
  authDomain: 'gpa-calculator-50a1f.firebaseapp.com',
  projectId: 'gpa-calculator-50a1f',
  storageBucket: 'gpa-calculator-50a1f.appspot.com',
  messagingSenderId: '35130224446',
  appId: '1:35130224446:web:967203592969e2aab3466f',
  measurementId: 'G-B8161CFCTM',
};

let auth = null;
let db = null;
let currentUser = null;
let pushTimer = null;
let applyingRemote = false;
let adminUids = null;
const statusListeners = new Set();
let hooks = { onUser: () => {}, onStatus: () => {}, resolveConflict: async () => 'merge' };

export function available() {
  return typeof window.firebase !== 'undefined' && !!window.firebase.auth;
}

export function user() { return currentUser; }
export function ready() { return !!db; }

function setStatus(s) { hooks.onStatus(s); for (const fn of statusListeners) fn(s); }
export function onStatus(fn) { statusListeners.add(fn); }

export function init(h) {
  hooks = { ...hooks, ...h };
  if (!available()) { console.warn('Firebase SDK not loaded'); return; }
  try {
    window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(firebaseConfig);
    auth = window.firebase.auth();
    db = window.firebase.firestore();
    try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch { /* ignore */ }
  } catch (e) { console.error(e); return; }

  auth.onAuthStateChanged(async (u) => {
    currentUser = u;
    adminUids = null;
    cohortId = null; cohortLegacy = false; cohortSent = '';
    hooks.onUser(u);
    if (u) await pullOnLogin(u);
  });

  // أي تغيير محلي → دفع للسحابة بعد مهلة قصيرة
  subscribe((s, reason) => {
    if (!currentUser || applyingRemote) return;
    if (reason === 'semester:active' || reason === 'setting:lang' || reason === 'setting:theme' || reason === 'profiles' || reason === 'view' || reason === 'view:exit') return;
    // الدفع المؤجَّل كان هيكتب بيانات البروفايل الجديد مكان القديم
    if (reason === 'profile:switch') { clearTimeout(pushTimer); pullOnLogin(currentUser); return; }
    schedulePush();
  });
  // لو قفل الصفحة قبل ما المهلة تخلص، ندفع فوراً
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pushTimer) { clearTimeout(pushTimer); pushTimer = null; push().catch(() => {}); } });
}

function docRef(u) { return db.collection('results').doc(u.uid); }
function readField(data, id) {
  if (id === 'main') return data.v2;
  // نسخ قبل 3.0 كانت بتكتب حقل اسمه حرفياً "profiles.<id>" وتقراه من مكان تاني، فالبروفايلات ماكانتش بترجع
  return (data.profiles && data.profiles[id]) || data[`profiles.${id}`];
}

// آخر نقطة تزامن لكل بروفايل على الجهاز ده: منها نعرف مين اللي اتغيّر، فما نسألش المستخدم إلا في تعارض حقيقي
const SYNC_KEY = 'gpa.sync';
function readMark() { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null') || {}; } catch { return {}; } }
function writeMark(uid, pid, at) {
  const m = readMark();
  const p = m.uid === uid ? m.p || {} : {};
  p[pid] = at;
  try { localStorage.setItem(SYNC_KEY, JSON.stringify({ uid, p })); } catch { /* ignore */ }
}

async function pullOnLogin(u) {
  setStatus('syncing');
  try {
    const pid = activeProfileId();
    const snap = await docRef(u).get();
    const data = snap.exists ? snap.data() : {};
    cohortId = /^[a-z0-9]{12,40}$/.test(data.cohortId || '') ? data.cohortId : null;
    let remote = null;
    const raw = readField(data, pid);
    if (raw && typeof raw === 'object') {
      remote = sanitize(typeof raw === 'string' ? JSON.parse(raw) : raw);
    } else if (pid === 'main' && Array.isArray(data.allResults) && data.allResults.length) {
      // أول دخول بعد التحديث: نحوّل النتائج القديمة
      let legacyPoints = null;
      try {
        const gs = await db.collection('gradeScales').doc(u.uid).get();
        if (gs.exists) legacyPoints = gs.data().gradePoints || null;
      } catch { /* ignore */ }
      remote = migrateLegacy(data.allResults, legacyPoints);
    }

    if (currentUser !== u || activeProfileId() !== pid) return;   // خرج أو بدّل البروفايل أثناء التحميل
    const local = state;
    const mark = readMark();
    const base = mark.uid === u.uid && mark.p ? mark.p[pid] : null;
    const foreign = !!mark.uid && mark.uid !== u.uid;              // البيانات اللي هنا بتاعة حساب تاني
    const same = !!remote && canonical(remote) === canonical(local);
    let next = local, asked = false;
    if (same) next = local;
    else if (remote && hasData(remote) && hasData(local)) {
      if (base != null && remote.updatedAt <= base) next = local;            // السحابة زي ما سبناها
      else if (base != null && local.updatedAt <= base) next = remote;       // الجهاز زي ما هو، والتعديل من جهاز تاني
      else {
        const choice = await hooks.resolveConflict('both'); asked = true;
        next = choice === 'cloud' ? remote : choice === 'local' ? state : mergeStates(state, remote);
      }
    } else if (remote && hasData(remote)) next = remote;
    else if (foreign && hasData(local)) {
      const choice = await hooks.resolveConflict('foreign'); asked = true;
      next = choice === 'cloud' ? defaultState() : state;
    }
    if (next !== state) {
      next.lang = state.lang; next.theme = state.theme;
      applyingRemote = true;
      try { replaceState(next, 'cloud:pull', { undoable: asked }); } finally { applyingRemote = false; }
    }
    if (canonical(state) !== (raw && remote ? canonical(remote) : '')) await push();
    else writeMark(u.uid, pid, state.updatedAt);
    setStatus('synced');
  } catch (e) {
    console.error('pull failed', e);
    setStatus('error');
  }
}

/** نص ثابت الترتيب للمقارنة (Firestore ممكن يرجّع المفاتيح بترتيب مختلف) */
function canonical(s) {
  const { lang, theme, activeSemesterId, updatedAt, ...rest } = s; // eslint-disable-line no-unused-vars
  return JSON.stringify(rest, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));
}

function schedulePush() {
  clearTimeout(pushTimer);
  setStatus('syncing');
  pushTimer = setTimeout(() => { pushTimer = null; push().catch(() => {}); }, 1200);
}

export async function push() {
  if (!currentUser || !db) return;
  try {
    const { lang, theme, ...v2 } = state; // eslint-disable-line no-unused-vars
    const pid = activeProfileId();
    const payload = { uid: currentUser.uid, email: currentUser.email || null, v2UpdatedAt: Date.now(), profilesMeta: listProfiles() };
    const uid = currentUser.uid;
    if (pid === 'main') payload.v2 = v2; else payload.profiles = { [pid]: v2 };
    const at = state.updatedAt;
    await docRef(currentUser).set(JSON.parse(JSON.stringify(payload)), { merge: true });   // JSON: يشيل undefined اللي Firestore بيرفضه
    writeMark(uid, pid, at);
    if (state.cohortOptIn) cohortPublish().catch(() => {});
    setStatus('synced');
  } catch (e) {
    console.error('push failed', e);
    setStatus('error');
    throw e;
  }
}

// ---------- الدخول ----------
export async function signIn(email, password) {
  await auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL);
  return auth.signInWithEmailAndPassword(email.trim(), password);
}
export async function signUp(email, password) {
  await auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL);
  return auth.createUserWithEmailAndPassword(email.trim(), password);
}
export async function signInGoogle() {
  const provider = new window.firebase.auth.GoogleAuthProvider();
  await auth.setPersistence(window.firebase.auth.Auth.Persistence.LOCAL);
  return auth.signInWithPopup(provider);
}
export function resetPassword(email) { return auth.sendPasswordResetEmail(email.trim()); }
export async function signOut() {
  clearTimeout(pushTimer);
  await auth.signOut();
}

// ---------- روابط قصيرة (shares/{code}) ----------
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function shortId(n = 7) { let s = ''; const r = crypto.getRandomValues(new Uint8Array(n)); for (const b of r) s += ALPHABET[b % ALPHABET.length]; return s; }

/** يخزّن حمولة المشاركة ويرجع كود قصير */
export async function createShortLink(payload) {
  if (!db) throw new Error('no db');
  if (!currentUser) throw new Error('login');
  for (let i = 0; i < 3; i++) {
    const id = shortId();
    const ref = db.collection('shares').doc(id);
    const exists = (await ref.get()).exists;
    if (exists) continue;
    await ref.set({ payload, createdAt: Date.now() });   // المستند مقروء للعامة، فمفيش داعي لمعرّف الحساب
    return id;
  }
  throw new Error('collision');
}
export async function resolveShortLink(id) {
  if (!db) throw new Error('no db');
  const snap = await db.collection('shares').doc(String(id)).get();
  return snap.exists ? snap.data().payload : null;
}

// ---------- مقارنة الدفعة (cohort/{uid}) — مجهولة ----------
// المستند كان اسمه هو معرّف الحساب نفسه، فالمقارنة ماكانتش مجهولة. دلوقتي رقم عشوائي محفوظ عند صاحبه في results/{uid}.cohortId.
// القواعد القديمة بتقبل معرّف الحساب بس، فلو رفضت الرقم العشوائي بنرجع للطريقة القديمة لحد ما القواعد الجديدة تتنشر.
let cohortStatsProvider = null;
let cohortId = null, cohortLegacy = false, cohortSent = '';
export function setCohortStatsProvider(fn) { cohortStatsProvider = fn; }

export async function cohortPublish() {
  if (!db || !currentUser || !cohortStatsProvider) return;
  const st = cohortStatsProvider();
  if (!st || st.gpa == null) return;
  const data = {
    gpa: Math.round(st.gpa * 100) / 100, credits: st.credits, scaleMax: st.scaleMax,
    university: (st.university || '').trim().slice(0, 60) || null, semesters: st.semesters,
  };
  const key = JSON.stringify(data);
  if (key === cohortSent) return;      // مفيش كتابة جديدة لو المعدل ما اتغيّرش
  const uid = currentUser.uid, col = db.collection('cohort'), body = { ...data, updatedAt: Date.now() };
  if (!cohortLegacy) {
    try {
      if (!cohortId) {
        const id = shortId(20);
        await docRef(currentUser).set({ cohortId: id }, { merge: true });
        cohortId = id;
      }
      await col.doc(cohortId).set(body);
      cohortSent = key;
      col.doc(uid).delete().catch(() => {});   // المستند القديم اللي باسم الحساب
      return;
    } catch (e) { if (!e || e.code !== 'permission-denied') throw e; cohortLegacy = true; }
  }
  await col.doc(uid).set(body);
  cohortSent = key;
}
export async function cohortRemove() {
  if (!db || !currentUser) return;
  cohortCache = null; cohortSent = '';
  const col = db.collection('cohort');
  if (cohortId) await col.doc(cohortId).delete().catch(() => {});
  // القواعد المنشورة قديماً بترفض الحذف في صمت، فبيانات اللي لغى المشاركة كانت بتفضل موجودة: نفرّغها كحل بديل
  const ref = col.doc(currentUser.uid);
  await ref.delete().catch(() => ref.set({ gpa: 0, credits: 0, scaleMax: 0, university: null, semesters: 0, updatedAt: Date.now() }).catch(() => {}));
}
let cohortCache = null;   // { scaleMax, at, rows } — كل فتح لصفحة الإحصائيات كان بيقرا لحد 1000 مستند
export async function cohortFetch(scaleMax) {
  if (!db || !currentUser) return [];
  if (cohortCache && cohortCache.scaleMax === scaleMax && Date.now() - cohortCache.at < 30 * 60000) return cohortCache.rows;
  const snap = await db.collection('cohort').where('scaleMax', '==', scaleMax).limit(300).get();
  const rows = snap.docs.map(d => d.data()).filter(r => typeof r.gpa === 'number' && r.gpa >= 0 && r.gpa <= scaleMax);
  cohortCache = { scaleMax, at: Date.now(), rows };
  return rows;
}

// ---------- الإدارة (meta/admins: { uids: [...] }) ----------
export async function isAdmin() {
  if (!db || !currentUser) return false;
  if (adminUids == null) {
    try { const s = await db.collection('meta').doc('admins').get(); adminUids = s.exists && Array.isArray(s.data().uids) ? s.data().uids : []; } catch { adminUids = []; }
  }
  return adminUids.includes(currentUser.uid);
}
export async function adminStats() {
  if (!db) return null;
  const snap = await db.collection('cohort').limit(1000).get();
  const rows = snap.docs.map(d => d.data()).filter(r => Number(r.scaleMax) > 0);
  const week = Date.now() - 7 * 86400000;
  const byScale = {}; const byUni = {};
  let sum = 0, n = 0;
  for (const r of rows) {
    byScale[r.scaleMax] = (byScale[r.scaleMax] || 0) + 1;
    if (r.university) byUni[r.university] = (byUni[r.university] || 0) + 1;
    if (r.scaleMax === 4 && typeof r.gpa === 'number') { sum += r.gpa; n++; }
  }
  return { users: rows.length, avg4: n ? sum / n : null, byScale, byUni: Object.entries(byUni).sort((a, b) => b[1] - a[1]).slice(0, 10), recent: rows.filter(r => r.updatedAt > week).length };
}
