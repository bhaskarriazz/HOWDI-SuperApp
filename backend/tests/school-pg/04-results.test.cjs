'use strict';
// S4 — results: enter → submit → HOD review → Principal approval → publish, and the rule that it always takes two different people.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S; let head; let code;
const TODAY = new Date().toISOString().slice(0, 10);

test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
  ({ head } = await L.setUpSchool(h, S.A, { count: 3 }));
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('S4.1 a teacher creates an assessment for their own subject and enters marks', async () => {
  const create = await h.call('POST', '/api/v8/school/assessments', {
    headers: L.as(L.U.kavitha, S.A), body: { class: 'Class 8', section: 'A', subject: 'MATH', name: 'Unit test 1', max_marks: 25 } });
  assert.equal(create.status, 200, JSON.stringify(create.json));
  assert.match(create.json.code, /^ASM-[A-Z2-7]{6}$/);
  assert.equal(create.json.state, 'draft');
  code = create.json.code;

  const notMine = await h.call('POST', '/api/v8/school/assessments', {
    headers: L.as(L.U.naresh, S.A), body: { class: 'Class 8', section: 'A', subject: 'MATH', name: 'Unit test 2', max_marks: 25 } });
  assert.equal(notMine.status, 403, 'not this teacher’s class');

  const marks = await h.call('POST', `/api/v8/school/assessments/${code}/marks`, {
    headers: L.as(L.U.kavitha, S.A),
    body: { marks: [{ student: 'A-101', score: 23 }, { student: 'A-102', score: 18.5 }, { student: 'A-103', score: null }] } });
  assert.equal(marks.status, 200, JSON.stringify(marks.json));
  assert.equal(marks.json.saved, 3);

  const tooHigh = await h.call('POST', `/api/v8/school/assessments/${code}/marks`, {
    headers: L.as(L.U.kavitha, S.A), body: { marks: [{ student: 'A-101', score: 30 }] } });
  assert.equal(tooHigh.status, 400, 'a score above the maximum is refused');

  const sheet = await h.call('GET', `/api/v8/school/assessments/${code}/marks`, { headers: L.as(L.U.kavitha, S.A) });
  assert.equal(sheet.json.marks.length, 3);
  assert.equal(sheet.json.marks.find((m) => m.admission_no === 'A-103').score, null, 'absent is recorded as absent, not zero');
});

test('S4.2 the person who entered the marks cannot review them, and cannot approve them either', async () => {
  const submit = await h.call('POST', `/api/v8/school/assessments/${code}/submit`, { headers: L.as(L.U.kavitha, S.A) });
  assert.equal(submit.status, 200);
  assert.equal(submit.json.state, 'submitted');

  const selfReview = await h.call('POST', `/api/v8/school/assessments/${code}/review`, {
    headers: L.as(L.U.kavitha, S.A), body: { decision: 'approve' } });
  assert.equal(selfReview.status, 403, 'a teacher has no review permission at all');

  // the head of department also teaches — give them the marks they entered themselves and check the second-person rule directly
  const own = await h.call('POST', '/api/v8/school/assessments', {
    headers: L.as(L.U.hod, S.A), body: { class: 'Class 8', section: 'A', subject: 'SCI', name: 'Unit test 1', max_marks: 25 } });
  assert.equal(own.status, 200, JSON.stringify(own.json));
  await h.call('POST', `/api/v8/school/assessments/${own.json.code}/marks`, {
    headers: L.as(L.U.hod, S.A), body: { marks: [{ student: 'A-101', score: 20 }] } });
  await h.call('POST', `/api/v8/school/assessments/${own.json.code}/submit`, { headers: L.as(L.U.hod, S.A) });
  const selfApprove = await h.call('POST', `/api/v8/school/assessments/${own.json.code}/review`, {
    headers: L.as(L.U.hod, S.A), body: { decision: 'approve' } });
  assert.equal(selfApprove.status, 403);
  assert.equal(selfApprove.json.code, 'SECOND_PERSON_REQUIRED');
});

