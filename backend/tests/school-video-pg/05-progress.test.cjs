'use strict';
// Playback progress: keyed by the School-core student row, monotonic positions, honest completion, per-student isolation.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const W = require('./world.cjs');

describe('school video (rev 2): progress ownership and completion', { skip: L.skipReason }, () => {
  let h; let pool; let w; let lesson;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    w = await W.seedWorld(h, pool);
    lesson = await W.publishedLesson(h, w);
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  const post = (who, body) => L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${lesson}/progress`, ...who, json: body });
  const get = (who) => L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/progress`, ...who });

  test('a new student starts at zero, and the furthest mark never moves backwards', async () => {
    assert.deepEqual((await get(W.persona.student(w))).json.progress, { position_s: 0, max_position_s: 0, duration_s: null, completed: false });
    const first = await post(W.persona.student(w), { position_s: 30, duration_s: 100 });
    assert.equal(first.status, 200);
    assert.equal(first.json.progress.max_position_s, 30);
    const back = await post(W.persona.student(w), { position_s: 10 });
    assert.equal(back.json.progress.position_s, 10, 'the resume point follows the latest position');
    assert.equal(back.json.progress.max_position_s, 30);
    assert.equal(back.json.progress.duration_s, 100, 'a duration reported earlier is kept');
  });

  test('completion needs the furthest position near the end, whatever the client claims', async () => {
    const early = await post(W.persona.student(w), { position_s: 50, completed: true });
    assert.equal(early.json.progress.completed, false);
    const near = await post(W.persona.student(w), { position_s: 95, duration_s: 100, completed: true });
    assert.equal(near.json.progress.completed, true);
    const later = await post(W.persona.student(w), { position_s: 20 });
    assert.equal(later.json.progress.completed, true, 'completion is kept after a rewind');
    const read = (await get(W.persona.student(w))).json.progress;
    assert.equal(read.max_position_s, 95);
  });

  test('progress belongs to the student who recorded it; a classmate sees only their own record', async () => {
    const classmate = await get(W.persona.student2(w));
    assert.equal(classmate.status, 200);
    assert.equal(classmate.json.progress.max_position_s, 0, 'student 1 progress is not visible to student 2');
    assert.equal(classmate.json.progress.completed, false);
    const otherClass = await get(W.persona.studentOther(w));
    assert.equal(otherClass.status, 404, 'a student of another section cannot see this lesson');
  });

  test('a forged student, membership or account identifier in the body is ignored', async () => {
    const r = await post(W.persona.student2(w), { position_s: 7, student_id: 1, membership_id: 1, user_id: L.U.student });
    assert.equal(r.status, 200);
    assert.equal(r.json.progress.max_position_s, 7);
    assert.equal((await get(W.persona.student(w))).json.progress.max_position_s, 95, 'student 1 record is untouched');
  });

  test('only students record progress; teachers and administrators cannot write it', async () => {
    const t = await post(W.persona.author(w), { position_s: 5 });
    assert.equal(t.status, 403);
    assert.equal(t.json.code, 'NOT_ALLOWED');
    const a = await post(W.persona.principal(w), { position_s: 5 });
    assert.equal(a.status, 403);
  });

  test('progress values are validated', async () => {
    assert.equal((await post(W.persona.student(w), { position_s: -1 })).json.code, 'INVALID_FIELD');
    assert.equal((await post(W.persona.student(w), { position_s: 5, duration_s: 0 })).json.code, 'INVALID_FIELD');
    assert.equal((await post(W.persona.student(w), { position_s: '5' })).json.code, 'INVALID_FIELD');
  });
});
