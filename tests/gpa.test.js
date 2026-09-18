// اختبارات منطق الحساب — شغّلها بـ: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, presetScale, normalizeScale, scaleFromLegacyPoints } from '../js/scales.js';
import {
  coursePoints, letterForPercent, semesterStats, cumulativeStats, requiredGPA, creditsNeeded,
  retakeEffect, standing, worstCourses, courseGradeCalc, parseBulk, replacedCourseIds,
  probabilityReach, curriculumStatus, planRemaining, groupTasks, scheduleConflicts, trend, convertGPA,
} from '../js/gpa.js';

const scale = presetScale('egypt4');
const L = (grade, credits = 3, extra = {}) => ({ id: extra.id || grade + credits + Math.random(), name: '', mode: 'letter', grade, credits, rawScore: '', rawTotal: 100, ...extra });
const sem = (courses, extra = {}) => ({ id: extra.id || 's' + Math.random(), name: 'S', courses, goal: null, ...extra });

test('letter/numeric/raw points', () => {
  assert.equal(coursePoints(L('A'), scale), 3.75);
  assert.equal(coursePoints({ mode: 'numeric', grade: '3.2' }, scale), 3.2);
  assert.equal(coursePoints({ mode: 'numeric', grade: '4.5' }, scale), null);
  assert.equal(coursePoints({ mode: 'raw', rawScore: 88, rawTotal: 100 }, scale), 3.5); // B+
  assert.equal(coursePoints({ mode: 'raw', rawScore: 88, rawTotal: 100 }, scale, 'linear'), 3.52);
  assert.equal(coursePoints({ mode: 'raw', rawScore: 120, rawTotal: 100 }, scale), null);
  assert.equal(letterForPercent(94.9, scale), 'A');
  assert.equal(letterForPercent(95, scale), 'A+');
});

test('semester GPA is credit-weighted and skips invalid/pf/w', () => {
  const s = sem([L('A', 3), L('B', 4), { mode: 'pf', grade: 'P', credits: 1 }, { mode: 'w', credits: 3 }, { mode: 'numeric', grade: '', credits: 3 }]);
  const st = semesterStats(s, scale, 'thresholds');
  assert.equal(st.credits, 7);
  assert.equal(Math.round(st.gpa * 1000) / 1000, Math.round(((3.75 * 3 + 3 * 4) / 7) * 1000) / 1000);
  assert.equal(st.earned, 8); // 7 + ساعة ناجح/راسب
  assert.equal(st.invalid, 1);
});

test('cumulative with retake replace vs average', () => {
  const old = L('C', 3, { id: 'old' });
  const s1 = sem([old, L('A', 3)]);
  const s2 = sem([L('B+', 3, { retakeOf: 'old' })]);
  const rep = cumulativeStats([s1, s2], scale, 'thresholds', 'replace');
  const avg = cumulativeStats([s1, s2], scale, 'thresholds', 'average');
  assert.equal(replacedCourseIds([s1, s2], 'replace').has('old'), true);
  assert.equal(rep.credits, 6);
  assert.equal(avg.credits, 9);
  assert.equal(Math.round(rep.gpa * 100) / 100, Math.round(((3.75 + 3.5) / 2) * 100) / 100);
  assert.equal(Math.round(rep.perSemester[0].gpa * 100) / 100, Math.round(((2.5 + 3.75) / 2) * 100) / 100); // معدل الفصل لا يتغير
  assert.equal(rep.excludedCount, 1);
});

test('planner math', () => {
  assert.equal(Math.round(requiredGPA(3.0, 60, 3.2, 15) * 1000) / 1000, 4.0);
  assert.equal(creditsNeeded(3.0, 60, 3.5, 4.0), 60);
  assert.equal(creditsNeeded(3.0, 60, 3.5, 3.5), null);
  const cum = { quality: 30, credits: 10, gpa: 3 };
  assert.equal(retakeEffect(cum, 2, 4, 3), 3.6);
  assert.equal(standing(3.7, 4), 'excellent');
  assert.equal(standing(4.65, 5), 'excellent');
  assert.equal(standing(4.6, 5), 'veryGood');
  assert.equal(standing(1.9, 4), 'fail');
  assert.equal(probabilityReach(3.5, 0.2, 5, 4), 0);
  assert.ok(probabilityReach(3.5, 0.2, 3.5, 4) > 0.49 && probabilityReach(3.5, 0.2, 3.5, 4) < 0.51);
  assert.equal(convertGPA(3.4, 4, 5), 4.25);
});