test('S4.3 the head of department can return marks for correction, which sends them back to the teacher', async () => {
  const back = await h.call('POST', `/api/v8/school/assessments/${code}/review`, {
    headers: L.as(L.U.hod, S.A), body: { decision: 'return' } });
  assert.equal(back.status, 200);
  assert.equal(back.json.state, 'returned');

  const fix = await h.call('POST', `/api/v8/school/assessments/${code}/marks`, {
    headers: L.as(L.U.kavitha, S.A), body: { marks: [{ student: 'A-102', score: 19 }] } });
  assert.equal(fix.status, 200);
  assert.equal(fix.json.state, 'draft');

  const early = await h.call('POST', `/api/v8/school/assessments/${code}/approve`, { headers: L.as(L.U.principal, S.A) });
  assert.equal(early.status, 409, 'nothing can be approved before it has been reviewed');
  assert.equal(early.json.code, 'ILLEGAL_TRANSITION');
});

test('S4.4 review, approval and publication, each by a different person', async () => {
  await h.call('POST', `/api/v8/school/assessments/${code}/submit`, { headers: L.as(L.U.kavitha, S.A) });
  const review = await h.call('POST', `/api/v8/school/assessments/${code}/review`, { headers: L.as(L.U.hod, S.A), body: { decision: 'approve' } });
  assert.equal(review.json.state, 'hod_approved');

  const approve = await h.call('POST', `/api/v8/school/assessments/${code}/approve`, { headers: L.as(L.U.principal, S.A) });
  assert.equal(approve.status, 200, JSON.stringify(approve.json));
  assert.equal(approve.json.state, 'principal_approved');

  const publish = await h.call('POST', `/api/v8/school/assessments/${code}/publish`, { headers: L.as(L.U.principal, S.A) });
  assert.equal(publish.status, 200);
  assert.equal(publish.json.state, 'published');

  const waiting = await h.call('GET', '/api/v8/school/assessments?state=published', { headers: L.as(L.U.principal, S.A) });
  assert.equal(waiting.json.assessments.length, 1);
  assert.equal(waiting.json.assessments[0].code, code);
});

test('S4.5 a correction after publication goes through the whole review again, and the old figure is kept', async () => {
  const fix = await h.call('POST', `/api/v8/school/assessments/${code}/marks`, {
    headers: L.as(L.U.kavitha, S.A), body: { marks: [{ student: 'A-101', score: 24 }] } });
  assert.equal(fix.status, 200);
  assert.equal(fix.json.state, 'draft', 'a published result cannot be changed quietly');

  const published = await h.call('GET', '/api/v8/school/assessments?state=published', { headers: L.as(L.U.principal, S.A) });
  assert.equal(published.json.assessments.length, 0, 'it is no longer published while the correction is in review');

  await L.inTenant(S.A, async (c) => {
    const rows = (await c.query(
      `SELECT m.version, m.score FROM howdi_org.howdi_school_marks m
       JOIN howdi_org.howdi_school_students s ON s.id = m.student_id
       JOIN howdi_org.howdi_school_assessments a ON a.id = m.assessment_id
       WHERE s.admission_no = 'A-101' AND a.public_code = $1 ORDER BY m.version`, [code])).rows;
    assert.equal(rows.length, 2, 'both the original and the correction are kept');
    assert.equal(Number(rows[0].score), 23);
    assert.equal(Number(rows[1].score), 24);
    await assert.rejects(c.query(`UPDATE howdi_org.howdi_school_marks SET score = 0`), /append-only|permission denied/i);
    await assert.rejects(c.query(`DELETE FROM howdi_org.howdi_school_marks`), /append-only|permission denied/i);
  });
});

test('S4.6 the audit trail records every step and still verifies', async () => {
  const { verifyChain } = require('../../org/org-audit.cjs');
  await L.inTenant(S.A, async (c, tenantId) => {
    const q = { query: (sql, p) => c.query(sql, p) };
    const v = await verifyChain(q, tenantId);
    assert.equal(v.ok, true, JSON.stringify(v));
    const actions = (await c.query(`SELECT action, count(*)::int n FROM howdi_org.howdi_org_audit_events GROUP BY action ORDER BY action`)).rows;
    const byAction = Object.fromEntries(actions.map((a) => [a.action, a.n]));
    for (const a of ['school.marks_entered', 'school.marks_submitted', 'school.marks_reviewed', 'school.marks_approved', 'school.marks_published']) {
      assert.ok(byAction[a] >= 1, `${a} is in the audit trail`);
    }
    // no personal detail is written into the trail: it is append-only and HOWDI administrators read it
    const blob = JSON.stringify((await c.query(`SELECT action, subject_type, subject_ref, detail FROM howdi_org.howdi_org_audit_events`)).rows);
    assert.ok(!/Student \d+ \(example\)|Guardian \d+ \(example\)|98765/.test(blob), 'no names or numbers in the audit trail');
  });
});

