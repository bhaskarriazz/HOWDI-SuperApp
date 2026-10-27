'use strict';
// S1 — academic structure: years, classes, sections, subjects, teacher assignment and the console summary.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S;
test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('S1.1 a school is an organisation of kind "school", and only its own members reach it', async () => {
  const head = L.as(L.U.correspondent, S.A);
  const mine = await h.call('GET', '/api/v8/school/overview', { headers: head });
  assert.equal(mine.status, 200, JSON.stringify(mine.json));
  assert.equal(mine.json.space, S.A);

  const other = await h.call('GET', '/api/v8/school/overview', { headers: L.as(L.U.correspondent, S.B) });
  assert.equal(other.status, 403);
  assert.equal(other.json.code, 'NOT_A_MEMBER');

  const noSpace = await h.call('GET', '/api/v8/school/overview', { headers: L.as(L.U.correspondent) });
  assert.equal(noSpace.status, 400);
  assert.equal(noSpace.json.code, 'SPACE_REQUIRED');

  const guest = await h.call('GET', '/api/v8/school/overview', { headers: { 'x-howdi-space': S.A } });
  assert.equal(guest.status, 401);
});

test('S1.2 the academic year: one active at a time, and the second activation closes the first', async () => {
  const head = L.as(L.U.correspondent, S.A);
  const a = await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2026-27', starts_on: '2026-06-01', ends_on: '2027-04-30' } });
  assert.equal(a.status, 200, JSON.stringify(a.json));
  const again = await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2026-27', starts_on: '2026-06-01', ends_on: '2027-04-30' } });
  assert.equal(again.status, 409);

  const bad = await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2026-27x', starts_on: '2026-06-01', ends_on: '2027-04-30' } });
  assert.equal(bad.status, 400);
  const backwards = await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2029', starts_on: '2029-06-01', ends_on: '2029-01-01' } });
  assert.equal(backwards.status, 400);

  await h.call('POST', '/api/v8/school/years', { headers: head, body: { name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' } });
  await h.call('POST', '/api/v8/school/years/2026-27/activate', { headers: head });
  await h.call('POST', '/api/v8/school/years/2027-28/activate', { headers: head });
  const years = await h.call('GET', '/api/v8/school/years', { headers: head });
  const byName = Object.fromEntries(years.json.years.map((y) => [y.name, y.status]));
  assert.equal(byName['2027-28'], 'active');
  assert.equal(byName['2026-27'], 'closed');
  const reopen = await h.call('POST', '/api/v8/school/years/2026-27/activate', { headers: head });
  assert.equal(reopen.status, 422);
  assert.equal(reopen.json.code, 'YEAR_CLOSED');
});

test('S1.3 classes, sections and subjects; a teacher is named by @handle and must already be a member', async () => {
  const head = L.as(L.U.correspondent, S.A);
  assert.equal((await h.call('POST', '/api/v8/school/classes', { headers: head, body: { label: 'Class 8' } })).status, 200);
  assert.equal((await h.call('POST', '/api/v8/school/sections', { headers: head, body: { class: 'Class 8', name: 'A', class_teacher: '@kavitha' } })).status, 200);

  const stranger = await h.call('POST', '/api/v8/school/sections', { headers: head, body: { class: 'Class 8', name: 'B', class_teacher: '@stranger' } });
  assert.equal(stranger.status, 404);
  assert.equal(stranger.json.code, 'NOT_A_MEMBER');

  const unknownClass = await h.call('POST', '/api/v8/school/sections', { headers: head, body: { class: 'Class 12', name: 'A' } });
  assert.equal(unknownClass.status, 404);

  assert.equal((await h.call('POST', '/api/v8/school/subjects', { headers: head, body: { code: 'MATH', name: 'Mathematics' } })).status, 200);
  const assign = await h.call('POST', '/api/v8/school/subjects/teacher', { headers: head, body: { class: 'Class 8', section: 'A', subject: 'MATH', teacher: '@kavitha' } });
  assert.equal(assign.status, 200, JSON.stringify(assign.json));

  const list = await h.call('GET', '/api/v8/school/classes', { headers: head });
  const c8 = list.json.classes.find((c) => c.label === 'Class 8');
  assert.ok(c8 && c8.sections.some((s) => s.name === 'A'));
});

test('S1.4 a teacher cannot change the school structure, and a stranger cannot read it', async () => {
  const teacher = L.as(L.U.kavitha, S.A);
  const r = await h.call('POST', '/api/v8/school/classes', { headers: teacher, body: { label: 'Class 10' } });
  assert.equal(r.status, 403);
  assert.equal(r.json.code, 'NOT_ALLOWED');

  const outsider = await h.call('GET', '/api/v8/school/classes', { headers: L.as(L.U.stranger, S.A) });
  assert.equal(outsider.status, 403);
  assert.equal(outsider.json.code, 'NOT_A_MEMBER');
});

test('S1.5 the console summary counts rather than lists, so it is the same screen for 100 or 1000 students', async () => {
  const r = await h.call('GET', '/api/v8/school/overview', { headers: L.as(L.U.principal, S.A) });
  assert.equal(r.status, 200);
  for (const k of ['students', 'staff', 'sections', 'attendance_today', 'fees', 'year']) assert.ok(k in r.json, k);
  assert.equal(r.json.fees.collection, 'not_connected', 'the console never suggests money can be collected');
  assert.equal(typeof r.json.students, 'number');
  assert.ok(!JSON.stringify(r.json).includes('tenant_id'));
});
