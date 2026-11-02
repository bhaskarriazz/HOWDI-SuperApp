// Q-010-REV1-R1 A — regression: an EXISTING permissive private store (works v8-private) and the documents already in it
// are tightened safely: folder 0700, files 0600, contents / names / mtimes unchanged, nothing deleted, links never followed,
// and every unsafe condition (symbolic link inside or as the store, foreign owner, hard link, FIFO) fails closed with
// MEDIA_STORAGE_UNSAFE and an operational log line. No database needed.
//   node backend/tests/private-dir-hardening.test.cjs
//
// POSIX ONLY. These checks verify POSIX mode bits and O_NOFOLLOW behaviour on Linux/macOS. On Windows the test exits
// with an explicit SKIP: mode bits do not describe NTFS access, and nothing here verifies Windows ACLs.
'use strict';
if (process.platform === 'win32') {
  console.log('SKIP private-dir-hardening: POSIX permission test; the Windows fail-closed branch is covered by private-dir-windows-failclosed.test.cjs (Windows ACLs are not verified)');
  process.exit(0);
}
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createWorksV8Support } = require('../works-v8-support.cjs');
const { hardenPrivateDir, readPrivateFileNoFollow } = require('../private-dir-hardening.cjs');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const dataUrl = 'data:image/png;base64,' + PNG.toString('base64');
const DOC = 'a'.repeat(32) + '.png';
const mode = (p) => fs.lstatSync(p).mode & 0o777;
const IS_ROOT = typeof process.getuid === 'function' && process.getuid() === 0;
let passed = 0, failed = 0, skipped = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '|', e.message.split('\n')[0]); }
};
const skip = (name, why) => { skipped++; console.log('skip', name, '|', why); };

const roots = [];
function fresh() { const r = fs.mkdtempSync(path.join(os.tmpdir(), 'q010rev1a-')); roots.push(r); return r; }
// Seed a historical store the way pre-R2 code (or a default umask) left it: 0755 folder, 0644 documents.
function seedStore(mediaDir) {
  const store = path.join(mediaDir, 'v8-private');
  fs.mkdirSync(store, { mode: 0o755 }); fs.chmodSync(store, 0o755);
  fs.writeFileSync(path.join(store, DOC), PNG); fs.chmodSync(path.join(store, DOC), 0o644);
  fs.mkdirSync(path.join(store, 'legacy')); fs.chmodSync(path.join(store, 'legacy'), 0o755);
  fs.writeFileSync(path.join(store, 'legacy', 'old-selfie.jpg'), 'historical-bytes'); fs.chmodSync(path.join(store, 'legacy', 'old-selfie.jpg'), 0o644);
  return store;
}
function snapshot(dir) {
  const out = {};
  (function walk(d, rel) {
    for (const n of fs.readdirSync(d).sort()) {
      const full = path.join(d, n), r = rel ? `${rel}/${n}` : n, st = fs.lstatSync(full);
      out[r] = st.isSymbolicLink() ? `link:${fs.readlinkSync(full)}` : st.isDirectory() ? 'dir' : st.isFile() ? `file:${fs.readFileSync(full).toString('hex')}:${st.mtimeMs}` : 'special';
      if (st.isDirectory() && !st.isSymbolicLink()) walk(full, r);
    }
  })(dir, '');
  return out;
}
function support(mediaDir) {
  const logs = [];
  const logger = { log() {}, warn: (m) => logs.push(String(m)), error: (m) => logs.push(String(m)) };
  const sup = createWorksV8Support({ pool: { query: async () => ({ rows: [] }) }, sendJSON: () => {}, getBody: async () => ({}), getSessionUserFromRequest: async () => null, rateLimit: () => ({ allowed: true }), mediaDir, sandboxEnabled: () => false, logger });
  return { sup, logs, ...sup.helpers };
}

