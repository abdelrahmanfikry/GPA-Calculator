// Firebase: الدخول + المزامنة + الروابط القصيرة + مقارنة الدفعة + الإدارة.
// نفس مشروع الموقع القديم عشان الحسابات القديمة تشتغل.
// التخزين في results/{uid}: الحقول القديمة (allResults) تُترك كما هي،
// البروفايل الأساسي في الحقل v2، والبروفايلات الأخرى في profiles.<id>.
import { state, replaceState, migrateLegacy, mergeStates, hasData, sanitize, subscribe, activeProfileId, listProfiles } from './store.js';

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
    hooks.onUser(u);
    if (u) await pullOnLogin(u);
  });

  // أي تغيير محلي → دفع للسحابة بعد مهلة قصيرة
  subscribe((s, reason) => {
    if (!currentUser || applyingRemote) return;
    if (reason === 'semester:active' || reason === 'setting:lang' || reason === 'setting:theme' || reason === 'profiles' || reason === 'view' || reason === 'view:exit') return;
    if (reason === 'profile:switch') { pullOnLogin(currentUser); return; }
    schedulePush();
  });
}

function docRef(u) { return db.collection('results').doc(u.uid); }
function fieldFor(id) { return id === 'main' ? 'v2' : `profiles.${id}`; }
function readField(data, id) {
  if (id === 'main') return data.v2;
  return data.profiles && data.profiles[id];
}

async function pullOnLogin(u) {
  setStatus('syncing');
  try {
    const pid = activeProfileId();
    const snap = await docRef(u).get();
    const data = snap.exists ? snap.data() : {};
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

    const local = state;
    let next = null;
    if (remote && hasData(remote) && hasData(local)) {
      const same = JSON.stringify(stripVolatile(remote)) === JSON.stringify(stripVolatile(local));
      if (!same) {
        const choice = await hooks.resolveConflict();
        if (choice === 'cloud') next = remote;
        else if (choice === 'local') next = local;
        else next = mergeStates(local, remote);
      } else next = local;
    } else if (remote && hasData(remote)) {
      next = remote;
    } else {
      next = local;
    }
    next.lang = local.lang; next.theme = local.theme;
    applyingRemote = true;
    replaceState(next, 'cloud:pull');
    applyingRemote = false;
    await push();
    setStatus('synced');
  } catch (e) {
    console.error('pull failed', e);
    setStatus('error');
  }
}

function stripVolatile(s) {
  const { lang, theme, activeSemesterId, updatedAt, ...rest } = s; // eslint-disable-line no-unused-vars
  return rest;
}

function schedulePush() {
  clearTimeout(pushTimer);
  setStatus('syncing');
  pushTimer = setTimeout(() => push().catch(() => {}), 1200);
}

export async function push() {
  if (!currentUser || !db) return;
  try {
    const { lang, theme, ...v2 } = state; // eslint-disable-line no-unused-vars
    const pid = activeProfileId();
    const payload = { uid: currentUser.uid, email: currentUser.email || null, v2UpdatedAt: Date.now(), profilesMeta: listProfiles() };
    payload[fieldFor(pid)] = v2;
    await docRef(currentUser).set(payload, { merge: true });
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
  for (let i = 0; i < 3; i++) {
    const id = shortId();
    const ref = db.collection('shares').doc(id);
    const exists = (await ref.get()).exists;
    if (exists) continue;
    await ref.set({ payload, createdAt: Date.now(), by: currentUser ? currentUser.uid : null });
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
let cohortStatsProvider = null;
export function setCohortStatsProvider(fn) { cohortStatsProvider = fn; }

export async function cohortPublish() {
  if (!db || !currentUser || !cohortStatsProvider) return;
  const st = cohortStatsProvider();
  if (!st || st.gpa == null) return;
  await db.collection('cohort').doc(currentUser.uid).set({
    gpa: Math.round(st.gpa * 100) / 100, credits: st.credits, scaleMax: st.scaleMax,
    university: (st.university || '').trim().slice(0, 60) || null, semesters: st.semesters,
    updatedAt: Date.now(),
  });
}
export async function cohortRemove() {
  if (!db || !currentUser) return;
  await db.collection('cohort').doc(currentUser.uid).delete().catch(() => {});
}
export async function cohortFetch(scaleMax) {
  if (!db || !currentUser) return [];
  const snap = await db.collection('cohort').where('scaleMax', '==', scaleMax).limit(1000).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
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
  const snap = await db.collection('cohort').limit(2000).get();
  const rows = snap.docs.map(d => d.data());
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
