// Service worker: يخزّن ملفات الموقع عشان يشتغل بدون إنترنت.
// غيّر رقم النسخة مع كل نشر عشان الكاش يتجدد.
const VERSION = 'gpa-v3.0.1';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/boot.js',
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
  './js/extras.js',
  './js/skyline.js',
  './css/features.css',
  './vendor/chart.umd.js',
  './manifest.webmanifest',
  './icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('gpa-v') && k !== VERSION && k !== VERSION + '-ext').map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // ملفات الموقع: من الكاش أولاً ثم الشبكة (وتحديث الكاش في الخلفية)
  if (url.origin === location.origin) {
    e.respondWith(
      caches.open(VERSION).then(c => c.match(req, { ignoreSearch: true })).then(cached => {
        const network = fetch(req).then(res => {
          if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }   // النسخ قبل ما الصفحة تقرا الرد
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }
  // المكتبات والخطوط: الشبكة أولاً مع كاش احتياطي
  if (/fonts\.(googleapis|gstatic)\.com/.test(url.host + url.pathname)) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(VERSION + '-ext').then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.open(VERSION + '-ext').then(c => c.match(req)).then(m => m || Response.error()))
    );
  }
});
