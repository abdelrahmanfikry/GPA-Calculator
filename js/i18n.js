// الترجمة: عربي / إنجليزي. المفاتيح ثابتة، والنصوص هنا بس.
export const STRINGS = {
  ar: {
    dir: 'rtl',
    appName: 'حاسبة المعدل',
    tagline: 'احسب معدلك الفصلي والتراكمي، خطّط لهدفك، واحفظ سجلك',
    nav: { calc: 'الحاسبة', semesters: 'الفصول', planner: 'المخطِّط', report: 'التقرير', settings: 'الإعدادات' },
    login: 'دخول', logout: 'خروج', guest: 'زائر',
    theme: 'المظهر', lang: 'اللغة',
    semester: 'الفصل', semesters: 'الفصول', newSemester: 'فصل جديد',
    semesterNamePh: 'اسم الفصل (مثال: الترم الأول 2025)',
    defaultSemesterName: 'الفصل {n}',
    addCourse: 'إضافة مادة', addCourses: 'أضف أول مادة لتبدأ الحساب',
    course: 'المادة', courseNamePh: 'اسم المادة',
    grade: 'الدرجة', gradePointsPh: 'مثال 3.75', credits: 'الساعات', creditsShort: 'س',
    score: 'الدرجة', outOf: 'من', total: 'الإجمالي',
    mode: { letter: 'رمز (A, B+)', numeric: 'نقاط (3.75)', raw: 'درجة خام (85/100)' },
    modeShort: { letter: 'رمز', numeric: 'نقاط', raw: 'خام' },
    remove: 'حذف', duplicate: 'تكرار', rename: 'إعادة تسمية', edit: 'تعديل',
    clearSemester: 'مسح مواد الفصل', deleteSemester: 'حذف الفصل',
    confirmDeleteSemester: 'هل تريد حذف هذا الفصل بكل مواده؟',
    confirmClear: 'هل تريد مسح كل مواد هذا الفصل؟',
    confirmDeleteCourse: 'حذف هذه المادة؟',
    semesterGPA: 'معدل الفصل', cumulativeGPA: 'المعدل التراكمي', cgpaShort: 'التراكمي',
    percentage: 'النسبة', totalCredits: 'إجمالي الساعات', coursesCount: 'عدد المواد',
    qualityPoints: 'نقاط الجودة',
    invalidRows: '{n} مادة ناقصة البيانات ومستبعدة من الحساب',
    standingLabel: 'التقدير',
    standing: { excellent: 'ممتاز', veryGood: 'جيد جداً', good: 'جيد', pass: 'مقبول', fail: 'ضعيف' },
    standingMsg: {
      excellent: 'أداء رائع، استمر!',
      veryGood: 'ممتاز، خطوة صغيرة وتوصل للقمة.',
      good: 'أداء جيد، ركّز على المواد ذات الساعات الأعلى.',
      pass: 'ناجح، لكن هناك مساحة للتحسين.',
      fail: 'المعدل منخفض، راجع خطة دراستك واطلب الدعم الأكاديمي.',
      none: 'أضف موادك لعرض المعدل',
    },
    trend: 'مسار المعدل', trendSem: 'معدل الفصل', trendCum: 'التراكمي',
    noSemesters: 'لا توجد فصول بعد',
    // المخطِّط
    plannerTitle: 'مخطِّط الهدف',
    plannerIntro: 'حدّد المعدل التراكمي اللي عايز توصله، وهنقولك محتاج إيه.',
    targetGPA: 'المعدل المستهدف', plannedCredits: 'ساعات الفصل القادم',
    requiredGPA: 'المعدل المطلوب في الفصل القادم',
    plannerImpossible: 'الهدف غير ممكن في فصل واحد بهذه الساعات (المطلوب أعلى من {max}). جرّب زيادة الساعات أو توزيع الهدف على أكثر من فصل.',
    plannerAchieved: 'مبروك، معدلك الحالي يحقق الهدف بالفعل.',
    plannerNeed: 'تحتاج معدل {gpa} على الأقل في الفصل القادم.',
    plannerNoData: 'أضف موادك أولاً حتى يظهر المعدل الحالي.',
    plannerCreditsNeeded: 'لو حصلت على {assumed} كل فصل، تحتاج حوالي {credits} ساعة إضافية للوصول إلى الهدف.',
    plannerCreditsImpossible: 'لا يمكن الوصول للهدف بمعدل {assumed} لأنه أقل من أو يساوي الهدف.',
    assumedGPA: 'المعدل المتوقع لكل فصل قادم',
    retakeTitle: 'محاكاة إعادة مادة',
    retakeIntro: 'اختر مادة من سجلك وجرّب درجة جديدة لتشوف أثرها على التراكمي.',
    retakeCourse: 'المادة', retakeNewGrade: 'الدرجة الجديدة', retakeResult: 'المعدل التراكمي بعد الإعادة',
    retakeNoCourses: 'لا توجد مواد برموز درجات لتجربتها.',
    // التقرير
    reportTitle: 'التقرير الأكاديمي', printPdf: 'حفظ PDF / طباعة', exportCsv: 'تصدير CSV',
    exportJson: 'نسخة احتياطية (JSON)', importJson: 'استيراد نسخة', shareLink: 'رابط مشاركة',
    linkCopied: 'تم نسخ الرابط', generatedOn: 'تاريخ الإصدار', student: 'الطالب',
    importConfirm: 'الاستيراد سيستبدل بياناتك الحالية. هل تريد المتابعة؟',
    importOk: 'تم الاستيراد بنجاح', importBad: 'الملف غير صالح',
    sharedLoaded: 'تم تحميل بيانات من رابط مشاركة. احفظها أو تجاهلها.',
    keepShared: 'اعتمد البيانات', discardShared: 'تجاهل',
    // الإعدادات
    scaleTitle: 'سلم الدرجات', scalePreset: 'سلم جاهز',
    presets: { egypt4: 'المصري (4.0) — A+ ‎4.00, A ‎3.75', us4: 'الأمريكي (4.0) — A ‎4.0, A- ‎3.7', gulf5: 'الخليجي (5.0)', custom: 'مخصص' },
    scaleGrade: 'الرمز', scalePoints: 'النقاط', scaleMin: 'أقل نسبة %',
    addGrade: 'إضافة درجة', saveScale: 'حفظ السلم', restoreDefault: 'الافتراضي',
    scaleSaved: 'تم حفظ سلم الدرجات', scaleBad: 'السلم يجب أن يحتوي على درجة واحدة على الأقل',
    rawMethod: 'تحويل الدرجة الخام', rawMethods: { thresholds: 'حسب حدود السلم (النسبة → الرمز)', linear: 'خطّي (النسبة × الحد الأقصى)' },
    studentName: 'اسمك (يظهر في التقرير)', studentNamePh: 'اختياري',
    dataTitle: 'البيانات', clearAll: 'مسح كل البيانات', confirmClearAll: 'سيتم مسح كل الفصول والمواد من هذا الجهاز. متأكد؟',
    cloud: 'الحفظ السحابي', cloudSignedOut: 'سجّل الدخول ليتم حفظ بياناتك في حسابك ومزامنتها بين أجهزتك.',
    cloudSignedIn: 'بياناتك تُحفظ تلقائياً في حسابك.', cloudSyncing: 'جارٍ المزامنة…', cloudSynced: 'تمت المزامنة', cloudError: 'تعذّرت المزامنة',
    // الدخول
    authTitle: 'تسجيل الدخول', authSub: 'احفظ سجلك وافتحه من أي جهاز',
    email: 'البريد الإلكتروني', password: 'كلمة المرور',
    signIn: 'دخول', signUp: 'إنشاء حساب', google: 'الدخول بجوجل', forgot: 'نسيت كلمة المرور؟',
    authErrors: {
      'auth/wrong-password': 'كلمة المرور غير صحيحة',
      'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة',
      'auth/user-not-found': 'لا يوجد حساب بهذا البريد',
      'auth/email-already-in-use': 'هذا البريد مسجّل بالفعل، جرّب الدخول',
      'auth/invalid-email': 'البريد الإلكتروني غير صحيح',
      'auth/weak-password': 'كلمة المرور ضعيفة (6 أحرف على الأقل)',
      'auth/too-many-requests': 'محاولات كثيرة، حاول بعد قليل',
      'auth/network-request-failed': 'مشكلة في الاتصال بالإنترنت',
      'auth/operation-not-allowed': 'طريقة الدخول هذه غير مفعّلة في المشروع',
      'auth/popup-closed-by-user': 'تم إغلاق نافذة الدخول',
      default: 'حدث خطأ، حاول مرة أخرى',
    },
    resetSent: 'تم إرسال رابط إعادة التعيين إلى بريدك', fillEmail: 'اكتب بريدك أولاً', fillBoth: 'اكتب البريد وكلمة المرور',
    welcome: 'أهلاً {name}', signedOut: 'تم تسجيل الخروج',
    mergeTitle: 'وجدنا بيانات في حسابك', mergeText: 'لديك بيانات على هذا الجهاز وبيانات محفوظة في حسابك. ماذا تريد؟',
    mergeCloud: 'استخدم بيانات الحساب', mergeLocal: 'استخدم بيانات الجهاز', mergeBoth: 'ادمج الاثنين',
    // المساعد
    assistant: 'المساعد', assistantHello: 'أهلاً! اسألني عن معدلك، أو إزاي توصل لهدف معين، أو إزاي تستخدم الموقع.',
    assistantPh: 'اكتب سؤالك…', send: 'إرسال',
    quick: ['معدلي كام؟', 'محتاج إيه عشان أوصل 3.5؟', 'إزاي أحفظ نتائجي؟', 'إيه معنى الساعات المعتمدة؟'],
    // عام
    save: 'حفظ', cancel: 'إلغاء', close: 'إغلاق', confirm: 'تأكيد', ok: 'تمام', yes: 'نعم', no: 'لا',
    saved: 'تم الحفظ', copied: 'تم النسخ', offlineReady: 'الموقع يعمل الآن بدون إنترنت',
    updated: 'تحديث جديد متاح — أعد تحميل الصفحة', undo: 'تراجع', deleted: 'تم الحذف',
    keyboard: 'اختصارات: Ctrl+Enter مادة جديدة · Ctrl+S حفظ · Ctrl+P طباعة',
    footer: 'صُنع بحب لطلاب الجامعات',
    date: 'التاريخ', name: 'الاسم', actions: 'إجراءات',
  },
  en: {
    dir: 'ltr',
    appName: 'GPA Calculator',
    tagline: 'Compute your semester and cumulative GPA, plan your target, keep your record',
    nav: { calc: 'Calculator', semesters: 'Semesters', planner: 'Planner', report: 'Report', settings: 'Settings' },
    login: 'Login', logout: 'Logout', guest: 'Guest',
    theme: 'Theme', lang: 'Language',
    semester: 'Semester', semesters: 'Semesters', newSemester: 'New semester',
    semesterNamePh: 'Semester name (e.g. Fall 2025)',
    defaultSemesterName: 'Semester {n}',
    addCourse: 'Add course', addCourses: 'Add your first course to start',
    course: 'Course', courseNamePh: 'Course name',
    grade: 'Grade', gradePointsPh: 'e.g. 3.75', credits: 'Credits', creditsShort: 'cr',
    score: 'Score', outOf: 'of', total: 'Total',
    mode: { letter: 'Letter (A, B+)', numeric: 'Points (3.75)', raw: 'Raw score (85/100)' },
    modeShort: { letter: 'Letter', numeric: 'Points', raw: 'Raw' },
    remove: 'Delete', duplicate: 'Duplicate', rename: 'Rename', edit: 'Edit',
    clearSemester: 'Clear courses', deleteSemester: 'Delete semester',
    confirmDeleteSemester: 'Delete this semester and all its courses?',
    confirmClear: 'Clear all courses in this semester?',
    confirmDeleteCourse: 'Delete this course?',
    semesterGPA: 'Semester GPA', cumulativeGPA: 'Cumulative GPA', cgpaShort: 'CGPA',
    percentage: 'Percentage', totalCredits: 'Total credits', coursesCount: 'Courses',
    qualityPoints: 'Quality points',
    invalidRows: '{n} course(s) have missing data and are excluded',
    standingLabel: 'Standing',
    standing: { excellent: 'Excellent', veryGood: 'Very good', good: 'Good', pass: 'Pass', fail: 'Fail' },
    standingMsg: {
      excellent: 'Outstanding work, keep it up!',
      veryGood: 'Great, you are one step from the top.',
      good: 'Good work. Focus on high-credit courses.',
      pass: 'Passing, but there is room to improve.',
      fail: 'Low GPA. Review your study plan and seek academic support.',
      none: 'Add courses to see your GPA',
    },
    trend: 'GPA trend', trendSem: 'Semester GPA', trendCum: 'Cumulative',
    noSemesters: 'No semesters yet',
    plannerTitle: 'Target planner',
    plannerIntro: 'Set the cumulative GPA you want and we will tell you what it takes.',
    targetGPA: 'Target GPA', plannedCredits: 'Next semester credits',
    requiredGPA: 'Required GPA next semester',
    plannerImpossible: 'Not reachable in one semester with these credits (needs more than {max}). Add credits or spread the goal over more semesters.',
    plannerAchieved: 'Congratulations, your current GPA already meets the target.',
    plannerNeed: 'You need at least {gpa} next semester.',
    plannerNoData: 'Add your courses first so we know your current GPA.',
    plannerCreditsNeeded: 'Earning {assumed} each semester, you need about {credits} more credits to reach the target.',
    plannerCreditsImpossible: 'Unreachable with {assumed} since it is not above the target.',
    assumedGPA: 'Expected GPA per future semester',
    retakeTitle: 'Retake simulator',
    retakeIntro: 'Pick a course from your record and try a new grade to see the effect on your CGPA.',
    retakeCourse: 'Course', retakeNewGrade: 'New grade', retakeResult: 'CGPA after retake',
    retakeNoCourses: 'No letter-graded courses to simulate.',
    reportTitle: 'Academic report', printPdf: 'Save PDF / Print', exportCsv: 'Export CSV',
    exportJson: 'Backup (JSON)', importJson: 'Import backup', shareLink: 'Share link',
    linkCopied: 'Link copied', generatedOn: 'Generated on', student: 'Student',
    importConfirm: 'Importing will replace your current data. Continue?',
    importOk: 'Imported successfully', importBad: 'Invalid file',
    sharedLoaded: 'Loaded data from a share link. Keep it or discard it.',
    keepShared: 'Keep data', discardShared: 'Discard',
    scaleTitle: 'Grade scale', scalePreset: 'Preset',
    presets: { egypt4: 'Egyptian (4.0) — A+ 4.00, A 3.75', us4: 'US (4.0) — A 4.0, A- 3.7', gulf5: 'Gulf (5.0)', custom: 'Custom' },
    scaleGrade: 'Letter', scalePoints: 'Points', scaleMin: 'Min %',
    addGrade: 'Add grade', saveScale: 'Save scale', restoreDefault: 'Default',
    scaleSaved: 'Grade scale saved', scaleBad: 'The scale needs at least one grade',
    rawMethod: 'Raw score conversion', rawMethods: { thresholds: 'By scale thresholds (percent → letter)', linear: 'Linear (percent × max)' },
    studentName: 'Your name (shown on the report)', studentNamePh: 'Optional',
    dataTitle: 'Data', clearAll: 'Clear all data', confirmClearAll: 'All semesters and courses on this device will be erased. Sure?',
    cloud: 'Cloud save', cloudSignedOut: 'Sign in to save your data to your account and sync across devices.',
    cloudSignedIn: 'Your data is saved to your account automatically.', cloudSyncing: 'Syncing…', cloudSynced: 'Synced', cloudError: 'Sync failed',
    authTitle: 'Sign in', authSub: 'Keep your record and open it anywhere',
    email: 'Email', password: 'Password',
    signIn: 'Sign in', signUp: 'Create account', google: 'Continue with Google', forgot: 'Forgot password?',
    authErrors: {
      'auth/wrong-password': 'Wrong password',
      'auth/invalid-credential': 'Wrong email or password',
      'auth/user-not-found': 'No account with this email',
      'auth/email-already-in-use': 'Email already registered, try signing in',
      'auth/invalid-email': 'Invalid email',
      'auth/weak-password': 'Weak password (at least 6 characters)',
      'auth/too-many-requests': 'Too many attempts, try again later',
      'auth/network-request-failed': 'Network problem',
      'auth/operation-not-allowed': 'This sign-in method is not enabled for the project',
      'auth/popup-closed-by-user': 'Sign-in window was closed',
      default: 'Something went wrong, try again',
    },
    resetSent: 'Reset link sent to your email', fillEmail: 'Enter your email first', fillBoth: 'Enter email and password',
    welcome: 'Welcome {name}', signedOut: 'Signed out',
    mergeTitle: 'We found data in your account', mergeText: 'You have data on this device and data saved in your account. What do you want?',
    mergeCloud: 'Use account data', mergeLocal: 'Use device data', mergeBoth: 'Merge both',
    assistant: 'Assistant', assistantHello: 'Hi! Ask me about your GPA, how to reach a target, or how to use the site.',
    assistantPh: 'Type your question…', send: 'Send',
    quick: ['What is my GPA?', 'What do I need to reach 3.5?', 'How do I save my results?', 'What are credit hours?'],
    save: 'Save', cancel: 'Cancel', close: 'Close', confirm: 'Confirm', ok: 'OK', yes: 'Yes', no: 'No',
    saved: 'Saved', copied: 'Copied', offlineReady: 'The app now works offline',
    updated: 'New version available — reload the page', undo: 'Undo', deleted: 'Deleted',
    keyboard: 'Shortcuts: Ctrl+Enter new course · Ctrl+S save · Ctrl+P print',
    footer: 'Made with care for university students',
    date: 'Date', name: 'Name', actions: 'Actions',
  },
};

let current = 'ar';

export function setLang(lang) {
  current = STRINGS[lang] ? lang : 'ar';
  document.documentElement.lang = current;
  document.documentElement.dir = STRINGS[current].dir;
}

export function getLang() { return current; }

/** t('nav.calc') أو t('welcome', { name }) */
export function t(path, vars) {
  const parts = path.split('.');
  let node = STRINGS[current];
  for (const p of parts) {
    node = node && node[p];
    if (node == null) break;
  }
  if (node == null) {
    node = STRINGS.en;
    for (const p of parts) node = node && node[p];
  }
  if (node == null) return path;
  if (typeof node !== 'string') return node;
  if (!vars) return node;
  return node.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? vars[k] : `{${k}}`));
}

/** يترجم كل العناصر اللي عليها data-i18n / data-i18n-ph / data-i18n-title */
export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', t(el.dataset.i18nTitle)); });
}

export function formatDate(ts) {
  try {
    return new Date(ts).toLocaleDateString(current === 'ar' ? 'ar-EG' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return ''; }
}
