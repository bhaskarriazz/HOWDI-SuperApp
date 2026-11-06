'use strict';
// Teacher and school-role permissions, reviewer independence, captions gate, publication states and locks.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const W = require('./world.cjs');

describe('school video (rev 2): permissions and publication states', { skip: L.skipReason }, () => {
  let h; let pool; let w;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    w = await W.seedWorld(h, pool);
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  test('students cannot author, and a student cannot see or submit a teacher draft', async () => {
    const create = await L.call(h.port, { method: 'POST', path: '/api/v8/school/video/lessons', ...W.persona.student(w), json: W.lessonBody() });
    assert.equal(create.status, 403);
    assert.equal(create.json.code, 'NOT_ALLOWED');
    const code = await W.createLesson(h, W.persona.author(w));
    const submit = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...W.persona.student(w) });
    assert.equal(submit.status, 404, 'a draft is not visible to students');
  });

  test('a teacher cannot submit without a finished video', async () => {
    const code = await W.createLesson(h, W.persona.author(w));
    const r = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...W.persona.author(w) });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'VIDEO_REQUIRED');
  });

  test('a lesson moves draft → in review → approved → published; each step needs its own role', async () => {
    const code = await W.createLesson(h, W.persona.author(w));
    assert.equal((await W.uploadVideo(h, W.persona.author(w), code)).put.status, 201);
    assert.equal((await W.uploadCaptions(h, W.persona.author(w), code)).put.status, 201);

    // The reviewer cannot see a draft until it is in review.
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${code}`, ...W.persona.reviewer(w) })).status, 404);

    const submit = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...W.persona.author(w) });
    assert.equal(submit.json.lesson.status, 'IN_REVIEW');

    const selfReview = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/review`, ...W.persona.author(w), json: { decision: 'approve' } });
    assert.equal(selfReview.status, 403);
    assert.equal(selfReview.json.code, 'SELF_REVIEW_FORBIDDEN');

    const noComment = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/review`, ...W.persona.reviewer(w), json: { decision: 'request_changes' } });
    assert.equal(noComment.status, 400);
    assert.equal(noComment.json.code, 'COMMENT_REQUIRED');

    const changes = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/review`, ...W.persona.reviewer(w),
      json: { decision: 'request_changes', reason_code: 'AGE_FIT', comment: 'Shorten the introduction for this class.' } });
    assert.equal(changes.json.lesson.status, 'CHANGES_REQUESTED');

    // While changes are requested the author edits and re-uploads; the second video becomes the current version.
    const edit = await L.call(h.port, { method: 'PATCH', path: `/api/v8/school/video/lessons/${code}`, ...W.persona.author(w), json: { title: 'Fractions: halves and quarters (revised)' } });
    assert.equal(edit.status, 200);
    const v2 = await W.uploadVideo(h, W.persona.author(w), code, 2048);
    assert.equal(v2.put.json.version_no, 2);
    assert.equal((await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...W.persona.author(w) })).json.lesson.status, 'IN_REVIEW');

    const early = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/publish`, ...W.persona.principal(w) });
    assert.equal(early.status, 409);
    assert.equal(early.json.code, 'INVALID_TRANSITION');

    const approve = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/review`, ...W.persona.reviewer(w), json: { decision: 'approve' } });
    assert.equal(approve.json.lesson.status, 'APPROVED');

    const teacherPublish = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/publish`, ...W.persona.author(w) });
    assert.equal(teacherPublish.status, 403, 'teachers cannot publish');
    assert.equal(teacherPublish.json.code, 'NOT_ALLOWED');

    const published = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/publish`, ...W.persona.principal(w) });
    assert.equal(published.json.lesson.status, 'PUBLISHED');
    assert.equal(published.json.lesson.video.version_no, 2, 'the approved version is the one published');
  });

  test('publishing requires captions in the lesson language', async () => {
    const code = await W.createLesson(h, W.persona.author(w));
    await W.uploadVideo(h, W.persona.author(w), code);
    await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...W.persona.author(w) });
    await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/review`, ...W.persona.reviewer(w), json: { decision: 'approve' } });
    const r = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/publish`, ...W.persona.principal(w) });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'CAPTIONS_REQUIRED');
  });

  test('a published lesson is locked for edits and uploads; unpublish and republish keep the approval', async () => {
    const code = await W.publishedLesson(h, w, { title: 'Locked after publishing' });
    const edit = await L.call(h.port, { method: 'PATCH', path: `/api/v8/school/video/lessons/${code}`, ...W.persona.author(w), json: { title: 'Changed after publishing' } });
    assert.equal(edit.json.code, 'LESSON_LOCKED');
    const up = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/uploads`, ...W.persona.author(w), json: { kind: 'video', mime: 'video/mp4', bytes: 100 } });
    assert.equal(up.json.code, 'LESSON_LOCKED');

    const unpub = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/unpublish`, ...W.persona.office(w) });
    assert.equal(unpub.json.lesson.status, 'UNPUBLISHED', 'a school administrator may unpublish');
    const again = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/unpublish`, ...W.persona.principal(w) });
    assert.equal(again.json.code, 'INVALID_TRANSITION');
    const repub = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/publish`, ...W.persona.principal(w) });
    assert.equal(repub.json.lesson.status, 'PUBLISHED');
  });

  test('only the author edits a lesson; an administrator cannot edit a teacher\'s lesson', async () => {
    const code = await W.createLesson(h, W.persona.author(w));
    const r = await L.call(h.port, { method: 'PATCH', path: `/api/v8/school/video/lessons/${code}`, ...W.persona.principal(w), json: { title: 'Admin edit' } });
    assert.equal(r.status, 403);
    assert.equal(r.json.code, 'NOT_AUTHOR');
  });

  test('a reviewer may preview a lesson in review; a student may not', async () => {
    const code = await W.createLesson(h, W.persona.author(w));
    await W.uploadVideo(h, W.persona.author(w), code);
    await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/submit`, ...W.persona.author(w) });
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${code}/playback`, ...W.persona.reviewer(w) })).status, 200);
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${code}/playback`, ...W.persona.student(w) })).status, 404);
  });
});
