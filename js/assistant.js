// المساعد: بيفهم أسئلة عن معدلك الفعلي وبيجاوب بأرقامك، بدون أي خدمة خارجية.
import { state, activeSemester } from './store.js';
import { cumulativeStats, semesterStats, requiredGPA, standing, fmt, percentOf } from './gpa.js';
import { getLang } from './i18n.js';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function normalizeDigits(s) {
  return s.replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)));
}

function numbersIn(text) {
  return (normalizeDigits(text).match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

const RULES = [
  {
    // معدلي كام / what is my gpa
    test: /(معدل(ي|ى)|التراكمي|gpa|cgpa|average)/i,
    not: /(محتاج|عشان|اوصل|أوصل|need|reach|target|هدف|لو)/i,
    reply: ({ cum, sem, semStats, lang, max }) => {
      if (cum.gpa == null) return lang === 'ar' ? 'لسه مفيش مواد مكتملة. أضف موادك من صفحة الحاسبة وهقولك معدلك فوراً.' : 'No completed courses yet. Add courses in the calculator and I will tell you your GPA.';
      const st = standing(cum.gpa, max);
      const stAr = { excellent: 'ممتاز', veryGood: 'جيد جداً', good: 'جيد', pass: 'مقبول', fail: 'ضعيف' }[st];
      const stEn = { excellent: 'Excellent', veryGood: 'Very good', good: 'Good', pass: 'Pass', fail: 'Fail' }[st];
      if (lang === 'ar') {
        let r = `معدلك التراكمي ${fmt(cum.gpa)} من ${max} (${fmt(percentOf(cum.gpa, max), 1)}%) — تقدير ${stAr}، على ${cum.credits} ساعة.`;
        if (sem && semStats.gpa != null) r += ` ومعدل «${sem.name}» ${fmt(semStats.gpa)}.`;
        return r;
      }
      let r = `Your cumulative GPA is ${fmt(cum.gpa)} out of ${max} (${fmt(percentOf(cum.gpa, max), 1)}%) — ${stEn}, over ${cum.credits} credits.`;
      if (sem && semStats.gpa != null) r += ` "${sem.name}" GPA is ${fmt(semStats.gpa)}.`;
      return r;
    },
  },
  {
    // محتاج إيه عشان أوصل 3.5 / what do I need to reach 3.5
    test: /(محتاج|عشان|اوصل|أوصل|need|reach|target|هدف|أرفع|ارفع|raise)/i,
    reply: ({ cum, lang, max, text }) => {
      const all = numbersIn(text).filter(n => n > 0);
      const target = all.find(n => n <= max);
      const plannedIn = all.find(n => n !== target && n >= 3 && n <= 60);
      if (!target) return lang === 'ar' ? `قولي الهدف بالرقم، مثال: «محتاج إيه عشان أوصل 3.5؟»` : `Tell me the target number, e.g. "What do I need to reach 3.5?"`;
      if (cum.gpa == null) return lang === 'ar' ? 'أضف موادك الحالية أولاً عشان أعرف نقطة البداية.' : 'Add your current courses first so I know where you start.';
      if (cum.gpa >= target) return lang === 'ar' ? `مبروك، معدلك ${fmt(cum.gpa)} أعلى من ${target} أصلاً. حافظ عليه!` : `Congrats, your GPA ${fmt(cum.gpa)} already exceeds ${target}. Keep it up!`;
      const planned = plannedIn || 15;
      const req = requiredGPA(cum.gpa, cum.credits, target, planned);
      if (req > max) {
        // نحسب كم ساعة بأقصى معدل
        const credits = (cum.credits * (target - cum.gpa)) / (max - target);
        return lang === 'ar'
          ? `للوصول إلى ${target} في فصل واحد بـ ${planned} ساعة تحتاج ${fmt(req)} وده أعلى من ${max}. لو حصلت على ${max} في كل المواد، تحتاج حوالي ${Math.ceil(credits)} ساعة إضافية. افتح «المخطِّط» لتجربة سيناريوهات أخرى.`
          : `Reaching ${target} in one semester of ${planned} credits needs ${fmt(req)}, above ${max}. Even at a perfect ${max}, you need about ${Math.ceil(credits)} more credits. Open the Planner to try other scenarios.`;
      }
      return lang === 'ar'
        ? `لو الفصل الجاي ${planned} ساعة، تحتاج معدل ${fmt(req)} على الأقل فيه عشان توصل ${target}. (اكتب عدد ساعات مختلف بعد الهدف لو عايز، مثال: «أوصل ${target} بـ 18 ساعة»)`
        : `With ${planned} credits next semester you need at least ${fmt(req)} to reach ${target}. (Add a different credit count after the target, e.g. "reach ${target} with 18 credits")`;
    },
  },
  {
    test: /(ساع|credit|hour)/i,
    reply: ({ lang }) => lang === 'ar'
      ? 'الساعات المعتمدة هي وزن المادة في المعدل: مادة 4 ساعات تأثيرها ضعف مادة 2 ساعة. المعدل = مجموع (نقاط الدرجة × الساعات) ÷ مجموع الساعات.'
      : 'Credit hours are the weight of a course: a 4-credit course counts twice a 2-credit one. GPA = Σ(points × credits) ÷ Σ credits.',
  },
  {
    test: /(حفظ|احفظ|save|sync|مزامن|حساب|account|سجل|login|دخول|register|تسجيل)/i,
    reply: ({ lang, signedIn }) => lang === 'ar'
      ? (signedIn ? 'بياناتك بتتحفظ تلقائياً في حسابك مع كل تعديل، ومتاحة على أي جهاز تسجّل منه.' : 'بياناتك محفوظة على هذا الجهاز تلقائياً. اضغط «دخول» أعلى الصفحة لتحفظها في حسابك وتفتحها من أي جهاز.')
      : (signedIn ? 'Your data saves to your account automatically on every change and is available on any device.' : 'Your data is saved on this device automatically. Press "Login" at the top to save it to your account and open it anywhere.'),
  },
  {
    test: /(pdf|طباع|اطبع|print|تقرير|report|تصدير|export|csv)/i,
    reply: ({ lang }) => lang === 'ar'
      ? 'من صفحة «التقرير» تقدر تحفظ PDF (بيدعم العربي بالكامل)، أو تصدّر CSV لإكسل، أو تاخد نسخة احتياطية JSON، أو تعمل رابط مشاركة.'
      : 'From the Report page you can save a PDF (full Arabic support), export CSV for Excel, take a JSON backup, or create a share link.',
  },
  {
    test: /(سلم|scale|رمز|letter|A\+|تحويل|نسبة|percent)/i,
    reply: ({ lang, max }) => lang === 'ar'
      ? `سلم الدرجات الحالي من ${max}. تقدر تغيّره من «الإعدادات»: جاهز (مصري، أمريكي، خليجي) أو مخصص، وتحدد أقل نسبة لكل رمز عشان الدرجات الخام تتحول صح.`
      : `Your current scale is out of ${max}. Change it in Settings: presets (Egyptian, US, Gulf) or custom, with a minimum percent per letter so raw scores convert correctly.`,
  },
  {
    test: /(إعادة|اعادة|retake|repeat|أعيد|اعيد)/i,
    reply: ({ lang }) => lang === 'ar'
      ? 'في «المخطِّط» هناك محاكي إعادة المادة: اختر المادة وجرّب درجة جديدة وشوف التراكمي هيبقى كام.'
      : 'The Planner has a retake simulator: pick a course, try a new grade, and see the new CGPA.',
  },
  {
    test: /(دارك|ليلي|dark|light|theme|لغة|language|english|عربي)/i,
    reply: ({ lang }) => lang === 'ar' ? 'أزرار المظهر واللغة في أعلى الصفحة يمين. الاختيار بيتحفظ على جهازك.' : 'Theme and language buttons are at the top of the page. Your choice is remembered on this device.',
  },
  {
    test: /(ازيك|إزيك|كيف|hello|hi|هاي|مرحبا|أهلا|اهلا|السلام)/i,
    reply: ({ lang }) => lang === 'ar' ? 'أهلاً بيك! اسألني «معدلي كام؟» أو «محتاج إيه عشان أوصل 3.7؟» أو أي حاجة عن الموقع.' : 'Hello! Ask me "What is my GPA?" or "What do I need to reach 3.7?" or anything about the site.',
  },
  {
    test: /(نكتة|joke|ضحك)/i,
    reply: ({ lang }) => lang === 'ar' ? 'طالب سأل الدكتور: الامتحان هيبقى صعب؟ قال له: لا، الصعب إنك تعدّيه 😄' : 'Why did the student eat his homework? Because the teacher said it was a piece of cake 😄',
  },
];

export function answer(text) {
  const lang = getLang();
  const cum = cumulativeStats(state.semesters, state.scale, state.rawMethod);
  const sem = activeSemester();
  const semStats = sem ? semesterStats(sem, state.scale, state.rawMethod) : { gpa: null };
  const ctx = { cum, sem, semStats, lang, max: state.scale.max, text, signedIn: !!(window.firebase && window.firebase.auth && window.firebase.auth().currentUser) };
  for (const rule of RULES) {
    if (rule.test.test(text) && !(rule.not && rule.not.test(text))) return rule.reply(ctx);
  }
  return lang === 'ar'
    ? 'مش متأكد إني فهمت. جرّب: «معدلي كام؟»، «محتاج إيه عشان أوصل 3.5؟»، «إزاي أحفظ نتائجي؟»، «إيه معنى الساعات؟».'
    : 'Not sure I got that. Try: "What is my GPA?", "What do I need to reach 3.5?", "How do I save?", "What are credit hours?".';
}
