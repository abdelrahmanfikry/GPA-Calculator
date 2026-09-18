// Firebase: الدخول + المزامنة. نفس مشروع الموقع القديم عشان الحسابات القديمة تشتغل.
// التخزين في results/{uid}: الحقول القديمة (allResults) تُترك كما هي،
// والبيانات الجديدة في الحقل v2. كده بيشتغل تحت نفس قواعد Firestore القديمة.
import { state, replaceState, migrateLegacy, mergeStates, hasData, sanitize, subscribe } from './store.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBRPCAJcbGNfG9xNLi7yEHPwGr_xRm2Nxo',
  authDomain: 'gpa-calculator-50a1f.firebaseapp.com',
  projectId: 'gpa-calculator-50a1f',
  storageBucket: 'gpa-calculator-50a1f.appspot.com',
  messagingSenderId: '35130224446',
  appId: '1:35130224446:web:967203592969e2aab3466f',
  measurementId: 'G-B8161CFCTM',
};

let app = null;
let auth = null;
let db = null;
let currentUser = null;
let pushTimer = null;
let applyingRemote = false;
const statusListeners = new Set();
let hooks = { onUser: () => {}, onStatus: () => {}, resolveConflict: async () => 'merge' };

export function available() {
  return typeof window.firebase !== 'undefined' && !!window.firebase.auth;
}

export function user() { return currentUser; }

function setStatus(s) { hooks.onStatus(s); for (const fn of statusListeners) fn(s); }
export function onStatus(fn) { statusListeners.add(fn); }

export function init(h) {
  hooks = { ...hooks, ...h };
  if (!available()) { console.warn('Firebase SDK not loaded'); return; }
  try {
    app = window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(firebaseConfig);
    auth = window.firebase.auth();
    db = window.firebase.firestore();
    try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch { /* ignore */ }
  } catch (e) { console.error(e); return; }

  auth.onAuthStateChanged(async (u) => {
    currentUser = u;
    hooks.onUser(u);
    if (u) await pullOnLogin(u);
  });

  // أي تغيير محلي → دفع للسحابة بعد مهلة قصيرة
  subscribe((s, reason) => {
    if (!currentUser || applyingRemote) return;
    if (reason === 'semester:active' || reason.startsWith('setting:lang') || reason.startsWith('setting:theme')) return;
    schedulePush();
  });
}

function docRef(u) { return db.collection('results').doc(u.uid); }

async function pullOnLogin(u) {
  setStatus('syncing');
  try {
    const snap = await docRef(u).get();
    const data = snap.exists ? snap.data() : {};
    let remote = null;
    if (data.v2 && typeof data.v2 === 'object') {
      remote = sanitize(typeof data.v2 === 'string' ? JSON.parse(data.v2) : data.v2);
    } else if (Array.isArray(data.allResults) && data.allResults.length) {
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
    // نحافظ على تفضيلات الجهاز (اللغة/المظهر)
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
    await docRef(currentUser).set({ uid: currentUser.uid, email: currentUser.email || null, v2, v2UpdatedAt: Date.now() }, { merge: true });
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
