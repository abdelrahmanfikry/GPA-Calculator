// Service worker: يخزّن ملفات الموقع عشان يشتغل بدون إنترنت.
// غيّر رقم النسخة مع كل نشر عشان الكاش يتجدد.
const VERSION = 'gpa-v2.2.0';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/store.js',
  './js/gpa.js',
  './js/scales.js',
  './js/i18n.js',
  './js/cloud.js',
  './js/export.js',
  './js/assistant.js',
  './js/insights.js',
  './js/tools.js',
  './js/share.js',
  './js/schedule.js',
  './js/plan.js',
  './js/export-more.js',
  './css/features.css',
  './manifest.webmanifest',
  './icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== VERSION + '-ext').map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // ملفات الموقع: من الكاش أولاً ثم الشبكة (وتحديث الكاش في الخلفية)
  if (url.origin === location.origin) {
    e.respondWith(
      caches.match(req).then(cached => {
        const network = fetch(req).then(res => {
          if (res && res.ok) caches.open(VERSION).then(c => c.put(req, res.clone()));
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }
  // المكتبات والخطوط: الشبكة أولاً مع كاش احتياطي
  if (/cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com|gstatic\.com\/firebasejs/.test(url.host + url.pathname)) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.ok) caches.open(VERSION + '-ext').then(c => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