test('worst courses ranks by impact', () => {
  const s = sem([L('A+', 3), L('C', 4), L('B', 2)]);
  const cum = cumulativeStats([s], scale, 'thresholds');
  const w = worstCourses([s], scale, 'thresholds', cum);
  assert.equal(w[0].course.grade, 'C');
  assert.ok(w[0].gain > 0);
});

test('course grade calculator', () => {
  const r = courseGradeCalc([{ weight: 20, score: 80 }, { weight: 20, score: 90 }, { weight: 10, score: 100 }, { weight: 50, score: '' }], scale);
  assert.equal(r.currentPercent, 88);
  assert.equal(r.maxPossible, 94);
  const a = r.targets.find(x => x.key === 'A');
  assert.equal(Math.round(a.needed), 92);
  assert.equal(r.targets.find(x => x.key === 'A+').reachable, false);
});

test('bulk paste parser handles all formats', () => {
  const rows = parseBulk('Math, A, 3\nPhysics\t85/100\t3\nSports; P; 1\nLogic | W | 2\nChem, 3.5, 2\nBio, 78, 3', scale);
  assert.deepEqual(rows.map(r => r.mode), ['letter', 'raw', 'pf', 'w', 'numeric', 'raw']);
  assert.equal(rows[5].rawScore, 78);
});

test('curriculum status and greedy plan respect prerequisites', () => {
  const cur = [
    { id: '1', code: 'C1', name: 'Calc 1', credits: 3, prereqs: [], terms: [], level: 1, category: 'major' },
    { id: '2', code: 'C2', name: 'Calc 2', credits: 3, prereqs: ['C1'], terms: [], level: 2, category: 'major' },
    { id: '3', code: 'C3', name: 'Calc 3', credits: 3, prereqs: ['C2'], terms: ['spring'], level: 3, category: 'major' },
    { id: '4', code: 'E1', name: 'Elective', credits: 3, prereqs: [], terms: [], level: 1, category: 'elective' },
  ];
  const s1 = sem([L('B', 3, { code: 'C1', name: 'Calc 1' })], { id: 'a' });
  const s2 = sem([{ ...L('A', 3, { code: 'C2', name: 'Calc 2' }), mode: 'numeric', grade: '' }], { id: 'b' });
  const status = curriculumStatus(cur, [s1, s2], scale, 'thresholds', 'b');
  assert.equal(status.get('1').status, 'passed');
  assert.equal(status.get('2').status, 'inProgress');
  assert.equal(status.get('3').status, 'locked');
  assert.equal(status.get('4').status, 'available');
  const { plan, unplaced } = planRemaining(cur, status, { maxCredits: 6, startTerm: 'fall', startYear: 2026 });
  assert.equal(unplaced.length, 0);
  assert.equal(plan[0].term, 'fall');
  assert.deepEqual(plan[0].courses.map(c => c.code), ['E1']); // C3 لا تُطرح في الخريف
  assert.deepEqual(plan[1].courses.map(c => c.code), ['C3']);
});

test('tasks grouping and schedule conflicts', () => {
  const today = new Date(2026, 8, 18);
  const g = groupTasks([{ due: '2026-09-17', done: false }, { due: '2026-09-18', done: false }, { due: '2026-09-22', done: false }, { due: '2026-10-30', done: false }, { due: '', done: false }, { due: '2026-09-01', done: true }], today);
  assert.deepEqual([g.overdue.length, g.today.length, g.week.length, g.later.length, g.noDate.length, g.done.length], [1, 1, 1, 1, 1, 1]);
  const conf = scheduleConflicts([{ day: 0, start: '09:00', end: '10:30' }, { day: 0, start: '10:00', end: '11:00' }, { day: 1, start: '10:00', end: '11:00' }]);
  assert.equal(conf.length, 1);
});

test('trend regression', () => {
  const tr = trend([{ gpa: 3.0 }, { gpa: 3.2 }, { gpa: 3.4 }, { gpa: 3.6 }]);
  assert.equal(Math.round(tr.slope * 100) / 100, 0.2);
  assert.equal(tr.direction, 'up');
  assert.equal(Math.round(tr.next * 100) / 100, 3.8);
});

test('scales normalize and legacy migration', () => {
  const n = normalizeScale({ id: 'x', grades: [{ key: 'A', points: 4 }, { key: 'A', points: 3 }, { key: '', points: 2 }, { key: 'B', points: 3 }] });
  assert.deepEqual(n.grades.map(g => g.key), ['A', 'B']);
  assert.equal(n.max, 4);
  const legacy = scaleFromLegacyPoints({ 'A+': 4, A: 3.75, F: 0, X: 1.5 });
  assert.equal(legacy.grades.find(g => g.key === 'X').minPercent > 0, true);
  assert.equal(PRESETS.gulf5.max, 5);
});
