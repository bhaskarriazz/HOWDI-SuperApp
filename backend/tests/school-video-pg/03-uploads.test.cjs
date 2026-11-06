'use strict';
// Upload initiation and validation: declared type and size, magic bytes, single-use tokens, failure handling, no leftovers.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('./lib.cjs');
const W = require('./world.cjs');

describe('school video (rev 2): upload initiation and validation', { skip: L.skipReason }, () => {
  let h; let pool; let w; let code;
  before(async () => {
    await L.freshMigrated();
    pool = L.pool();
    h = await L.startHarness({ pool });
    w = await W.seedWorld(h, pool);
    code = await W.createLesson(h, W.persona.author(w));
  });
  after(async () => { if (h) await h.close(); if (pool) await pool.end(); });

  const init = (body, who = W.persona.author(w), c = code) =>
    L.call(h.port, { method: 'POST', path: `/api/v8/school/video/lessons/${c}/uploads`, ...who, json: body });

  test('the declared kind, type, size and language are validated before any bytes are accepted', async () => {
    assert.equal((await init({ kind: 'audio', mime: 'video/mp4', bytes: 10 })).status, 400);
    const pdf = await init({ kind: 'video', mime: 'application/pdf', bytes: 10 });
    assert.equal(pdf.status, 415);
    assert.equal(pdf.json.code, 'UNSUPPORTED_TYPE');
    assert.equal((await init({ kind: 'video', mime: 'video/mp4', bytes: 0 })).status, 400);
    const big = await init({ kind: 'video', mime: 'video/mp4', bytes: L.MAX_VIDEO + 1 });
    assert.equal(big.status, 400);
    assert.equal(big.json.code, 'INVALID_FIELD');
    assert.equal((await init({ kind: 'caption', mime: 'video/mp4', bytes: 10 })).status, 415);
    assert.equal((await init({ kind: 'caption', mime: 'text/vtt', bytes: 512 * 1024 + 1 })).status, 400);
    assert.equal((await init({ kind: 'video', mime: 'video/mp4', bytes: 100, language: 'fr' })).status, 400);
  });

  test('a student cannot start an upload: the lesson is not visible to them', async () => {
    assert.equal((await init({ kind: 'video', mime: 'video/mp4', bytes: 100 }, W.persona.student(w))).status, 404);
  });

  test('another teacher cannot upload to a lesson they did not author (a draft is not visible to them)', async () => {
    const r = await init({ kind: 'video', mime: 'video/mp4', bytes: 100 }, W.persona.reviewer(w));
    assert.equal(r.status, 404);
  });

  test('a valid upload is stored, marked ready, and becomes the current video', async () => {
    const r = await W.uploadVideo(h, W.persona.author(w), code, 4096);
    assert.equal(r.init.status, 201);
    assert.equal(r.init.json.version_no, 1);
    assert.match(r.init.json.upload_token, /\./);
    assert.equal(r.put.status, 201);
    assert.deepEqual({ state: r.put.json.state, kind: r.put.json.kind, bytes: r.put.json.bytes }, { state: 'READY', kind: 'video', bytes: 4096 });
    const lesson = (await L.call(h.port, { path: `/api/v8/school/video/lessons/${code}`, ...W.persona.author(w) })).json.lesson;
    assert.deepEqual(lesson.video, { version_no: 1, state: 'READY', mime: 'video/mp4', bytes: 4096, failure_code: null });
  });

  test('the upload link is bound to the account that started it', async () => {
    const started = await init({ kind: 'video', mime: 'video/mp4', bytes: 64 });
    const r = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${started.json.upload_token}`, session: L.U.hod,
      raw: L.mp4(64), headers: { 'content-type': 'video/mp4' } });
    assert.equal(r.status, 401);
    assert.equal(r.json.code, 'UPLOAD_TOKEN_INVALID');
  });

  test('a tampered or expired upload token is refused', async () => {
    const started = await init({ kind: 'video', mime: 'video/mp4', bytes: 64 });
    const [body, mac] = started.json.upload_token.split('.');
    const flipped = `${body}.${mac.slice(0, -2)}AA`;
    const t = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${flipped}`, session: L.U.kavitha, raw: L.mp4(64), headers: { 'content-type': 'video/mp4' } });
    assert.equal(t.status, 401);
    const expired = h.tokens.sign({ k: 'upload', v: '1', t: '1', u: L.U.kavitha, e: Math.floor(Date.now() / 1000) - 5, p: 0 });
    const e = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${expired}`, session: L.U.kavitha, raw: L.mp4(64), headers: { 'content-type': 'video/mp4' } });
    assert.equal(e.status, 401);
  });

  test('the body must match the declared content type and length', async () => {
    const token = (await init({ kind: 'video', mime: 'video/mp4', bytes: 64 })).json.upload_token;
    const wrongType = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${token}`, session: L.U.kavitha, raw: L.mp4(64), headers: { 'content-type': 'video/webm' } });
    assert.equal(wrongType.status, 415);
    const wrongLength = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${token}`, session: L.U.kavitha, raw: L.mp4(65), headers: { 'content-type': 'video/mp4' } });
    assert.equal(wrongLength.status, 400);
    assert.equal(wrongLength.json.code, 'LENGTH_MISMATCH');
    const noLength = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${token}`, session: L.U.kavitha, raw: L.mp4(64), chunked: true, headers: { 'content-type': 'video/mp4' } });
    assert.equal(noLength.status, 411);
  });

  test('a file whose bytes do not match the declared type is rejected, recorded, and cannot be replayed', async () => {
    const token = (await init({ kind: 'video', mime: 'video/mp4', bytes: 64 })).json.upload_token;
    const bad = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${token}`, session: L.U.kavitha, raw: L.webm(64), headers: { 'content-type': 'video/mp4' } });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.code, 'INVALID_SIGNATURE');
    const replay = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${token}`, session: L.U.kavitha, raw: L.mp4(64), headers: { 'content-type': 'video/mp4' } });
    assert.equal(replay.status, 409);
    assert.equal(replay.json.code, 'UPLOAD_CLOSED');
    const lesson = (await L.call(h.port, { path: `/api/v8/school/video/lessons/${code}`, ...W.persona.author(w) })).json.lesson;
    assert.equal(lesson.video.state, 'FAILED');
    assert.equal(lesson.video.failure_code, 'INVALID_SIGNATURE');
  });

  test('caption files must be WebVTT by content, and a valid track is listed by language', async () => {
    const body = Buffer.from('<html><body>not captions at all</body></html>');
    const started = await init({ kind: 'caption', mime: 'text/vtt', bytes: body.length, language: 'en' });
    const bad = await L.call(h.port, { method: 'PUT', path: `/api/v8/school/video/uploads/${started.json.upload_token}`, session: L.U.kavitha,
      raw: body, headers: { 'content-type': 'text/vtt' } });
    assert.equal(bad.status, 422);
    assert.equal(bad.json.code, 'INVALID_SIGNATURE');
    const good = await W.uploadCaptions(h, W.persona.author(w), code);
    assert.equal(good.put.status, 201);
    const lesson = (await L.call(h.port, { path: `/api/v8/school/video/lessons/${code}`, ...W.persona.author(w) })).json.lesson;
    assert.deepEqual(lesson.caption_languages, ['en']);
  });

  test('no partial or rejected file is left in storage', async () => {
    const listAll = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? listAll(path.join(d, e.name)) : [path.join(d, e.name)]);
    const files = listAll(h.storageDir);
    assert.equal(files.filter((f) => f.includes('.part-')).length, 0);
    assert.ok(files.length >= 2, 'the ready video and caption are stored');
  });
});
