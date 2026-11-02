// Q-010-R2 N2 — production KYC stores are owner-only on disk: legacy worker application uploads (ID, selfie, certificates)
// and vendor KYC documents are written 0600 in 0700 folders, and files stored before the change are tightened at start.
// Runs the real functions from server.js (extracted by name) against a temporary folder. No database needed.
//   node backend/tests/kyc-private-permissions.test.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
function extract(name) {
  const i = src.indexOf(`function ${name}(`); assert.ok(i > 0, `${name} found in server.js`);
  let depth = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) { if (src[k] === '{') depth++; else if (src[k] === '}' && --depth === 0) return src.slice(i, k + 1); }
  throw new Error('unbalanced ' + name);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'q010r2-kyc-'));
const WORKER_UPLOAD_DIR = path.join(root, 'worker_applications'), VENDOR_KYC_UPLOAD_DIR = path.join(root, 'vendor_kyc_private');
fs.mkdirSync(WORKER_UPLOAD_DIR, { mode: 0o755 }); fs.mkdirSync(VENDOR_KYC_UPLOAD_DIR, { mode: 0o755 });
const old = path.join(WORKER_UPLOAD_DIR, 'WAP1_kycDocumentFile_1.jpg'); fs.writeFileSync(old, 'old', { mode: 0o644 }); fs.chmodSync(old, 0o644);
const safeUploadName = (n) => path.basename(String(n || ''));
// Q-010-REV1-R1 A: tightenPrivateUploadDir now delegates to the no-follow module and the save functions check the store
// first, so the harness injects that module and extracts the readiness check alongside.
const { hardenPrivateDir, assertPrivateDirSafe } = require('../private-dir-hardening.cjs');
const quiet = { log() {}, warn() {}, error() {} };
const fns = new Function('fs', 'path', 'WORKER_UPLOAD_DIR', 'VENDOR_KYC_UPLOAD_DIR', 'safeUploadName', 'hardenPrivateDir', 'assertPrivateDirSafe',
  `const privateUploadDirUnsafe=new Set();\n${extract('tightenPrivateUploadDir')}\n${extract('assertPrivateUploadDirReady')}\n${extract('savePrivateDataFile')}\n${extract('saveVendorKycFile')}\nreturn { tightenPrivateUploadDir, savePrivateDataFile, saveVendorKycFile };`)(fs, path, WORKER_UPLOAD_DIR, VENDOR_KYC_UPLOAD_DIR, safeUploadName,
  (d, o) => hardenPrivateDir(d, { ...o, logger: quiet }), (d, o) => assertPrivateDirSafe(d, { ...o, logger: quiet }));
const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
const mode = (p) => fs.statSync(p).mode & 0o777;
let passed = 0; const test = (n, f) => { f(); passed++; console.log('ok  ', n); };
try {
  test('files stored before the change and their folder are tightened at start', () => {
    fns.tightenPrivateUploadDir(WORKER_UPLOAD_DIR);
    assert.equal(mode(old), 0o600); assert.equal(mode(WORKER_UPLOAD_DIR), 0o700);
  });
  test('a new legacy worker KYC upload is written owner-only (0600)', () => {
    const name = fns.savePrivateDataFile('WAP2', 'kycDocumentFile', { dataUrl: png });
    assert.equal(mode(path.join(WORKER_UPLOAD_DIR, name)), 0o600);
  });
  test('a new vendor KYC document is written owner-only (0600) and its folder tightened', () => {
    fns.tightenPrivateUploadDir(VENDOR_KYC_UPLOAD_DIR);
    const name = fns.saveVendorKycFile('VND1', { dataUrl: png });
    assert.equal(mode(path.join(VENDOR_KYC_UPLOAD_DIR, name)), 0o600); assert.equal(mode(VENDOR_KYC_UPLOAD_DIR), 0o700);
  });
  test('validation is unchanged (type and size limits still refuse before writing)', () => {
    assert.throws(() => fns.saveVendorKycFile('VND1', { dataUrl: 'data:text/html;base64,PGI+' }), /JPG, PNG, WEBP or PDF/);
    assert.throws(() => fns.savePrivateDataFile('WAP3', 'kycDocumentFile', { dataUrl: 'data:image/png;base64,' + Buffer.alloc(3 * 1024 * 1024 + 1).toString('base64') }), /under 3 MB/);
  });
  if (process.platform !== 'win32') {
    test('Q-010-REV1-R1 A: a symlink in a KYC store is not followed (target keeps its mode) and new uploads fail closed', () => {
      const target = path.join(root, 'outside.txt'); fs.writeFileSync(target, 'outside'); fs.chmodSync(target, 0o644);
      fs.symlinkSync(target, path.join(VENDOR_KYC_UPLOAD_DIR, 'planted.jpg'));
      assert.equal(fns.tightenPrivateUploadDir(VENDOR_KYC_UPLOAD_DIR), false);
      assert.equal(mode(target), 0o644); assert.equal(fs.readFileSync(target, 'utf8'), 'outside');
      assert.throws(() => fns.saveVendorKycFile('VND2', { dataUrl: png }), (e) => e.code === 'MEDIA_STORAGE_UNSAFE');
      fs.unlinkSync(path.join(VENDOR_KYC_UPLOAD_DIR, 'planted.jpg'));
      assert.equal(mode(path.join(VENDOR_KYC_UPLOAD_DIR, fns.saveVendorKycFile('VND2', { dataUrl: png }))), 0o600, 'recovers once the operator removes the link');
    });
  } else console.log('skip  symlink case (POSIX only; Windows ACLs not verified)');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
console.log(`kyc-private-permissions: ${passed} passed, 0 failed`);
