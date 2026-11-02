// Q-010-REV1-R1 A: no-follow hardening for private document stores (worker ID photos, live selfies, KYC documents).
//
// `fs.mkdirSync(dir, { recursive: true, mode })` never tightens a folder that already exists, and `chmodSync` / `statSync`
// follow symbolic links. A store created before Q-010-R2, or one where a link was planted, could therefore stay
// group/world-readable or point permission changes at a file outside the store. This module:
//   - creates the store owner-only when it is missing;
//   - refuses (fails closed) when the store itself is a symbolic link, is not a directory, or is owned by another account;
//   - tightens the store to 0700 and every regular file in it to 0600 through a descriptor opened with O_NOFOLLOW
//     (fchmod on the opened inode, re-checked against lstat), so a link is never followed and no content is read,
//     rewritten, moved or deleted;
//   - descends into sub-folders with the same rules (bounded depth);
//   - records every unsafe entry (symbolic link, file owned by another account, hard-linked file, device / FIFO / socket)
//     without touching it, and then fails closed with MEDIA_STORAGE_UNSAFE after the safe entries were tightened.
//
// POSIX only. On Windows, POSIX mode bits do not describe access (NTFS ACLs do) and O_NOFOLLOW does not exist.
// Q-010-REV2-R1 A: Windows therefore FAILS CLOSED. No verified ACL / no-follow implementation exists, so every private
// store reports MEDIA_STORAGE_UNSAFE (reason WINDOWS_ACL_UNVERIFIED): uploads are refused, reads return nothing and
// deletes do nothing. The store is neither created nor touched, so historical media stays exactly as found. A controlled
// error is NOT a claim of Windows ACL security. Authentication and features without private documents are unaffected.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const C = fs.constants;
// Evaluated per call (not cached at load) so the Windows branch can be exercised with a controlled platform simulation.
const isPosix = () => process.platform !== 'win32';
const windowsIssue = () => [{ path: '.', reason: 'WINDOWS_ACL_UNVERIFIED' }];
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;
const MAX_DEPTH = 8;

class PrivateStorageUnsafeError extends Error {
  constructor(store, issues) {
    super('Private document storage is not in a safe state.');
    this.name = 'PrivateStorageUnsafeError';
    this.code = 'MEDIA_STORAGE_UNSAFE';
    this.store = store;
    this.issues = issues; // [{ path (relative to the store), reason }]
  }
}

const ownUid = () => (typeof process.getuid === 'function' ? process.getuid() : null);

