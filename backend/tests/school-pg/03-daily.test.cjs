'use strict';
// S3 — the daily cycle: attendance, homework and notices, and the rule that a teacher reaches only their own classes.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');

let pool; let h; let S; let head;
const TODAY = new Date().toISOString().slice(0, 10);

test.before(async () => {
  await L.freshMigrated();
  pool = L.appPool();
  S = await L.seed(pool);
  h = await L.startHarness(pool);
  ({ head } = await L.setUpSchool(h, S.A, { count: 3 }));
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

test('S3.1 the class teacher marks attendance, and the roll is saved per class, date and period', async () => {
  const r = await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', date: TODAY, marks: [
      { student: 'A-101', status: 'present' }, { student: 'A-102', status: 'absent' },
      { student: 'A-103', status: 'late' }, { student: 'A-999', status: 'present' }] },
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.saved, 3);
  assert.deepEqual(r.json.unknown, ['A-999'], 'an admission number from another class is reported, not silently ignored');

  const view = await h.call('GET', `/api/v8/school/attendance?class=Class%208&section=A&date=${TODAY}`, { headers: L.as(L.U.principal, S.A) });
  assert.equal(view.status, 200);
  assert.equal(view.json.summary.students, 3);
  assert.equal(view.json.summary.present, 2, 'late counts as present for the day');
  assert.equal(view.json.summary.percent, 67);
});

test('S3.2 marking is a correction, not a duplicate: the same student on the same day keeps one row', async () => {
  await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.kavitha, S.A), body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-102', status: 'present' }] } });
  const view = await h.call('GET', `/api/v8/school/attendance?class=Class%208&section=A&date=${TODAY}`, { headers: L.as(L.U.principal, S.A) });
  const row = view.json.students.find((s) => s.admission_no === 'A-102');
  assert.equal(row.status, 'present');
  assert.equal(view.json.summary.marked, 3, 'still three rows, not four');
});

test('S3.3 a teacher cannot mark a class that is not theirs, and nobody marks the future', async () => {
  const notMine = await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.naresh, S.A), body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-101', status: 'absent' }] } });
  assert.equal(notMine.status, 403);
  assert.equal(notMine.json.code, 'NOT_YOUR_CLASS');

  const office = await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.office, S.A), body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-101', status: 'absent' }] } });
  assert.equal(office.status, 403, 'the office can see attendance but does not mark it');

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const future = await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.kavitha, S.A), body: { class: 'Class 8', section: 'A', date: tomorrow, marks: [{ student: 'A-101', status: 'present' }] } });
  assert.equal(future.status, 400);

  const nonsense = await h.call('POST', '/api/v8/school/attendance', {
    headers: L.as(L.U.kavitha, S.A), body: { class: 'Class 8', section: 'A', date: TODAY, marks: [{ student: 'A-101', status: 'holiday' }] } });
  assert.equal(nonsense.status, 400);
});

test('S3.4 homework belongs to a subject the teacher actually teaches', async () => {
  const ok = await h.call('POST', '/api/v8/school/homework', {
    headers: L.as(L.U.kavitha, S.A),
    body: { class: 'Class 8', section: 'A', subject: 'MATH', title: 'Exercise 4.2', details: 'Sums 1 to 10', due_on: TODAY } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.due_on, TODAY, 'the due date comes back as the day it was set, in any timezone');

  const notMine = await h.call('POST', '/api/v8/school/homework', {
    headers: L.as(L.U.naresh, S.A), body: { class: 'Class 8', section: 'A', subject: 'MATH', title: 'Not my class', due_on: TODAY } });
  assert.equal(notMine.status, 403);

  const list = await h.call('GET', `/api/v8/school/homework?class=Class%208&section=A&from=${TODAY}`, { headers: L.as(L.U.kavitha, S.A) });
  assert.equal(list.status, 200);
  assert.equal(list.json.homework.length, 1);
  assert.equal(list.json.homework[0].subject, 'MATH');
});

test('S3.5 a notice is drafted by a teacher and published by someone who may publish', async () => {
  const draft = await h.call('POST', '/api/v8/school/notices', {
    headers: L.as(L.U.kavitha, S.A), body: { audience: 'school', title: 'Science fair', body: 'Next Friday', publish: false } });
  assert.equal(draft.status, 200);
  assert.equal(draft.json.status, 'draft');

  const teacherPublish = await h.call('POST', '/api/v8/school/notices', {
    headers: L.as(L.U.kavitha, S.A), body: { audience: 'school', title: 'Holiday', body: 'Tomorrow is a holiday' } });
  assert.equal(teacherPublish.status, 403, 'a teacher drafts; publishing to the whole school is not theirs');

  const published = await h.call('POST', '/api/v8/school/notices', {
    headers: L.as(L.U.principal, S.A), body: { audience: 'section', class: 'Class 8', section: 'A', title: 'PTM on Saturday', body: '10am' } });
  assert.equal(published.status, 200);
  assert.equal(published.json.status, 'published');
  assert.equal(published.json.to, 'Class 8 A');

  const all = await h.call('GET', '/api/v8/school/notices', { headers: L.as(L.U.principal, S.A) });
  assert.equal(all.json.notices.length, 2);
  const drafts = await h.call('GET', '/api/v8/school/notices?status=draft', { headers: L.as(L.U.principal, S.A) });
  assert.equal(drafts.json.notices.length, 1);
});

test('S3.6 the console summary reflects the day that was just marked', async () => {
  const r = await h.call('GET', `/api/v8/school/overview?date=${TODAY}`, { headers: L.as(L.U.principal, S.A) });
  assert.equal(r.json.attendance_today.marked, 3);
  assert.equal(r.json.attendance_today.present, 3);
  assert.equal(r.json.students, 3);
  assert.equal(r.json.notices_draft, 1);
});