try {
  // ---- 1. safe hardening of a permissive historical store ----
  {
    const mediaDir = fresh(), store = seedStore(mediaDir), before = snapshot(store);
    const { readPrivate, logs } = support(mediaDir);
    test('existing permissive v8-private folder (0755) is tightened to 0700 at start', () => assert.equal(mode(store), 0o700));
    test('existing permissive document (0644) is tightened to 0600', () => assert.equal(mode(path.join(store, DOC)), 0o600));
    test('existing sub-folder and its document are tightened (0700 / 0600)', () => {
      assert.equal(mode(path.join(store, 'legacy')), 0o700);
      assert.equal(mode(path.join(store, 'legacy', 'old-selfie.jpg')), 0o600);
    });
    test('historical contents, names and modification times are unchanged; nothing deleted', () => assert.deepEqual(snapshot(store), before));
    test('the historical document is still readable through readPrivate', () => assert.ok(readPrivate(DOC).buf.equals(PNG)));
    test('a safe store logs no MEDIA_STORAGE_UNSAFE', () => assert.ok(!logs.some((l) => l.includes('MEDIA_STORAGE_UNSAFE'))));
  }

  // ---- 2. symbolic link inside the store ----
  {
    const mediaDir = fresh(), store = seedStore(mediaDir);
    const outside = path.join(mediaDir, 'outside-secret.txt'); fs.writeFileSync(outside, 'not-a-store-file'); fs.chmodSync(outside, 0o644);
    const linkName = 'b'.repeat(32) + '.png';
    fs.symlinkSync(outside, path.join(store, linkName));
    const before = snapshot(store);
    const { savePrivate, readPrivate, logs } = support(mediaDir);
    test('symlink inside the store: link target permissions are NOT changed (link not followed)', () => assert.equal(mode(outside), 0o644));
    test('symlink inside the store: link and target contents left exactly as found', () => {
      assert.equal(fs.readlinkSync(path.join(store, linkName)), outside);
      assert.equal(fs.readFileSync(outside, 'utf8'), 'not-a-store-file');
    });
    test('symlink inside the store: the safe entries were still tightened, nothing deleted', () => {
      assert.equal(mode(path.join(store, DOC)), 0o600); assert.equal(mode(store), 0o700);
      assert.deepEqual(snapshot(store), before);
    });
    test('symlink inside the store: fail-closed diagnostic MEDIA_STORAGE_UNSAFE names the entry and reason', () => {
      assert.ok(logs.some((l) => l.includes('MEDIA_STORAGE_UNSAFE') && l.includes(`${linkName}:SYMLINK`)), logs.join(' | '));
      assert.ok(!logs.some((l) => l.includes('not-a-store-file')), 'no file contents in logs');
    });
    test('symlink inside the store: new private uploads are refused (503 MEDIA_STORAGE_UNSAFE)', () => {
      assert.throws(() => savePrivate(dataUrl, { videos: false }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE' && e.status === 503 && !/v8-private|\//.test(e.message));
    });
    test('symlink inside the store: private reads are refused, including through the link', () => {
      assert.equal(readPrivate(DOC), null); assert.equal(readPrivate(linkName), null);
    });
    test('after an operator removes the link, the next private operation re-checks and succeeds', () => {
      fs.unlinkSync(path.join(store, linkName));
      const f = savePrivate(dataUrl, { videos: false });
      assert.equal(mode(path.join(store, f.file)), 0o600);
      assert.ok(readPrivate(DOC).buf.equals(PNG));
    });
  }

  // ---- 3. the store itself is a symbolic link ----
  {
    const mediaDir = fresh(), real = path.join(mediaDir, 'elsewhere');
    fs.mkdirSync(real); fs.chmodSync(real, 0o755);
    fs.writeFileSync(path.join(real, DOC), PNG); fs.chmodSync(path.join(real, DOC), 0o644);
    fs.symlinkSync(real, path.join(mediaDir, 'v8-private'));
    const { savePrivate, readPrivate, logs } = support(mediaDir);
    test('store is a symlink: the link target folder and its file keep their permissions (not followed)', () => {
      assert.equal(mode(real), 0o755); assert.equal(mode(path.join(real, DOC)), 0o644);
    });
    test('store is a symlink: fail closed (MEDIA_STORAGE_UNSAFE .:SYMLINK), uploads and reads refused', () => {
      assert.ok(logs.some((l) => l.includes('MEDIA_STORAGE_UNSAFE') && l.includes('.:SYMLINK')), logs.join(' | '));
      assert.throws(() => savePrivate(dataUrl, { videos: false }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE');
      assert.equal(readPrivate(DOC), null);
      assert.deepEqual(fs.readdirSync(real), [DOC], 'nothing written through the link');
    });
  }

  // ---- 4. hard link, FIFO, foreign owner ----
  {
    const mediaDir = fresh(), store = seedStore(mediaDir);
    const other = path.join(mediaDir, 'other-name.png'); fs.writeFileSync(other, PNG); fs.chmodSync(other, 0o644);
    fs.linkSync(other, path.join(store, 'c'.repeat(32) + '.png'));
    let fifo = false;
    try { execFileSync('mkfifo', [path.join(store, 'pipe')]); fifo = true; } catch { /* mkfifo unavailable */ }
    let foreign = false;
    if (IS_ROOT) { const f = path.join(store, 'd'.repeat(32) + '.png'); fs.writeFileSync(f, PNG); fs.chmodSync(f, 0o644); fs.chownSync(f, 65534, 65534); foreign = true; }
    const before = snapshot(store);
    const { logs } = support(mediaDir);
    const unsafe = logs.find((l) => l.includes('MEDIA_STORAGE_UNSAFE')) || '';
    test('hard-linked document: recorded as HARDLINK and its shared inode is not changed', () => {
      assert.ok(unsafe.includes('HARDLINK'), unsafe); assert.equal(mode(other), 0o644);
    });
    if (fifo) test('FIFO in the store: recorded as SPECIAL_FILE without opening it (no hang), left in place', () => {
      assert.ok(unsafe.includes('pipe:SPECIAL_FILE'), unsafe); assert.ok(fs.lstatSync(path.join(store, 'pipe')).isFIFO());
    });
    else skip('FIFO in the store', 'mkfifo not available on this host');
    if (foreign) test('document owned by another account: recorded as FOREIGN_OWNER, mode and owner unchanged', () => {
      const f = path.join(store, 'd'.repeat(32) + '.png');
      assert.ok(unsafe.includes('FOREIGN_OWNER'), unsafe); assert.equal(mode(f), 0o644); assert.equal(fs.lstatSync(f).uid, 65534);
    });
    else skip('document owned by another account', 'needs root to create a foreign-owned file');
    test('unsafe entries do not stop the safe ones being tightened; nothing deleted or rewritten', () => {
      assert.equal(mode(path.join(store, DOC)), 0o600); assert.deepEqual(snapshot(store), before);
    });
  }
  if (IS_ROOT) {
    const mediaDir = fresh(), store = seedStore(mediaDir);
    fs.chownSync(store, 65534, 65534);
    const { logs } = support(mediaDir);
    test('store folder owned by another account: fail closed (.:FOREIGN_OWNER), folder mode left 0755', () => {
      assert.ok(logs.some((l) => l.includes('.:FOREIGN_OWNER')), logs.join(' | ')); assert.equal(mode(store), 0o755);
      assert.equal(mode(path.join(store, DOC)), 0o644, 'contents of a foreign store are not touched');
    });
  } else skip('store folder owned by another account', 'needs root to create a foreign-owned folder');

  // ---- 5. module-level no-follow read and missing store ----
  {
    const mediaDir = fresh(), store = path.join(mediaDir, 's');
    fs.mkdirSync(store, { mode: 0o700 });
    const outside = path.join(mediaDir, 'x'); fs.writeFileSync(outside, 'outside');
    fs.symlinkSync(outside, path.join(store, DOC));
    test('readPrivateFileNoFollow refuses a symbolic link (ELOOP), never returns the target bytes', () => {
      assert.throws(() => readPrivateFileNoFollow(store, DOC), (e) => e.code === 'ELOOP');
    });
    test('a missing store is created owner-only (0700)', () => {
      const s2 = path.join(mediaDir, 'new-store'); const r = hardenPrivateDir(s2, { logger: null });
      assert.equal(mode(s2), 0o700); assert.equal(r.posix, true); assert.equal(r.issues.length, 0);
    });
  }
} finally {
  for (const r of roots) { try { execFileSync('chown', ['-R', String(process.getuid()), r]); } catch { /* not root */ } fs.rmSync(r, { recursive: true, force: true }); }
}
console.log(`private-dir-hardening: ${passed} passed, ${failed} failed, ${skipped} skipped (POSIX; Windows ACLs not covered)`);
process.exit(failed ? 1 : 0);
