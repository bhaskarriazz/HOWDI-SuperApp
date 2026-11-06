'use strict';
// School video — pluggable media storage.
//
// Drivers:
//   'local'  private directory on this server (beta and tests). Files are written 0600 under a directory that must be
//            outside any web root. Nothing is served directly: clients only ever receive short-lived signed tokens.
//   's3'     declared for the production path. It is NOT activated: it refuses every call until an approved provider,
//            bucket and budget exist (no public cloud spend is authorised by this slice).
//
// Storage keys look like t/<tenantId>/v/<versionId>/<kind>. They are never returned to clients.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_RE = /^t\/[0-9]+\/v\/[0-9]+\/[a-z]+$/;
const HEAD_BYTES = 64;

class StorageError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Magic-byte checks. The declared mime type alone is never trusted.
function headCheckFor(kind, mime) {
  return function checkHead(head) {
    if (kind === 'video') {
      if (mime === 'video/mp4' && head.length >= 12 && head.subarray(4, 8).toString('latin1') === 'ftyp') return;
      if (mime === 'video/webm' && head.length >= 4 && head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return;
      throw new StorageError('INVALID_SIGNATURE', 'The file content does not match its declared type.');
    }
    const text = head.toString('utf8').replace(/^﻿/, '');
    if (/^WEBVTT(\s|$)/.test(text)) return;
    throw new StorageError('INVALID_SIGNATURE', 'The caption file must be WebVTT.');
  };
}

function createLocalStorage({ root }) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new Error('local media root must be an absolute path');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const rootReal = fs.realpathSync(root);

  function resolveKey(key) {
    if (typeof key !== 'string' || !KEY_RE.test(key)) throw new StorageError('BAD_KEY', 'invalid storage key');
    const p = path.join(rootReal, key);
    if (!p.startsWith(rootReal + path.sep)) throw new StorageError('BAD_KEY', 'invalid storage key');
    return p;
  }

  return {
    driver: 'local',
    // Streams an async iterable of Buffers to `key`. Enforces maxBytes while streaming, checks the magic bytes on the
    // first chunk, and writes to a temporary file that is renamed only when the whole upload is good.
    async write(key, source, { maxBytes, checkHead }) {
      const finalPath = resolveKey(key);
      const partPath = `${finalPath}.part-${crypto.randomBytes(6).toString('hex')}`;
      fs.mkdirSync(path.dirname(finalPath), { recursive: true, mode: 0o700 });
      const hash = crypto.createHash('sha256');
      let bytes = 0;
      let head = Buffer.alloc(0);
      let headChecked = false;
      let fh = null;
      try {
        fh = await fs.promises.open(partPath, 'wx', 0o600);
        for await (const chunk of source) {
          bytes += chunk.length;
          if (bytes > maxBytes) throw new StorageError('TOO_LARGE', 'The file is larger than the size you declared.');
          if (!headChecked) {
            head = Buffer.concat([head, chunk]).subarray(0, HEAD_BYTES);
            if (head.length >= HEAD_BYTES) { checkHead(head); headChecked = true; }
          }
          hash.update(chunk);
          await fh.write(chunk);
        }
        if (bytes === 0) throw new StorageError('EMPTY', 'The file is empty.');
        if (!headChecked) checkHead(head);
        await fh.close();
        fh = null;
        await fs.promises.rename(partPath, finalPath);
        return { bytes, sha256: hash.digest('hex') };
      } catch (e) {
        if (fh) await fh.close().catch(() => {});
        await fs.promises.unlink(partPath).catch(() => {});
        throw e;
      }
    },
    async open(key, { start, end } = {}) {
      const p = resolveKey(key);
      const st = await fs.promises.stat(p);
      return { size: st.size, stream: fs.createReadStream(p, { start, end }) };
    },
    async remove(key) {
      await fs.promises.unlink(resolveKey(key)).catch(() => {});
    },
  };
}

function createS3Storage() {
  const refuse = async () => { throw new StorageError('NOT_CONFIGURED', 'Cloud media storage is not activated.'); };
  return { driver: 's3', write: refuse, open: refuse, remove: refuse };
}

function createStorage(cfg = {}) {
  if (cfg.driver === 'local') return createLocalStorage(cfg);
  if (cfg.driver === 's3') return createS3Storage();
  throw new Error('unknown school video storage driver');
}

module.exports = { createStorage, createLocalStorage, createS3Storage, StorageError, headCheckFor, KEY_RE };
