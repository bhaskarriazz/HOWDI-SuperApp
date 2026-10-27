'use strict';
// S7 — admissions: recorded by the office, decided by management, enrolled onto the roster with the same guardian-first rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S; let head; let code;
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
  ({ head } = await L.setUpSchool(h, S.A, { count: 1 }));
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

const app = { applicant_name: 'Applicant Child (example)', class: 'Class 8', guardian_name: 'Applicant Parent (example)', guardian_relation: 'father', guardian_contact: '98765 00099', note: 'Moving from another town' };

test('S7.1 the office records an application; the contact number is never stored', async () => {
  const r = await h.call('POST', '/api/v8/school/admissions', { headers: L.as(L.U.office, S.A), body: app });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.code, /^ADM-[A-Z2-7]{6}$/);
  assert.equal(r.json.state, 'submitted');
  code = r.json.code;

  const list = await h.call('GET', '/api/v8/school/admissions', { headers: L.as(L.U.principal, S.A) });
  assert.equal(list.json.applications.length, 1);
  assert.equal(list.json.applications[0].contact_hint, '•••••99');
  assert.ok(!JSON.stringify(list.json).includes('9876500099'));
  await L.inTenant(S.A, async (c) => {
    const cols = (await c.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'howdi_org' AND table_name = 'howdi_school_admissions'`)).rows.map((x) => x.column_name);
    assert.ok(!cols.includes('contact') && !cols.includes('phone'), 'there is no column that could hold the number');
  });

  const teacher = await h.call('POST', '/api/v8/school/admissions', { headers: L.as(L.U.kavitha, S.A), body: app });
  assert.equal(teacher.status, 403, 'teachers do not record admissions');
});

test('S7.2 the office moves it along, but only management decides', async () => {
  const review = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.office, S.A), body: { to: 'under_review' } });
  assert.equal(review.status, 200);
  const officeOffers = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.office, S.A), body: { to: 'offered' } });
  assert.equal(officeOffers.status, 403, 'offering a place is a decision');
  const skip = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.principal, S.A), body: { to: 'enrolled' } });
  assert.equal(skip.status, 409, 'cannot enrol straight from review');
  assert.equal(skip.json.code, 'ILLEGAL_TRANSITION');
  const offer = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.principal, S.A), body: { to: 'offered' } });
  assert.equal(offer.status, 200);
  const accept = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.principal, S.A), body: { to: 'accepted' } });
  assert.equal(accept.json.state, 'accepted');
});

test('S7.3 enrolling creates the roster record and the guardian link — the child still cannot activate without the guardian', async () => {
  const missing = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.principal, S.A), body: { to: 'enrolled', section: 'A' } });
  assert.equal(missing.status, 400, 'an admission number is required');
  const enrol = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.principal, S.A), body: { to: 'enrolled', admission_no: 'A-201', section: 'A' } });
  assert.equal(enrol.status, 200, JSON.stringify(enrol.json));
  assert.equal(enrol.json.state, 'enrolled');
  assert.equal(enrol.json.enrolled.admission_no, 'A-201');
  assert.match(enrol.json.enrolled.invite_code, /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);

  const st = await h.call('GET', '/api/v8/school/students/A-201', { headers: head });
  assert.equal(st.status, 200);
  assert.equal(st.json.guardians.length, 1);
  assert.equal(st.json.guardians[0].status, 'proposed');

  const studentInvite = await h.call('POST', '/api/v8/school/students/A-201/invite', { headers: head });
  const tooEarly = await h.call('POST', '/api/v8/school/invites/claim', { headers: L.as(L.U.studentB), body: { code: studentInvite.json.invite_code } });
  assert.equal(tooEarly.status, 409);
  assert.equal(tooEarly.json.code, 'GUARDIAN_REQUIRED');

  const again = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.principal, S.A), body: { to: 'withdrawn' } });
  assert.equal(again.status, 409, 'an enrolled application is final');
  const counts = (await h.call('GET', '/api/v8/school/admissions', { headers: head })).json.counts;
  assert.equal(counts.enrolled, 1);
});

test('S7.4 another school sees none of it', async () => {
  const other = await h.call('GET', '/api/v8/school/admissions', { headers: L.as(L.U.otherHead, S.B) });
  assert.equal(other.status, 200);
  assert.equal(other.json.applications.length, 0);
  const cross = await h.call('POST', `/api/v8/school/admissions/${code}/decide`, { headers: L.as(L.U.otherHead, S.B), body: { to: 'rejected' } });
  assert.equal(cross.status, 404, 'School A\'s application does not exist for School B');
});
