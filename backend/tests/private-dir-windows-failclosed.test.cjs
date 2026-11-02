// Q-010-REV2-R1 A — regression: the Windows branch of the private-storage helper FAILS CLOSED.
// No verified NTFS ACL / no-follow implementation exists, so on win32 every private store must refuse uploads, return no
// data on reads, delete nothing, leave historical media (and its permissions) exactly as found, log a safe diagnostic and
// return a sanitized error, while public media and other features keep working.
//
// Runs on every platform. On Linux/macOS the Windows branch is exercised by a CONTROLLED PLATFORM SIMULATION
// (process.platform is redefined to 'win32' around each check; the real filesystem stays POSIX). This proves the branch's
// control flow is fail-closed. It does NOT test NTFS, Windows ACLs or Windows symlink/junction semantics, and a controlled
// error is not a claim of Windows ACL security. No database needed.
//   node backend/tests/private-dir-windows-failclosed.test.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorksV8Support } = require('../works-v8-support.cjs');
const H = require('../private-dir-hardening.cjs');

const REAL_PLATFORM = Object.getOwnPropertyDescriptor(process, 'platform');
const SIMULATED = process.platform !== 'win32';
function asWindows(fn) {
  if (SIMULATED) Object.defineProperty(process, 'platform', { ...REAL_PLATFORM, value: 'win32' });
  try { return fn(); } finally { if (SIMULATED) Object.defineProperty(process, 'platform', REAL_PLATFORM); }
}
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const dataUrl = 'data:image/png;base64,' + PNG.toString('base64');
const DOC = 'a'.repeat(32) + '.png';
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '|', String(e && e.message).split('\n')[0]); } };
const stat = (p) => { const s = fs.lstatSync(p); return { mode: s.mode & 0o7777, mtimeMs: s.mtimeMs, size: s.size }; };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'q010rev2a-'));
const logs = [];
const logger = { log() {}, warn: (m) => logs.push(String(m)), error: (m) => logs.push(String(m)) };
console.log(SIMULATED ? `mode: controlled win32 simulation on ${REAL_PLATFORM.value}` : 'mode: real win32 host');
try {
  // Historical store as an older deployment left it (seeded with the real platform's filesystem calls).
  const mediaDir = path.join(root, 'data'); const store = path.join(mediaDir, 'v8-private');
  fs.mkdirSync(store, { recursive: true });
  fs.writeFileSync(path.join(store, DOC), PNG);
  if (SIMULATED) { fs.chmodSync(store, 0o755); fs.chmodSync(path.join(store, DOC), 0o644); }
  const before = { dir: stat(store), doc: stat(path.join(store, DOC)), list: fs.readdirSync(store).sort() };

  const sup = asWindows(() => createWorksV8Support({ pool: { query: async () => ({ rows: [] }) }, sendJSON: () => {}, getBody: async () => ({}), getSessionUserFromRequest: async () => null, rateLimit: () => ({ allowed: true }), mediaDir, sandboxEnabled: () => false, logger }));
  const { savePrivate, readPrivate, deletePrivate, saveMedia } = sup.helpers;

  test('Windows: private upload is refused with a sanitized 503 MEDIA_STORAGE_UNSAFE (no path, no OS detail)', () => asWindows(() => {
    assert.throws(() => savePrivate(dataUrl, { videos: false }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE' && e.status === 503 && e.message === 'Secure document storage is unavailable right now. Please try again later.');
  }));
  test('Windows: private read of an existing document returns no data', () => asWindows(() => assert.equal(readPrivate(DOC), null)));
  test('Windows: delete of an existing document does nothing', () => asWindows(() => { deletePrivate(DOC); }));
  test('Windows: historical media unchanged: same files, bytes, size, mtime and permissions; nothing written', () => {
    assert.deepEqual(fs.readdirSync(store).sort(), before.list);
    assert.deepEqual(stat(store), before.dir);
    assert.deepEqual(stat(path.join(store, DOC)), before.doc);
    assert.ok(fs.readFileSync(path.join(store, DOC)).equals(PNG));
  });
  test('Windows: safe operator diagnostic logged (MEDIA_STORAGE_UNSAFE .:WINDOWS_ACL_UNVERIFIED, no file contents)', () => {
    assert.ok(logs.some((l) => l.includes('MEDIA_STORAGE_UNSAFE') && l.includes('WINDOWS_ACL_UNVERIFIED')), logs.join(' | '));
    assert.ok(!logs.some((l) => l.includes(PNG.toString('base64')) || l.includes(PNG.toString('hex'))));
  });
  test('Windows: unrelated public media (avatars, posts) still works', () => asWindows(() => {
    assert.match(saveMedia(dataUrl, {}).url, /^\/api\/v8\/media\/[0-9a-f]{32}\.png$/);
  }));
  test('Windows: helper API fails closed at every entry point and never creates a missing store', () => asWindows(() => {
    const missing = path.join(root, 'never-created');
    assert.throws(() => H.hardenPrivateDir(missing, { logger: null }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE' && e.issues[0].reason === 'WINDOWS_ACL_UNVERIFIED');
    assert.equal(fs.existsSync(missing), false);
    assert.throws(() => H.assertPrivateDirSafe(store, { logger: null }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE');
    assert.throws(() => H.readPrivateFileNoFollow(store, DOC), (e) => e.code === 'MEDIA_STORAGE_UNSAFE');
  }));

  // server.js KYC stores (worker applications, vendor KYC): the real functions, extracted by name.
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const extract = (name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, name); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } throw new Error(name); };
  const W = path.join(root, 'worker_applications'), V = path.join(root, 'vendor_kyc_private');
  for (const d of [W, V]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'OLD_kyc_1.jpg'), 'historical'); }
  const kb = { w: fs.readdirSync(W), wDoc: stat(path.join(W, 'OLD_kyc_1.jpg')), v: fs.readdirSync(V) };
  const quiet = { log() {}, warn() {}, error() {} };
  const fns = new Function('fs', 'path', 'WORKER_UPLOAD_DIR', 'VENDOR_KYC_UPLOAD_DIR', 'safeUploadName', 'hardenPrivateDir', 'assertPrivateDirSafe',
    `const privateUploadDirUnsafe=new Set();\n${extract('tightenPrivateUploadDir')}\n${extract('assertPrivateUploadDirReady')}\n${extract('removePrivateApplicationFiles')}\n${extract('savePrivateDataFile')}\n${extract('saveVendorKycFile')}\nreturn { tightenPrivateUploadDir, removePrivateApplicationFiles, savePrivateDataFile, saveVendorKycFile };`)(
    fs, path, W, V, (n) => path.basename(String(n || '')), (d, o) => H.hardenPrivateDir(d, { ...o, logger: quiet }), (d, o) => H.assertPrivateDirSafe(d, { ...o, logger: quiet }));
  const png = 'data:image/png;base64,' + PNG.toString('base64');
  test('Windows (server.js): start-up tightening reports the KYC stores unsafe', () => asWindows(() => {
    assert.equal(fns.tightenPrivateUploadDir(W), false); assert.equal(fns.tightenPrivateUploadDir(V), false);
  }));
  test('Windows (server.js): worker and vendor KYC uploads are refused (MEDIA_STORAGE_UNSAFE, fixed message), nothing written', () => asWindows(() => {
    assert.throws(() => fns.savePrivateDataFile('WAP9', 'kyc', { dataUrl: png }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE' && !/[\\/]/.test(e.message));
    assert.throws(() => fns.saveVendorKycFile('VND9', { dataUrl: png }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE');
    assert.deepEqual(fs.readdirSync(W), kb.w); assert.deepEqual(fs.readdirSync(V), kb.v);
  }));
  test('Windows (server.js): staged-file removal cannot delete through an unsafe store; historical file unchanged', () => asWindows(() => {
    fns.removePrivateApplicationFiles(['OLD_kyc_1.jpg']);
    assert.ok(fs.existsSync(path.join(W, 'OLD_kyc_1.jpg'))); assert.deepEqual(stat(path.join(W, 'OLD_kyc_1.jpg')), kb.wDoc);
  }));
  if (SIMULATED) test('control: back on the real POSIX platform the same store hardens and private storage works again', () => {
    const f = savePrivate(dataUrl, { videos: false });
    assert.equal(fs.lstatSync(path.join(store, f.file)).mode & 0o777, 0o600);
    assert.ok(readPrivate(DOC).buf.equals(PNG));
  });
} finally {
  if (SIMULATED) Object.defineProperty(process, 'platform', REAL_PLATFORM);
  fs.rmSync(root, { recursive: true, force: true });
}
console.log(`private-dir-windows-failclosed: ${passed} passed, ${failed} failed (${SIMULATED ? 'simulated win32 control flow; NTFS/ACLs not tested' : 'real win32; NTFS ACLs still not verified'})`);
process.exit(failed ? 1 : 0);
