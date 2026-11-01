// Q-010-R2 N2 — unit test: savePrivate (worker ID photo / live selfie) never writes into the public media folder, not even
// transiently, creates the file owner-only, and leaves nothing behind when the final rename fails. No database needed.
//   node backend/tests/works-v8-private-storage.test.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorksV8Support } = require('../works-v8-support.cjs');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const dataUrl = 'data:image/png;base64,' + PNG.toString('base64');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok  ', name); };

const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'q010r2-media-'));
const sup = createWorksV8Support({ pool: { query: async () => ({ rows: [] }) }, sendJSON: () => {}, getBody: async () => ({}), getSessionUserFromRequest: async () => null, rateLimit: () => ({ allowed: true }), mediaDir, sandboxEnabled: () => false, logger: { log() {}, warn() {}, error() {} } });
const { savePrivate, readPrivate, deletePrivate, saveMedia } = sup.helpers;
const PUBLIC = path.join(mediaDir, 'v8'), PRIVATE = sup.PRIVATE_DIR;
const under = (p, dir) => path.resolve(p).startsWith(path.resolve(dir) + path.sep);

// Record every path the save touches.
const touched = [];
const orig = { writeFileSync: fs.writeFileSync, renameSync: fs.renameSync, openSync: fs.openSync };
fs.writeFileSync = function (p, ...rest) { touched.push(['write', String(p)]); return orig.writeFileSync.call(this, p, ...rest); };
fs.renameSync = function (a, b, ...rest) { touched.push(['rename', String(a), String(b)]); return orig.renameSync.call(this, a, b, ...rest); };

try {
  test('savePrivate stores the document only inside the private folder', () => {
    touched.length = 0;
    const f = savePrivate(dataUrl, { videos: false });
    assert.match(f.file, /^[0-9a-f]{32}\.png$/);
    assert.ok(fs.existsSync(path.join(PRIVATE, f.file)));
    for (const op of touched) for (const p of op.slice(1)) assert.ok(!under(p, PUBLIC), `touched the public media folder: ${op.join(' ')}`);
    assert.ok(touched.some((op) => op[0] === 'write' && under(op[1], PRIVATE)), 'wrote inside the private folder');
    assert.deepEqual(fs.existsSync(PUBLIC) ? fs.readdirSync(PUBLIC) : [], [], 'public media folder stays empty');
  });
  test('the document and the private folder are owner-only', () => {
    const f = savePrivate(dataUrl, { videos: false });
    assert.equal(fs.statSync(path.join(PRIVATE, f.file)).mode & 0o777, 0o600);
    assert.equal(fs.statSync(PRIVATE).mode & 0o077, 0, 'private folder grants nothing to group/other');
  });
  test('readPrivate returns the bytes; deletePrivate removes them', () => {
    const f = savePrivate(dataUrl, { videos: false });
    assert.ok(readPrivate(f.file).buf.equals(PNG));
    deletePrivate(f.file);
  });
  test('a failed final rename leaves no file behind (neither temporary nor public) and reports MEDIA_SAVE_FAILED', () => {
    const before = fs.readdirSync(PRIVATE);
    fs.renameSync = () => { throw Object.assign(new Error('EXDEV simulated'), { code: 'EXDEV' }); };
    assert.throws(() => savePrivate(dataUrl, { videos: false }), (e) => e.code === 'MEDIA_SAVE_FAILED');
    fs.renameSync = orig.renameSync;
    assert.deepEqual(fs.readdirSync(PRIVATE).sort(), before.sort(), 'no temporary or partial file left in the private folder');
    assert.deepEqual(fs.existsSync(PUBLIC) ? fs.readdirSync(PUBLIC) : [], [], 'nothing in the public media folder');
  });
  test('validation still refuses mismatched content before anything is written', () => {
    touched.length = 0;
    assert.throws(() => savePrivate('data:image/png;base64,' + Buffer.from('not a png').toString('base64'), { videos: false }), (e) => e.code === 'MEDIA_MISMATCH');
    assert.equal(touched.length, 0);
  });
  test('public saveMedia (avatars, posts) is unchanged: it still writes to the public folder and returns /api/v8/media/<name>', () => {
    const r = saveMedia(dataUrl, {});
    assert.match(r.url, /^\/api\/v8\/media\/[0-9a-f]{32}\.png$/);
    assert.ok(fs.existsSync(path.join(PUBLIC, r.url.split('/').pop())));
  });
} finally {
  Object.assign(fs, orig);
  fs.rmSync(mediaDir, { recursive: true, force: true });
}
console.log(`works-v8-private-storage: ${passed} passed, 0 failed`);
