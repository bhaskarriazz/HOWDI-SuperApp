'use strict';
// S8 — homework submissions (student text work reviewed by the section's own teacher) and reports computed from real records only.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S; let head; let link;
// Two "today"s on purpose, matching the two clocks the module uses today (production semantics unchanged):
//  - homework lateness is judged against the IST calendar day (school-reports istDay), so homework is due on the IST day;
//  - the attendance future-date guard uses the server's UTC day (school-academics today()), so attendance is marked on the UTC day.
// Between 00:00 and 05:30 IST the two differ; marking attendance on the IST day was refused as "future" and S8.2/S8.3 then saw no attendance.
const TODAY = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const TODAY_UTC = new Date().toISOString().slice(0, 10);
const B = '/api/v8/school';
const call = (m, p, who, body) => h.call(m, B + p, { headers: L.as(who, S.A), body });

test.before(async () => {
  await L.freshMigrated(); pool = L.appPool(); S = await L.seed(pool); h = await L.startHarness(pool);
  const set = await L.setUpSchool(h, S.A, { count: 2 }); head = set.head;
  const gc = set.applied.created.find((c) => c.admission_no === 'A-101').invite_code;
  await h.call('POST', B + '/invites/claim', { headers: L.as(L.U.guardianA), body: { code: gc, scopes: ['attendance', 'marks'] } });
  const si = await h.call('POST', B + '/students/A-101/invite', { headers: head });
  await h.call('POST', B + '/invites/claim', { headers: L.as(L.U.studentA), body: { code: si.json.invite_code } });
  link = (await h.call('GET', B + '/me/children', { headers: L.as(L.U.guardianA, S.A) })).json.children[0].link;
  await call('POST', '/attendance', L.U.kavitha, { class: 'Class 8', section: 'A', date: TODAY_UTC, marks: [{ student: 'A-101', status: 'present' }, { student: 'A-102', status: 'absent' }] });
  const a = await call('POST', '/assessments', L.U.kavitha, { class: 'Class 8', section: 'A', subject: 'MATH', name: 'Unit test 1', max_marks: 25 });
  await call('POST', `/assessments/${a.json.code}/marks`, L.U.kavitha, { marks: [{ student: 'A-101', score: 20 }, { student: 'A-102', score: null }] });
  await call('POST', `/assessments/${a.json.code}/submit`, L.U.kavitha);
  await call('POST', `/assessments/${a.json.code}/review`, L.U.hod, { decision: 'approve' });
  await call('POST', `/assessments/${a.json.code}/approve`, L.U.principal);
  await call('POST', `/assessments/${a.json.code}/publish`, L.U.principal);
  await call('POST', '/fees', L.U.accountant, { student: 'A-101', term: 'Term 1', amount: 1000, due_on: '2020-01-01' });
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('S8.1 homework: code, student submits, other classes and guardians cannot, teacher reviews, resubmit rules', async () => {
  const hw = await call('POST', '/homework', L.U.kavitha, { class: 'Class 8', section: 'A', subject: 'MATH', title: 'Exercise 4.2', due_on: TODAY });
  assert.match(hw.json.code, /^HW-[A-Z2-7]{6}$/); const code = hw.json.code;
  const mine = (await call('GET', '/me/today', L.U.studentA)).json.homework; assert.equal(mine[0].code, code); assert.equal(mine[0].submission, null);
  assert.equal((await call('POST', `/homework/${code}/submit`, L.U.studentA, { body: '' })).status, 400);
  const s1 = await call('POST', `/homework/${code}/submit`, L.U.studentA, { body: 'x = 5' }); assert.equal(s1.status, 200); assert.equal(s1.json.late, false);
  assert.equal((await call('POST', `/homework/${code}/submit`, L.U.guardianA, { body: 'hi' })).status, 403, 'a guardian cannot submit for the child');
  assert.equal((await call('POST', `/homework/HW-AAAAAA/submit`, L.U.studentA, { body: 'hi' })).status, 404);
  assert.equal((await call('GET', `/homework/${code}/submissions`, L.U.naresh)).status, 403, 'another class’s teacher');
  assert.equal((await call('GET', `/homework/${code}/submissions`, L.U.studentA)).status, 403);
  const list = (await call('GET', `/homework/${code}/submissions`, L.U.kavitha)).json; assert.equal(list.submitted, 1); assert.equal(list.submissions.find((x) => x.admission_no === 'A-101').body, 'x = 5'); assert.equal(list.submissions.find((x) => x.admission_no === 'A-102').status, 'not_submitted');
  assert.equal((await call('POST', `/homework/${code}/review`, L.U.kavitha, { student: 'A-101', decision: 'returned' })).status, 400, 'returning needs a reason');
  assert.equal((await call('POST', `/homework/${code}/review`, L.U.kavitha, { student: 'A-101', decision: 'returned', feedback: 'Show working' })).status, 200);
  assert.equal((await call('GET', '/me/today', L.U.studentA)).json.homework[0].submission, 'returned');
  assert.equal((await call('POST', `/homework/${code}/submit`, L.U.studentA, { body: 'x = 5 because 2x = 10' })).json.resubmitted, true);
  assert.equal((await call('POST', `/homework/${code}/review`, L.U.kavitha, { student: 'A-101', decision: 'reviewed', feedback: 'Good' })).status, 200);
  assert.equal((await call('POST', `/homework/${code}/submit`, L.U.studentA, { body: 'change' })).status, 409, 'reviewed work is final');
  assert.equal((await call('POST', `/homework/${code}/review`, L.U.kavitha, { student: 'A-102', decision: 'reviewed' })).status, 404, 'nothing submitted');
  const ch = (await call('GET', `/me/children/${link}`, L.U.guardianA)); assert.ok(ch.json.withheld.includes('homework'), 'no homework consent: still withheld');
});
test('S8.2 report cards: published marks and attendance only, consent-scoped for guardians, no invented grades', async () => {
  const rc = await call('GET', '/me/report-card', L.U.studentA); assert.equal(rc.status, 200);
  assert.equal(rc.json.marks.subjects[0].subject, 'MATH'); assert.equal(rc.json.marks.overall.scored, 20); assert.equal(rc.json.marks.overall.percent, 80); assert.equal(rc.json.grading, 'not_configured');
  assert.equal(rc.json.attendance.present, 1); assert.equal(rc.json.attendance.percent, 100);
  const gr = await call('GET', `/me/children/${link}/report-card`, L.U.guardianA); assert.equal(gr.json.marks.overall.percent, 80); assert.equal(gr.json.attendance.marked, 1);
  assert.equal((await call('GET', `/me/children/${link}/report-card`, L.U.guardianB)).status, 403);
  assert.equal((await call('GET', '/report-card?student=A-101', L.U.kavitha)).status, 200, 'class teacher');
  assert.equal((await call('GET', '/report-card?student=A-101', L.U.naresh)).status, 403);
  assert.equal((await call('GET', '/report-card?student=A-101', L.U.accountant)).status, 403);
  assert.equal((await call('GET', '/report-card?student=A-102', L.U.principal)).json.marks.subjects[0].absent, 1, 'absent is listed, not counted');
  assert.equal((await call('GET', '/me/report-card', L.U.kavitha)).status, 403);
  const au = await h.call('GET', '/api/v8/org/audit?limit=50', { headers: L.as(L.U.principal, S.A) });
  assert.equal(au.status, 200, 'school principals read the existing organisation audit API');
  assert.equal(au.json.space, S.A);
  assert.equal(typeof au.json.chain.ok, 'boolean');
  assert.ok(Array.isArray(au.json.events));
  for (const event of au.json.events) {
    assert.deepEqual(Object.keys(event).sort(), ['action', 'at', 'by', 'role', 'seq', 'subject_type']);
    assert.doesNotMatch(JSON.stringify(event), /A-10[12]|900000720[12]/, 'audit response must not expose a pupil admission number or contact');
  }
  const noAuditCapability = await h.call('GET', '/api/v8/org/audit?limit=50', { headers: L.as(L.U.accountant, S.A) });
  assert.equal(noAuditCapability.status, 403, 'school staff without audit.view cannot read the audit trail');
});
test('S8.3 reports: attendance, marks, fees by role; fees stay records only', async () => {
  const at = await call('GET', '/reports/attendance', L.U.principal); assert.equal(at.status, 200); const sec = at.json.sections.find((s) => s.section === 'A' && s.class === 'Class 8'); assert.equal(sec.marked, 2); assert.equal(sec.absent, 1); assert.equal(sec.percent, 50);
  assert.equal((await call('GET', '/reports/attendance', L.U.accountant)).status, 403);
  assert.equal((await call('GET', '/reports/attendance?from=2999-01-01&to=2000-01-01', L.U.principal)).status, 400);
  const mk = (await call('GET', '/reports/marks', L.U.principal)).json.assessments[0]; assert.equal(mk.scored, 1); assert.equal(mk.absent, 1); assert.equal(mk.average_percent, 80);
  assert.equal((await call('GET', '/reports/marks', L.U.accountant)).status, 403);
  const fr = await call('GET', '/reports/fees', L.U.accountant); assert.equal(fr.status, 200); assert.equal(fr.json.by_status[0].amount, 1000); assert.equal(fr.json.by_term[0].overdue_records, 1); assert.match(fr.json.collection, /payment gateway is not connected/i);
  assert.equal((await call('GET', '/reports/fees', L.U.kavitha)).status, 403);
});
