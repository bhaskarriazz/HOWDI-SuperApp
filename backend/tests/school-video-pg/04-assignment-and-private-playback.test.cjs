'use strict';
// Section assignment through School-core sections, student and guardian playback, and private media access.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./lib.cjs');
const W = require('./world.cjs');

describe('school video (rev 2): assignment, student playback and private media', { skip: L.skipReason }, () => {
  let h; let pool; let w; let lesson; let draft; let unassigned;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    w = await W.seedWorld(h, pool);
    lesson = await W.publishedLesson(h, w, { title: 'Fractions: assigned to Class 8 A' });
    draft = await W.createLesson(h, W.persona.author(w), { title: 'Draft not yet reviewed' });
    await W.uploadVideo(h, W.persona.author(w), draft);
    unassigned = await W.publishedLesson(h, w, { title: 'Published, not yet assigned', selector: null });
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  const assign = (who, code, sel) => L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${code}/assignments`, ...who, json: sel });

  test('a teacher can assign only to a section they teach; a teacher of another class is refused', async () => {
    const other = await assign(W.persona.naresh(w), unassigned, W.sectionSel);
    assert.equal(other.status, 403);
    assert.equal(other.json.code, 'NOT_IN_SECTION');
    const ok = await assign(W.persona.author(w), unassigned, W.sectionSel);
    assert.equal(ok.status, 201);
    assert.equal(ok.json.status, 'success');
    assert.deepEqual({ lesson: ok.json.lesson, year: ok.json.year, class: ok.json.class, section: ok.json.section },
      { lesson: unassigned, year: W.YEAR, class: W.CLASS8, section: 'A' });
    const dup = await assign(W.persona.author(w), unassigned, W.sectionSel);
    assert.equal(dup.json.code, 'ALREADY_ASSIGNED');
  });

  test('a draft cannot be assigned, and the section must exist in the school', async () => {
    const d = await assign(W.persona.author(w), draft, W.sectionSel);
    assert.equal(d.json.code, 'NOT_PUBLISHED');
    const bad = await assign(W.persona.author(w), lesson, { year: W.YEAR, class: W.CLASS8, section: 'Z' });
    assert.equal(bad.status, 404);
    assert.equal(bad.json.code, 'NOT_FOUND');
  });

  test('a student sees a lesson assigned to their section, and not one assigned elsewhere', async () => {
    const list = await L.call(h.port, { path: '/api/v8/school/video/lessons', ...W.persona.student(w) });
    assert.equal(list.json.lessons.some((l) => l.code === lesson), true);
    assert.equal(list.json.lessons.some((l) => l.code === draft), false);
    const view = list.json.lessons.find((l) => l.code === lesson);
    assert.equal(view.video, undefined, 'students do not see authoring detail');
    assert.equal(view.sections, undefined);
    const classmate = await L.call(h.port, { path: '/api/v8/school/video/lessons', ...W.persona.student2(w) });
    assert.equal(classmate.json.lessons.some((l) => l.code === lesson), true);
    const other = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}`, ...W.persona.studentOther(w) });
    assert.equal(other.status, 404, 'a student of Class 9 cannot see a lesson assigned to Class 8 A');
  });

  test('an unassigned student cannot read the lesson or request playback', async () => {
    const r = await L.call(h.port, { path: `/api/v8/school/video/lessons/${unassigned}`, ...W.persona.studentOther(w) });
    assert.equal(r.status, 404);
    const play = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.studentOther(w) });
    assert.equal(play.status, 404);
  });

  test('a guardian with no granted video consent sees nothing (fails closed)', async () => {
    const r = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}`, ...W.persona.guardian(w) });
    assert.equal(r.status, 404);
    const play = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.guardian(w) });
    assert.equal(play.status, 404);
  });

  test('a student plays an assigned lesson through short-lived private stream paths', async () => {
    const pb = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) });
    assert.equal(pb.status, 200);
    const serialised = pb.buf.toString('utf8');
    assert.equal(serialised.includes(h.storageDir), false, 'no server path in the response');
    assert.equal(serialised.includes('storage_key'), false);
    assert.equal(serialised.includes('"t/'), false);
    assert.match(pb.json.video.stream_path, /^\/api\/v8\/school\/video\/media\/[A-Za-z0-9_\-.]+$/);
    assert.ok(Date.parse(pb.json.expires_at) > Date.now());

    const full = await L.call(h.port, { path: pb.json.video.stream_path, session: L.U.student });
    assert.equal(full.status, 200);
    assert.equal(full.headers['content-type'], 'video/mp4');
    assert.equal(full.headers['cache-control'], 'private, no-store');
    assert.equal(full.buf.length, 4096);

    const part = await L.call(h.port, { path: pb.json.video.stream_path, session: L.U.student, headers: { range: 'bytes=0-15' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-range'], 'bytes 0-15/4096');
    assert.deepEqual(part.buf, full.buf.subarray(0, 16));

    const bad = await L.call(h.port, { path: pb.json.video.stream_path, session: L.U.student, headers: { range: 'bytes=9999-' } });
    assert.equal(bad.status, 416);

    const cap = pb.json.captions[0];
    const vtt = await L.call(h.port, { path: cap.stream_path, session: L.U.student });
    assert.equal(vtt.status, 200);
    assert.equal(vtt.headers['content-type'], 'text/vtt');
    assert.equal(cap.language, 'en');
  });

  test('a stream path is bound to the account that requested it', async () => {
    const pb = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) });
    const stolen = await L.call(h.port, { path: pb.json.video.stream_path, session: L.U.student2 });
    assert.equal(stolen.status, 404);
    const anon = await L.call(h.port, { path: pb.json.video.stream_path });
    assert.equal(anon.status, 401);
  });

  test('forged and malformed media paths reveal nothing', async () => {
    const pb = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) });
    const [body, mac] = pb.json.video.stream_path.split('/').pop().split('.');
    const forged = await L.call(h.port, { path: `/api/v8/school/video/media/${body}.${mac.slice(0, -2)}AA`, session: L.U.student });
    assert.equal(forged.status, 404);
    const junk = await L.call(h.port, { path: '/api/v8/school/video/media/short', session: L.U.student });
    assert.equal(junk.status, 404);
  });

  test('students never preview drafts; the author can preview their own draft', async () => {
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${draft}/playback`, ...W.persona.student(w) })).status, 404);
    const a = await L.call(h.port, { path: `/api/v8/school/video/lessons/${draft}/playback`, ...W.persona.author(w) });
    assert.equal(a.status, 200);
    assert.equal((await L.call(h.port, { path: a.json.video.stream_path, session: L.U.kavitha })).status, 200);
  });

  test('unpublishing cuts off a stream already issued; republishing restores it', async () => {
    const pb = await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) });
    assert.equal((await L.call(h.port, { path: pb.json.video.stream_path, session: L.U.student, headers: { range: 'bytes=0-3' } })).status, 206);
    assert.equal((await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${lesson}/unpublish`, ...W.persona.principal(w) })).status, 200);
    assert.equal((await L.call(h.port, { path: pb.json.video.stream_path, session: L.U.student })).status, 404, 'the old token is re-checked on every request');
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) })).status, 404);
    assert.equal((await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${lesson}/publish`, ...W.persona.principal(w) })).status, 200);
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${lesson}/playback`, ...W.persona.student(w) })).status, 200);
  });

  test('removing an assignment removes the lesson from that section at once', async () => {
    const extra = await W.publishedLesson(h, w, { title: 'Removable assignment' });
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${extra}`, ...W.persona.student(w) })).status, 200);
    const nope = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${extra}/assignments/remove`, ...W.persona.naresh(w), json: W.sectionSel });
    assert.equal(nope.json.code, 'NOT_IN_SECTION');
    const un = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${extra}/assignments/remove`, ...W.persona.author(w), json: W.sectionSel });
    assert.equal(un.status, 200);
    assert.equal((await L.call(h.port, { path: `/api/v8/school/video/lessons/${extra}`, ...W.persona.student(w) })).status, 404);
    const again = await L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${extra}/assignments/remove`, ...W.persona.author(w), json: W.sectionSel });
    assert.equal(again.status, 404);
  });
});
