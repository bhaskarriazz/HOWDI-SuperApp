'use strict';
// S5 — fees (records only, no money moves) and the two portals: a student's own day and a guardian's view of their child.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S; let head; let link;
const TODAY = new Date().toISOString().slice(0, 10);

test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
  const set = await L.setUpSchool(h, S.A, { count: 2 });
  head = set.head;

  // one family joins: the guardian of A-101 claims their link, then the student activates
  const guardianCode = set.applied.created.find((c) => c.admission_no === 'A-101').invite_code;
  await h.call('POST', '/api/v8/school/invites/claim', {
    headers: L.as(L.U.guardianA), body: { code: guardianCode, scopes: ['attendance', 'homework', 'marks', 'fees'] } });
  const studentInvite = await h.call('POST', '/api/v8/school/students/A-101/invite', { headers: head });
  await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.studentA), body: { code: studentInvite.json.invite_code } });
  const children = await h.call('GET', '/api/v8/school/me/children', { headers: L.as(L.U.guardianA, S.A) });
  link = children.json.children[0].link;

  // a day of school: attendance, homework and a published result
  await h.call('POST', '/api/v8/school/attendance', { headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-101', status: 'present' }, { student: 'A-102', status: 'absent' }] } });
  await h.call('POST', '/api/v8/school/homework', { headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', subject: 'MATH', title: 'Exercise 4.2', due_on: TODAY } });
  const a = await h.call('POST', '/api/v8/school/assessments', { headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', subject: 'MATH', name: 'Unit test 1', max_marks: 25 } });
  await h.call('POST', `/api/v8/school/assessments/${a.json.code}/marks`, { headers: L.as(L.U.kavitha, S.A),
    body: { marks: [{ student: 'A-101', score: 22 }, { student: 'A-102', score: 15 }] } });
  await h.call('POST', `/api/v8/school/assessments/${a.json.code}/submit`, { headers: L.as(L.U.kavitha, S.A) });
  await h.call('POST', `/api/v8/school/assessments/${a.json.code}/review`, { headers: L.as(L.U.hod, S.A), body: { decision: 'approve' } });
  await h.call('POST', `/api/v8/school/assessments/${a.json.code}/approve`, { headers: L.as(L.U.principal, S.A) });
  await h.call('POST', `/api/v8/school/assessments/${a.json.code}/publish`, { headers: L.as(L.U.principal, S.A) });
  await h.call('POST', '/api/v8/school/notices', { headers: L.as(L.U.principal, S.A),
    body: { audience: 'section', class: 'Class 8', section: 'A', title: 'PTM on Saturday', body: '10am to 1pm' } });
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('S5.1 a fee is a record: it can be issued, then marked paid offline or waived, and nothing moves money', async () => {
  const issue = await h.call('POST', '/api/v8/school/fees', {
    headers: L.as(L.U.accountant, S.A), body: { student: 'A-101', term: 'Term 2', amount: 12500, due_on: TODAY } });
  assert.equal(issue.status, 200, JSON.stringify(issue.json));
  assert.match(issue.json.code, /^FEE-[A-Z2-7]{6}$/);
  assert.equal(issue.json.amount, 12500);
  assert.match(issue.json.collection, /payment gateway is not connected/i);

  const twice = await h.call('POST', '/api/v8/school/fees', {
    headers: L.as(L.U.accountant, S.A), body: { student: 'A-101', term: 'Term 2', amount: 12500 } });
  assert.equal(twice.status, 409);

  const record = await h.call('POST', `/api/v8/school/fees/${issue.json.code}/record`, {
    headers: L.as(L.U.accountant, S.A), body: { as: 'paid_offline_recorded' } });
  assert.equal(record.status, 200);
  assert.equal(record.json.status, 'paid_offline_recorded');

  const again = await h.call('POST', `/api/v8/school/fees/${issue.json.code}/record`, {
    headers: L.as(L.U.accountant, S.A), body: { as: 'waived' } });
  assert.equal(again.status, 409, 'a recorded fee is not re-recorded');

  const bogus = await h.call('POST', `/api/v8/school/fees/${issue.json.code}/record`, {
    headers: L.as(L.U.accountant, S.A), body: { as: 'paid_online' } });
  assert.equal(bogus.status, 400, 'there is no online payment state to put a fee into');
});

test('S5.2 only the accounts role touches fee records, and a teacher cannot even read them', async () => {
  const teacher = await h.call('GET', '/api/v8/school/fees', { headers: L.as(L.U.kavitha, S.A) });
  assert.equal(teacher.status, 403);
  const office = await h.call('POST', '/api/v8/school/fees', {
    headers: L.as(L.U.office, S.A), body: { student: 'A-102', term: 'Term 2', amount: 9800 } });
  assert.equal(office.status, 403, 'the office organises people, not money');
  const accounts = await h.call('GET', '/api/v8/school/fees', { headers: L.as(L.U.accountant, S.A) });
  assert.equal(accounts.status, 200);
  assert.match(accounts.json.collection, /no money moves/i);
});

test('S5.3 a student sees their own day: classes, homework, attendance, published results and notices', async () => {
  const me = await h.call('GET', '/api/v8/school/me/today', { headers: L.as(L.U.studentA, S.A) });
  assert.equal(me.status, 200, JSON.stringify(me.json));
  assert.equal(me.json.student.admission_no, 'A-101');
  assert.equal(me.json.attendance.today[0].status, 'present');
  assert.equal(me.json.homework.length, 1);
  assert.equal(me.json.results.length, 1);
  assert.equal(me.json.results[0].score, 22);
  assert.ok(me.json.notices.some((n) => n.title === 'PTM on Saturday'));
  assert.ok(me.json.subjects.some((s) => s.code === 'MATH'));
  const blob = JSON.stringify(me.json);
  assert.ok(!blob.includes('A-102') && !blob.includes('Student 2'), 'a student never sees another student');
});

test('S5.4 a student cannot use any staff route, and sees no money unless the school issued it to them', async () => {
  for (const [method, path, body] of [
    ['GET', '/api/v8/school/students', undefined],
    ['GET', '/api/v8/school/overview', undefined],
    ['GET', '/api/v8/school/fees', undefined],
    ['POST', '/api/v8/school/notices', { audience: 'school', title: 'Hello everyone', body: 'hi' }],
    ['POST', '/api/v8/school/attendance', { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-102', status: 'absent' }] }],
  ]) {
    const r = await h.call(method, path, { headers: L.as(L.U.studentA, S.A), body });
    assert.equal(r.status, 403, `${method} ${path}`);
  }
});

test('S5.5 a guardian sees their own child, and only the scopes they agreed to', async () => {
  const view = await h.call('GET', `/api/v8/school/me/children/${link}`, { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(view.status, 200, JSON.stringify(view.json));
  assert.equal(view.json.child.admission_no, 'A-101');
  assert.equal(view.json.attendance.today[0].status, 'present');
  assert.equal(view.json.results[0].score, 22);
  assert.equal(view.json.fees.items.length, 1);
  assert.match(view.json.fees.collection, /payment gateway is not connected/i);
  assert.deepEqual(view.json.withheld, [], 'nothing is withheld while all four permissions stand');
  assert.equal(view.json.consent.messaging, false, 'the permission they did not give is shown as not given');

  // withdrawing a permission removes that part of the answer immediately
  await h.call('POST', `/api/v8/school/guardian-links/${link}/consent`, {
    headers: L.as(L.U.guardianA, S.A), body: { scope: 'marks', granted: false } });
  const after = await h.call('GET', `/api/v8/school/me/children/${link}`, { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(after.json.results, undefined);
  assert.ok(after.json.withheld.includes('marks'));
  assert.equal(after.json.attendance.today[0].status, 'present', 'the other permissions are untouched');
});

test('S5.6 a guardian cannot reach another family, another class or any staff route', async () => {
  const otherFamily = await h.call('GET', '/api/v8/school/me/children/GRD-AAAAAA', { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(otherFamily.status, 404);

  const roster = await h.call('GET', '/api/v8/school/students', { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(roster.status, 403);

  const attendance = await h.call('GET', `/api/v8/school/attendance?class=Class%208&section=A&date=${TODAY}`, { headers: L.as(L.U.guardianA, S.A) });
  assert.equal(attendance.status, 403, 'a guardian never sees the whole class list');

  const stranger = await h.call('GET', `/api/v8/school/me/children/${link}`, { headers: L.as(L.U.guardianB, S.A) });
  assert.equal(stranger.status, 403, 'someone who is not a member of this school gets nothing');
});
