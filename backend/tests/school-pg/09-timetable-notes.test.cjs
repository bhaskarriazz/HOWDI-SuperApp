'use strict';
// S9 — weekly timetable (set by school staff) and study / exam notes (written by the section's own teachers), read by the section's student and linked guardians.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
let pool; let h; let S; let head; let link;
const B = '/api/v8/school'; const MON = '2026-10-26';
const call = (m, p, who, body) => h.call(m, B + p, { headers: L.as(who, S.A), body });
const slot = (o = {}) => ({ weekday: 1, period: 1, starts_at: '09:00', ends_at: '09:45', subject: 'MATH', room: 'R8', ...o });
test.before(async () => {
  await L.freshMigrated(); pool = L.appPool(); S = await L.seed(pool); h = await L.startHarness(pool);
  const set = await L.setUpSchool(h, S.A, { count: 2 }); head = set.head;
  const gc = set.applied.created.find((c) => c.admission_no === 'A-101').invite_code;
  await h.call('POST', B + '/invites/claim', { headers: L.as(L.U.guardianA), body: { code: gc, scopes: ['attendance'] } });
  const si = await h.call('POST', B + '/students/A-101/invite', { headers: head });
  await h.call('POST', B + '/invites/claim', { headers: L.as(L.U.studentA), body: { code: si.json.invite_code } });
  link = (await h.call('GET', B + '/me/children', { headers: L.as(L.U.guardianA, S.A) })).json.children[0].link;
});
test.after(async () => { if (h) await h.close(); if (pool) await pool.end(); });
const sec = { class: 'Class 8', section: 'A' };

test('S9.1 timetable: only school staff with the structure permission set it; validated; read by student and guardian', async () => {
  assert.equal((await call('POST', '/timetable', L.U.kavitha, { ...sec, slots: [slot()] })).status, 403, 'a teacher cannot set the timetable');
  assert.equal((await call('POST', '/timetable', L.U.studentA, { ...sec, slots: [slot()] })).status, 403);
  assert.equal((await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot({ ends_at: '08:00' })] })).status, 400, 'ends before it starts');
  assert.equal((await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot(), slot()] })).status, 400, 'same period twice');
  assert.equal((await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot(), slot({ period: 2, starts_at: '09:30', ends_at: '10:15' })] })).status, 400, 'overlap');
  assert.equal((await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot({ weekday: 7 })] })).status, 400, 'no seventh day');
  assert.equal((await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot({ subject: 'NOPE' })] })).status, 404);
  const ok = await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot(), slot({ period: 2, starts_at: '09:50', ends_at: '10:35', subject: 'SCI', room: '' })] });
  assert.equal(ok.status, 200, JSON.stringify(ok.json)); assert.equal(ok.json.periods, 2);
  const mine = (await call('GET', `/me/today?date=${MON}`, L.U.studentA)).json.timetable; assert.equal(mine.periods.length, 2); assert.equal(mine.periods[1].subject, 'SCI'); assert.equal(mine.periods[0].starts_at, '09:00');
  assert.equal((await call('GET', `/me/today?date=2026-10-27`, L.U.studentA)).json.timetable.periods.length, 0, 'Tuesday has none');
  assert.equal((await call('GET', `/me/today?date=2026-10-25`, L.U.studentA)).json.timetable.periods.length, 0, 'Sunday has none');
  assert.equal((await call('GET', `/me/children/${link}?date=${MON}`, L.U.guardianA)).json.timetable.periods.length, 2, 'linked guardian sees the timetable');
  assert.equal((await call('GET', '/timetable?class=Class%208&section=A', L.U.kavitha)).json.slots.length, 2, 'section teacher can view');
  const re = await call('POST', '/timetable', L.U.office, { ...sec, slots: [slot()] }); assert.equal(re.json.periods, 1, 'replaces the whole week');
  assert.equal((await call('GET', `/me/today?date=${MON}`, L.U.studentA)).json.timetable.periods.length, 1);
});
test('S9.2 notes: only the section’s own teacher publishes; students and guardians read; withdrawn notes disappear; only the author withdraws', async () => {
  assert.equal((await call('POST', '/notes', L.U.naresh, { ...sec, subject: 'MATH', title: 'Chapter 4', body: 'x' })).status, 403, 'not this class’s teacher');
  assert.equal((await call('POST', '/notes', L.U.studentA, { ...sec, subject: 'MATH', title: 'Chapter 4', body: 'x' })).status, 403);
  assert.equal((await call('POST', '/notes', L.U.kavitha, { ...sec, subject: 'MATH', title: 'C', body: 'x' })).status, 400, 'title too short');
  const n = await call('POST', '/notes', L.U.kavitha, { ...sec, subject: 'MATH', title: 'Chapter 4 revision', body: 'Linear equations: isolate x.', kind: 'exam' });
  assert.equal(n.status, 200, JSON.stringify(n.json)); assert.match(n.json.code, /^NT-[A-Z2-7]{6}$/);
  const seen = (await call('GET', '/me/today', L.U.studentA)).json.notes; assert.equal(seen.length, 1); assert.equal(seen[0].kind, 'exam'); assert.equal(seen[0].body, 'Linear equations: isolate x.');
  assert.equal((await call('GET', `/me/children/${link}`, L.U.guardianA)).json.notes.length, 1);
  assert.equal((await call('POST', `/notes/${n.json.code}/withdraw`, L.U.hod)).status, 404, 'only the author');
  assert.equal((await call('POST', `/notes/${n.json.code}/withdraw`, L.U.kavitha)).status, 200);
  assert.equal((await call('GET', '/me/today', L.U.studentA)).json.notes.length, 0);
  assert.equal((await call('GET', '/notes?class=Class%208&section=A', L.U.kavitha)).json.notes.length, 0);
});
