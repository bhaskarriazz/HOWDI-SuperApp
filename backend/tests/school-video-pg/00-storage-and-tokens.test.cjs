'use strict';
// School video MVP — unit tests for storage, signed tokens and range parsing. These need no database.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { createStorage, headCheckFor, StorageError } = require('../../school-video/school-video-storage.cjs');
const { createTokens } = require('../../school-video/school-video-tokens.cjs');
const { parseRange } = require('../../school-video/school-video-routes.cjs');
const { mp4, webm, VTT } = require('./lib.cjs');

const src = (...chunks) => Readable.from(chunks.map((c) => Buffer.from(c)));
let dir;
let storage;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-unit-'));
  storage = createStorage({ driver: 'local', root: dir });
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('signed tokens', () => {
  const tokens = createTokens('x'.repeat(40));
  const now = () => Math.floor(Date.now() / 1000);

  test('round-trips a valid token for the right kind', () => {
    const t = tokens.sign({ k: 'video', v: '7', t: '3', m: '9', u: '1001', e: now() + 60, p: 0 });
    assert.equal(tokens.verify(t, ['video', 'caption']).v, '7');
  });
  test('rejects a tampered payload, a wrong kind and an expired token', () => {
    const t = tokens.sign({ k: 'video', v: '7', t: '3', m: '9', u: '1001', e: now() + 60, p: 0 });
    const [body, mac] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ k: 'video', v: '8', t: '3', m: '9', u: '1001', e: now() + 60, p: 0 })).toString('base64url');
    assert.equal(tokens.verify(`${forged}.${mac}`, ['video']), null, 'tampered payload');
    assert.equal(tokens.verify(t, ['upload']), null, 'wrong kind');
    const old = tokens.sign({ k: 'video', v: '7', t: '3', m: '9', u: '1001', e: now() - 1, p: 0 });
    assert.equal(tokens.verify(old, ['video']), null, 'expired');
    assert.equal(tokens.verify(`${body}.`, ['video']), null, 'missing signature');
    assert.equal(tokens.verify('not-a-token', ['video']), null);
  });
  test('refuses a short secret', () => {
    assert.throws(() => createTokens('short'), /at least 32/);
  });
});

describe('local storage adapter', () => {
  test('stores a valid MP4 with a checksum and no partial files left behind', async () => {
    const buf = mp4(5000);
    const r = await storage.write('t/1/v/1/video', src(buf.subarray(0, 2000), buf.subarray(2000)), { maxBytes: 5000, checkHead: headCheckFor('video', 'video/mp4') });
    assert.equal(r.bytes, 5000);
    assert.match(r.sha256, /^[0-9a-f]{64}$/);
    const file = path.join(dir, 't/1/v/1/video');
    assert.equal(fs.statSync(file).size, 5000);
    assert.equal((fs.statSync(file).mode & 0o777), 0o600, 'files are private');
    assert.equal(fs.readdirSync(path.dirname(file)).filter((f) => f.includes('.part-')).length, 0);
  });
  test('rejects content that is larger than the declared size and removes the partial file', async () => {
    const buf = mp4(4000);
    await assert.rejects(
      storage.write('t/1/v/2/video', src(buf), { maxBytes: 3000, checkHead: headCheckFor('video', 'video/mp4') }),
      (e) => e instanceof StorageError && e.code === 'TOO_LARGE');
    const d = path.join(dir, 't/1/v/2');
    assert.equal(fs.existsSync(path.join(d, 'video')), false);
    assert.equal(fs.readdirSync(d).filter((f) => f.includes('.part-')).length, 0);
  });
  test('rejects a file whose bytes do not match its declared type', async () => {
    await assert.rejects(
      storage.write('t/1/v/3/video', src(webm(3000)), { maxBytes: 4000, checkHead: headCheckFor('video', 'video/mp4') }),
      (e) => e.code === 'INVALID_SIGNATURE');
    await assert.rejects(
      storage.write('t/1/v/4/caption', src(Buffer.from('<html>not captions</html>')), { maxBytes: 4000, checkHead: headCheckFor('caption', 'text/vtt') }),
      (e) => e.code === 'INVALID_SIGNATURE');
  });
  test('accepts WebM and WebVTT by signature', async () => {
    await storage.write('t/1/v/5/video', src(webm(3000)), { maxBytes: 4000, checkHead: headCheckFor('video', 'video/webm') });
    await storage.write('t/1/v/6/caption', src(VTT), { maxBytes: 4000, checkHead: headCheckFor('caption', 'text/vtt') });
  });
  test('rejects empty files and unsafe keys', async () => {
    await assert.rejects(storage.write('t/1/v/7/video', src(), { maxBytes: 10, checkHead: headCheckFor('video', 'video/mp4') }), (e) => e.code === 'EMPTY');
    for (const k of ['../etc/passwd', 't/1/v/1/../../x', '/abs/path', 't/1/v/1/Video', 't/x/v/1/video']) {
      await assert.rejects(storage.write(k, src(mp4(20)), { maxBytes: 100, checkHead: () => {} }), (e) => e.code === 'BAD_KEY', k);
    }
  });
  test('the S3 driver is declared but refuses every call (no cloud spend)', async () => {
    const s3 = createStorage({ driver: 's3' });
    await assert.rejects(s3.open('t/1/v/1/video'), (e) => e.code === 'NOT_CONFIGURED');
    await assert.rejects(s3.write('t/1/v/1/video', src(mp4(20)), { maxBytes: 100, checkHead: () => {} }), (e) => e.code === 'NOT_CONFIGURED');
  });
});

describe('range parsing', () => {
  test('parses single ranges and refuses unsatisfiable ones', () => {
    assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
    assert.deepEqual(parseRange('bytes=500-', 1000), { start: 500, end: 999 });
    assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
    assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 });
    assert.equal(parseRange('bytes=5000-', 1000).invalid, true);
    assert.equal(parseRange('bytes=-', 1000), null);
    assert.equal(parseRange(undefined, 1000), null);
  });
});