test('S4.7 results retain their stored academic year after a new year becomes active', async () => {
  const headA = L.as(L.U.correspondent, S.A);
  const createdYear = await h.call('POST', '/api/v8/school/years', {
    headers: headA, body: { name: '2028-29', starts_on: '2028-06-01', ends_on: '2029-04-30' },
  });
  assert.equal(createdYear.status, 200, JSON.stringify(createdYear.json));
  const activated = await h.call('POST', '/api/v8/school/years/2028-29/activate', { headers: headA });
  assert.equal(activated.status, 200, JSON.stringify(activated.json));

  for (const step of [
    ['POST', '/api/v8/school/classes', { label: 'Class 8', year: '2028-29' }],
    ['POST', '/api/v8/school/sections', { class: 'Class 8', year: '2028-29', name: 'A', class_teacher: '@kavitha' }],
    ['POST', '/api/v8/school/subjects', { code: 'MATH', name: 'Mathematics', year: '2028-29' }],
    ['POST', '/api/v8/school/subjects/teacher', { class: 'Class 8', year: '2028-29', section: 'A', subject: 'MATH', teacher: '@kavitha' }],
  ]) {
    const response = await h.call(step[0], step[1], { headers: headA, body: step[2] });
    assert.equal(response.status, 200, JSON.stringify(response.json));
  }

  const created = await h.call('POST', '/api/v8/school/assessments', {
    headers: L.as(L.U.kavitha, S.A),
    body: { year: '2028-29', class: 'Class 8', section: 'A', subject: 'MATH', name: 'Current-year test', max_marks: 30 },
  });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  assert.equal(created.json.year, '2028-29');

  const listedA = await h.call('GET', '/api/v8/school/assessments', { headers: L.as(L.U.principal, S.A) });
  assert.equal(listedA.status, 200, JSON.stringify(listedA.json));
  const previousListRow = listedA.json.assessments.find((row) => row.code === code);
  const currentListRow = listedA.json.assessments.find((row) => row.code === created.json.code);
  assert.equal(previousListRow.year, '2027-28');
  assert.equal(currentListRow.year, '2028-29');

  const previousMarks = await h.call('GET', `/api/v8/school/assessments/${code}/marks`, { headers: L.as(L.U.kavitha, S.A) });
  const currentMarks = await h.call('GET', `/api/v8/school/assessments/${created.json.code}/marks`, { headers: L.as(L.U.kavitha, S.A) });
  assert.equal(previousMarks.status, 200, JSON.stringify(previousMarks.json));
  assert.equal(currentMarks.status, 200, JSON.stringify(currentMarks.json));
  assert.equal(previousMarks.json.year, '2027-28');
  assert.equal(currentMarks.json.year, '2028-29');
  assert.equal(previousMarks.json.marks.length, 3);
  assert.equal(currentMarks.json.marks.length, 0);

  const foreignSchoolList = await h.call('GET', '/api/v8/school/assessments', { headers: L.as(L.U.otherHead, S.B) });
  assert.equal(foreignSchoolList.status, 200, JSON.stringify(foreignSchoolList.json));
  assert.equal(foreignSchoolList.json.assessments.length, 0, 'another school cannot see either assessment');

  for (const dto of [previousListRow, currentListRow, previousMarks.json, currentMarks.json]) {
    for (const internalField of ['id', 'tenant_id', 'year_id', 'section_id', 'subject_id']) {
      assert.equal(Object.hasOwn(dto, internalField), false, `${internalField} is not part of the public contract`);
    }
  }
});