// Tighten one inode through a no-follow descriptor. `expect` is the lstat result the caller classified; the descriptor
// must be the same inode (dev + ino) or the entry changed underneath us and is reported instead of touched.
function fchmodNoFollow(full, expect, wantMode, isDir) {
  const flags = C.O_RDONLY | C.O_NOFOLLOW | C.O_NONBLOCK | (isDir ? C.O_DIRECTORY : 0);
  const fd = fs.openSync(full, flags);
  try {
    const st = fs.fstatSync(fd);
    if (st.dev !== expect.dev || st.ino !== expect.ino || (isDir ? !st.isDirectory() : !st.isFile())) return 'CHANGED_DURING_CHECK';
    if ((st.mode & 0o7777) !== wantMode) fs.fchmodSync(fd, wantMode);
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function classify(st, uid) {
  if (st.isSymbolicLink()) return 'SYMLINK';
  if (uid !== null && st.uid !== uid) return 'FOREIGN_OWNER';
  if (st.isDirectory()) return null;
  if (!st.isFile()) return 'SPECIAL_FILE';
  if (st.nlink > 1) return 'HARDLINK'; // tightening would also change the other name(s) of this inode
  return null;
}

function walk(root, rel, depth, uid, report) {
  const dir = rel ? path.join(root, rel) : root;
  let entries;
  try { entries = fs.readdirSync(dir); } catch (e) { report.issues.push({ path: rel || '.', reason: 'UNREADABLE', errno: e.code }); return; }
  for (const name of entries) {
    const relPath = rel ? path.join(rel, name) : name;
    const full = path.join(dir, name);
    let st;
    try { st = fs.lstatSync(full); } catch (e) { if (e.code !== 'ENOENT') report.issues.push({ path: relPath, reason: 'UNREADABLE', errno: e.code }); continue; }
    const reason = classify(st, uid);
    if (reason) { report.issues.push({ path: relPath, reason }); continue; }
    try {
      if (st.isDirectory()) {
        if (depth >= MAX_DEPTH) { report.issues.push({ path: relPath, reason: 'TOO_DEEP' }); continue; }
        const r = fchmodNoFollow(full, st, DIR_MODE, true);
        if (r) { report.issues.push({ path: relPath, reason: r }); continue; }
        report.dirs++;
        walk(root, relPath, depth + 1, uid, report);
      } else {
        const r = fchmodNoFollow(full, st, FILE_MODE, false);
        if (r) report.issues.push({ path: relPath, reason: r });
        else report.files++;
      }
    } catch (e) {
      // ELOOP = the entry became a link after lstat; anything else is an operating-system refusal. Never retried with a
      // following call.
      report.issues.push({ path: relPath, reason: e.code === 'ELOOP' ? 'SYMLINK' : 'CHMOD_FAILED', errno: e.code });
    }
  }
}

// Validate and tighten a private store. Returns a report. Throws PrivateStorageUnsafeError when anything unsafe was
// found (after tightening the safe entries) and logs one operational line (code, store, reasons, relative entry names;
// never file contents).
function hardenPrivateDir(store, { label = path.basename(store), logger = console, create = true } = {}) {
  const report = { store, label, posix: isPosix(), aclVerified: false, dirs: 0, files: 0, issues: [] };
  if (!report.posix) throw fail(store, label, windowsIssue(), logger, report); // fail closed; nothing created or changed
  const uid = ownUid();
  let st;
  try { st = fs.lstatSync(store); } catch (e) {
    if (e.code !== 'ENOENT' || !create) throw fail(store, label, [{ path: '.', reason: 'UNREADABLE', errno: e.code }], logger);
    fs.mkdirSync(store, { recursive: true, mode: DIR_MODE });
    st = fs.lstatSync(store);
  }
  if (st.isSymbolicLink()) throw fail(store, label, [{ path: '.', reason: 'SYMLINK' }], logger);
  if (!st.isDirectory()) throw fail(store, label, [{ path: '.', reason: 'NOT_DIRECTORY' }], logger);
  if (uid !== null && st.uid !== uid) throw fail(store, label, [{ path: '.', reason: 'FOREIGN_OWNER' }], logger);
  try {
    const r = fchmodNoFollow(store, st, DIR_MODE, true);
    if (r) throw fail(store, label, [{ path: '.', reason: r }], logger);
  } catch (e) {
    if (e instanceof PrivateStorageUnsafeError) throw e;
    throw fail(store, label, [{ path: '.', reason: e.code === 'ELOOP' ? 'SYMLINK' : 'CHMOD_FAILED', errno: e.code }], logger);
  }
  report.dirs++;
  walk(store, '', 1, uid, report);
  if (report.issues.length) throw fail(store, label, report.issues, logger, report);
  return report;
}

// Cheap per-operation check of the store folder itself (no directory listing): not a link, a directory, ours, and
// owner-only. Used before every private read and write after the start-up hardening.
function assertPrivateDirSafe(store, { label = path.basename(store), logger = console } = {}) {
  if (!isPosix()) throw fail(store, label, windowsIssue(), logger);
  let st;
  try { st = fs.lstatSync(store); } catch (e) { throw fail(store, label, [{ path: '.', reason: 'UNREADABLE', errno: e.code }], logger); }
  const uid = ownUid();
  const reason = st.isSymbolicLink() ? 'SYMLINK' : !st.isDirectory() ? 'NOT_DIRECTORY' : uid !== null && st.uid !== uid ? 'FOREIGN_OWNER' : (st.mode & 0o077) ? 'PERMISSIVE_MODE' : null;
  if (reason) throw fail(store, label, [{ path: '.', reason }], logger);
  return true;
}

// Read one regular file from a private store without following a link and without accepting anything that is not a
// regular file owned by this account. Returns a Buffer, or null (the caller's "not found").
function readPrivateFileNoFollow(store, name) {
  if (!isPosix()) throw new PrivateStorageUnsafeError(store, windowsIssue()); // never opened without a no-follow guarantee
  const fd = fs.openSync(path.join(store, name), C.O_RDONLY | C.O_NOFOLLOW | C.O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    const uid = ownUid();
    if (!st.isFile() || (uid !== null && st.uid !== uid)) return null;
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function fail(store, label, issues, logger, report) {
  const err = new PrivateStorageUnsafeError(store, issues);
  if (report) err.report = report;
  const summary = issues.slice(0, 20).map((i) => `${i.path}:${i.reason}${i.errno ? `(${i.errno})` : ''}`).join(', ');
  const windows = issues.some((i) => i.reason === 'WINDOWS_ACL_UNVERIFIED');
  if (windows && logger && logger.error) { logger.error(`[private-storage] MEDIA_STORAGE_UNSAFE ${label} (${store}): .:WINDOWS_ACL_UNVERIFIED. Windows host: no verified NTFS ACL / no-follow implementation, so private uploads, reads and deletes for this store are refused. Nothing in the store was created or changed.`); return err; }
  if (logger && logger.error) logger.error(`[private-storage] MEDIA_STORAGE_UNSAFE ${label} (${store}): ${issues.length} issue(s): ${summary}${issues.length > 20 ? ', ...' : ''}. Private uploads and reads for this store are refused until an operator fixes it.`);
  return err;
}

module.exports = { hardenPrivateDir, assertPrivateDirSafe, readPrivateFileNoFollow, PrivateStorageUnsafeError, isPosix, DIR_MODE, FILE_MODE };
