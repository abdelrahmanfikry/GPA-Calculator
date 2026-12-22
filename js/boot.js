// المظهر واللغة قبل أول رسم للصفحة (ملف لوحده علشان الـCSP يمنع أي سكريبت مكتوب جوه الصفحة)
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('gpa.v2') || '{}');
    var th = s.theme || 'auto';
    if (th === 'auto') th = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', th);
    if (s.lang === 'en') { document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr'; }
  } catch (e) {}
})();
