// المساعد: بيفهم أسئلة عن معدلك الفعلي وبيجاوب بأرقامك، بدون أي خدمة خارجية.
import { state, activeSemester } from './store.js';
import { cumulativeStats, semesterStats, requiredGPA, standing, fmt, percentOf, worstCourses, trend } from './gpa.js';
import { getLang } from './i18n.js';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function normalizeDigits(s) {
  return s.replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)));
}

function numbersIn(text) {
  return (normalizeDigits(text).match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

const ST_AR = { excellent: 'ممتاز', veryGood: 'جيد جداً', good: 'جيد', pass: 'مقبول', fail: 'ضعيف' };
const ST_EN = { excellent: 'Excellent', veryGood: 'Very good', good: 'Good', pass: 'Pass', fail: 'Fail' };

const RULES = [
  {
    // أعيد إيه؟
    test: /(إعادة|اعادة|retake|repeat|أعيد|اعيد|أرفع معدلي|ارفع معدلي|improve)/i,
    not: /(عشان أوصل|عشان اوصل|to reach)/i,
    reply: ({ lang, cum, max }) => {
      const worst = worstCourses(state.semesters, state.scale, state.rawMethod, cum, 3);
      if (!worst.length) return lang === 'ar' ? 'مفيش مواد تحت متوسطك تستاهل الإعادة. لو عايز تجرّب سيناريو، افتح «المخطِّط» → محاكاة إعادة مادة.' : 'No courses below your average worth retaking. To try a scenario, open Planner → Retake simulator.';
      const label = (w) => w.course.grade || `${w.course.rawScore}/${w.course.rawTotal}`;
      const list = worst.map(w => (lang === 'ar'
        ? `«${w.course.name || '—'}» (${label(w)}، ${w.credits} ساعة): لو أعدتها بـ ${max} يبقى التراكمي ${fmt(w.ifRetaken)} (+${fmt(w.gain)})`
        : `"${w.course.name || '—'}" (${label(w)}, ${w.credits} cr): retaking at ${max} gives CGPA ${fmt(w.ifRetaken)} (+${fmt(w.gain)})`));
      return (lang === 'ar' ? 'أكثر المواد تأثيراً على تراكميك:\n• ' : 'Courses hurting your CGPA most:\n• ') + list.join('\n• ');
    },
  },
  {
    // معدلي كام / what is my gpa
    test: /(معدل(ي|ى)|التراكمي|gpa|cgpa|average)/i,
    not: /(محتاج|عشان|اوصل|أوصل|need|reach|target|هدف|لو)/i,
    reply: ({ cum, sem, semStats, lang, max }) => {
      if (cum.gpa == null) return lang === 'ar' ? 'لسه مفيش مواد مكتملة. أضف موادك من صفحة الحاسبة وهقولك معدلك فوراً.' : 'No completed courses yet. Add courses in the calculator and I will tell you your GPA.';
      const st = standing(cum.gpa, max);
      const tr = trend(cum.perSemester);
      if (lang === 'ar') {
        let r = `معدلك التراكمي ${fmt(cum.gpa)} من ${max} (${fmt(percentOf(cum.gpa, max), 1)}%) — تقدير ${ST_AR[st]}، على ${cum.credits} ساعة.`;
        if (sem && semStats.gpa != null) r += ` ومعدل «${sem.name}» ${fmt(semStats.gpa)}.`;
        if (tr && tr.direction !== 'flat') r += tr.direction === 'up' ? ' الاتجاه العام في تحسّن 📈' : ' الاتجاه العام في تراجع، خد بالك 📉';
        return r;
      }
      let r = `Your cumulative GPA is ${fmt(cum.gpa)} out of ${max} (${fmt(percentOf(cum.gpa, max), 1)}%) — ${ST_EN[st]}, over ${cum.credits} credits.`;
      if (sem && semStats.gpa != null) r += ` "${sem.name}" GPA is ${fmt(semStats.gpa)}.`;
      if (tr && tr.direction !== 'flat') r += tr.direction === 'up' ? ' Overall trend: improving 📈' : ' Overall trend: declining, watch out 📉';
      return r;
    },
  },
  {
    // محتاج إيه عشان أوصل 3.5 / what do I need to reach 3.5
    test: /(محتاج|عشان|اوصل|أوصل|need|reach|target|هدف|raise)/i,
    not: /(فاينل|final|ميدترم|midterm|درجة المادة|course grade)/i,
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
    test: /(تخرج|graduat|باقي كام|remaining)/i,
    reply: ({ lang, cum }) => {
      if (!state.degreeCredits) return lang === 'ar' ? 'حدّد ساعات التخرج المطلوبة من «الإعدادات» → البرنامج الأكاديمي، وهقولك باقي كام.' : 'Set the credits required to graduate in Settings → Academic program and I will tell you what is left.';
      const rem = Math.max(0, state.degreeCredits - cum.earned);
      const avg = cum.perSemester.length ? cum.attempted / cum.perSemester.length : 15;
      return lang === 'ar' ? `أكملت ${cum.earned} من ${state.degreeCredits} ساعة (${fmt((cum.earned / state.degreeCredits) * 100, 0)}%). باقي ${rem} ساعة ≈ ${Math.ceil(rem / (avg || 15))} فصل بمعدلك الحالي للساعات.` : `You completed ${cum.earned} of ${state.degreeCredits} credits (${fmt((cum.earned / state.degreeCredits) * 100, 0)}%). ${rem} credits left ≈ ${Math.ceil(rem / (avg || 15))} semester(s) at your current pace.`;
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
    test: /(pdf|طباع|اطبع|print|تقرير|report|تصدير|export|csv|صورة|image)/i,
    reply: ({ lang }) => lang === 'ar'
      ? 'من صفحة «التقرير» تقدر تحفظ PDF (بيدعم العربي بالكامل)، أو تشارك معدلك كصورة، أو تصدّر CSV لإكسل، أو تاخد نسخة احتياطية JSON، أو تعمل رابط مشاركة.'
      : 'From the Report page you can save a PDF (full Arabic support), share your GPA as an image, export CSV for Excel, take a JSON backup, or create a share link.',
  },
  {
    test: /(فاينل|final|ميدترم|midterm|درجة المادة|course grade|محتاج كام في)/i,
    reply: ({ lang }) => lang === 'ar'
      ? 'افتح «الأدوات» → حاسبة درجة المادة: اكتب أوزان أجزاء المادة ودرجاتك، وهتعرف محتاج كام في الفاينل لكل تقدير.'
      : 'Open Tools → Course grade calculator: enter the component weights and your scores to see what you need on the final for each grade.',
  },
  {
    test: /(سلم|scale|رمز|letter|A\+|تحويل|نسبة|percent|convert)/i,
    reply: ({ lang, max }) => lang === 'ar'
      ? `سلم الدرجات الحالي من ${max}. تقدر تغيّره من «الإعدادات»: جاهز (مصري، أمريكي، خليجي) أو مخصص. وفي «الأدوات» محوّل بين 4.0 و5.0 والنسبة المئوية.`
      : `Your current scale is out of ${max}. Change it in Settings: presets (Egyptian, US, Gulf) or custom. Tools has a converter between 4.0, 5.0 and percentage.`,
  },
  {
    test: /(دارك|ليلي|dark|light|theme|لغة|language|english|عربي)/i,
    reply: ({ lang }) => lang === 'ar' ? 'أزرار المظهر واللغة في أعلى الصفحة. الاختيار بيتحفظ على جهازك.' : 'Theme and language buttons are at the top of the page. Your choice is remembered on this device.',
  },
  {
    test: /(ازيك|إزيك|كيف|hello|hi|هاي|مرحبا|أهلا|اهلا|السلام)/i,
    reply: ({ lang }) => lang === 'ar' ? 'أهلاً بيك! اسألني «معدلي كام؟» أو «محتاج إيه عشان أوصل 3.7؟» أو «أعيد إيه؟» أو أي حاجة عن الموقع.' : 'Hello! Ask me "What is my GPA?", "What do I need to reach 3.7?", "What should I retake?" or anything about the site.',
  },
  {
    test: /(نكتة|joke|ضحك)/i,
    reply: ({ lang }) => lang === 'ar' ? 'طالب سأل الدكتور: الامتحان هيبقى صعب؟ قال له: لا، الصعب إنك تعدّيه 😄' : 'Why did the student eat his homework? Because the teacher said it was a piece of cake 😄',
  },
];

export function answer(text) {
  const lang = getLang();
  const cum = cumulativeStats(state.semesters, state.scale, state.rawMethod, state.retakePolicy);
  const sem = activeSemester();
  const semStats = sem ? semesterStats(sem, state.scale, state.rawMethod) : { gpa: null };
  const ctx = { cum, sem, semStats, lang, max: state.scale.max, text, signedIn: !!(window.firebase && window.firebase.auth && window.firebase.auth().currentUser) };
  for (const rule of RULES) {
    if (rule.test.test(text) && !(rule.not && rule.not.test(text))) return rule.reply(ctx);
  }
  return lang === 'ar'
    ? 'مش متأكد إني فهمت. جرّب: «معدلي كام؟»، «محتاج إيه عشان أوصل 3.5؟»، «أعيد إيه؟»، «باقي كام للتخرج؟»، «إزاي أحفظ نتائجي؟».'
    : 'Not sure I got that. Try: "What is my GPA?", "What do I need to reach 3.5?", "What should I retake?", "How much is left to graduate?", "How do I save?".';
}
