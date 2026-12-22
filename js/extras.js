// مزايا إضافية بمفاتيح في «الإعدادات ← مزايا إضافية»:
// عدّاد الامتحانات في الصفحة الرئيسية، وضع الخصوصية (إخفاء أرقام المعدل)، وخيارات تنبيهات المهام (قبلها بكام يوم / من الساعة كام).
import * as S from './store.js';
import { getLang, formatDate } from './i18n.js';
import { escapeHtml } from './export.js';
import { upcomingExams } from './gpa.js';

const $ = (id) => document.getElementById(id);
const TX = {
  ar: {
    title: 'مزايا إضافية', countdown: 'عدّاد الامتحانات في الصفحة الرئيسية', countdownHint: 'أقرب 3 امتحانات وباقي عليها كام يوم (من مهام نوعها «امتحان»)',
    quizzes: 'العدّاد يشمل الكويزات كمان', privacy: 'وضع الخصوصية: اخفي أرقام المعدل', privacyHint: 'الأرقام تبقى مغبّشة لحد ما تقف عليها أو تدوس — مفيد وانت بتورّي الشاشة لحد',
    lead: 'نبّهني بالمهام قبل موعدها بـ', lead0: 'يوم الموعد بس', lead1: 'يوم (النهارده وبكرة)', leadN: '{n} أيام', lead7: 'أسبوع',
    time: 'التنبيه يطلع من الساعة', timeHint: 'سيبه فاضي = أول ما تفتح التطبيق. التنبيهات نفسها بتتفعّل من صفحة «الجدول».',
    exams: 'الامتحانات الجاية', today: 'النهارده!', tomorrow: 'بكرة', inDays: 'باقي {n} يوم', privacyBtn: 'إخفاء/إظهار أرقام المعدل', quiz: 'كويز',
  },
  en: {
    title: 'Extras', countdown: 'Exam countdown on the home page', countdownHint: 'The next 3 exams and the days left (tasks of type “Exam”)',
    quizzes: 'Include quizzes in the countdown', privacy: 'Privacy mode: hide GPA numbers', privacyHint: 'Numbers stay blurred until you hover or press — handy when showing your screen',
    lead: 'Remind me about tasks', lead0: 'On the due day only', lead1: '1 day before (today & tomorrow)', leadN: '{n} days before', lead7: 'A week before',
    time: 'Send reminders from', timeHint: 'Leave empty = as soon as you open the app. Turn the reminders themselves on from the Schedule page.',
    exams: 'Upcoming exams', today: 'Today!', tomorrow: 'Tomorrow', inDays: '{n} days left', privacyBtn: 'Hide/show GPA numbers', quiz: 'Quiz',
  },
};
const tx = (k, vars) => { const s = (TX[getLang()] || TX.ar)[k] || TX.ar[k] || k; return vars ? s.replace(/\{(\w+)\}/g, (_, v) => vars[v]) : s; };

function allTasks() { return (S.state.semesters || []).flatMap(s => s.tasks || []); }

/** عدّاد الامتحانات في الصفحة الرئيسية */
export function renderCountdown() {
  const box = $('examCountdown'); if (!box) return;
  const list = S.state.examCountdown ? upcomingExams(allTasks(), new Date(), { limit: 3, quizzes: S.state.countQuizzes }) : [];
  box.hidden = !list.length;
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="degree-head"><span>${tx('exams')}</span></div><ul class="countdown">` + list.map(x => {
    const when = x.days === 0 ? tx('today') : x.days === 1 ? tx('tomorrow') : tx('inDays', { n: x.days });
    return `<li class="${x.days <= 1 ? 'soon' : x.days <= 7 ? 'near' : ''}"><span>${escapeHtml(x.title)}${x.type === 'quiz' ? ` <small>(${tx('quiz')})</small>` : ''}</span><b>${when}</b><small>${formatDate(x.due + 'T00:00:00')}</small></li>`;
  }).join('') + '</ul>';
}

function applyPrivacy() {
  document.body.classList.toggle('privacy', !!S.state.privacy);
  const b = $('privacyBtn'); if (b) { b.setAttribute('aria-pressed', String(!!S.state.privacy)); b.title = tx('privacyBtn'); b.setAttribute('aria-label', tx('privacyBtn')); b.innerHTML = `<svg class="ic"><use href="#${S.state.privacy ? 'i-eyeoff' : 'i-eye'}"/></svg>`; }
}

/** لوحة «مزايا إضافية» في الإعدادات (نصوصها بتتبع لغة التطبيق) */
export function renderExtrasPanel() {
  const p = $('extrasPanel'); if (!p) return;
  const st = S.state, lead = Number(st.notifyLead);
  const active = document.activeElement && p.contains(document.activeElement) ? document.activeElement.id : '';
  p.innerHTML = `<h2>${tx('title')}</h2>
    <label class="switch"><input type="checkbox" id="exCountdown" ${st.examCountdown ? 'checked' : ''}><span>${tx('countdown')}</span></label>
    <p class="muted small">${tx('countdownHint')}</p>
    <label class="switch"><input type="checkbox" id="exQuizzes" ${st.countQuizzes ? 'checked' : ''} ${st.examCountdown ? '' : 'disabled'}><span>${tx('quizzes')}</span></label>
    <label class="switch"><input type="checkbox" id="exPrivacy" ${st.privacy ? 'checked' : ''}><span>${tx('privacy')}</span></label>
    <p class="muted small">${tx('privacyHint')}</p>
    <label class="field"><span>${tx('lead')}</span><select id="exLead">${[0, 1, 2, 3, 7].map(n => `<option value="${n}" ${lead === n ? 'selected' : ''}>${n === 0 ? tx('lead0') : n === 1 ? tx('lead1') : n === 7 ? tx('lead7') : tx('leadN', { n })}</option>`).join('')}</select></label>
    <label class="field"><span>${tx('time')}</span><input type="time" id="exTime" value="${escapeHtml(st.notifyTime || '')}"></label>
    <p class="muted small">${tx('timeHint')}</p>`;
  $('exCountdown').onchange = (e) => S.setSetting('examCountdown', e.target.checked);
  $('exQuizzes').onchange = (e) => S.setSetting('countQuizzes', e.target.checked);
  $('exPrivacy').onchange = (e) => S.setSetting('privacy', e.target.checked);
  $('exLead').onchange = (e) => S.setSetting('notifyLead', Number(e.target.value));
  $('exTime').onchange = (e) => S.setSetting('notifyTime', /^\d\d:\d\d$/.test(e.target.value) ? e.target.value : '');
  if (active && $(active)) $(active).focus();
}

export function renderExtras() { renderCountdown(); applyPrivacy(); renderExtrasPanel(); }

export function initExtras() {
  const pb = $('privacyBtn'); if (pb) pb.onclick = () => S.setSetting('privacy', !S.state.privacy);
  S.subscribe(() => renderExtras());
  const lb = $('langBtn'); if (lb) lb.addEventListener('click', () => setTimeout(renderExtras, 60));
  renderExtras();
}
