'use strict';
const { mayAct: __mayAct } = require('./account-status.cjs');
// =====================================================================================================================
// HOWDI WORKS V8 — local support module (Founder-approved W1 backend recovery, 2026-10-10).
// works-v8.cjs and works-v8-onboarding.cjs are reused byte-for-byte from codex/shop-backend-reconciled @ c967dd1. In that
// lineage their helper contracts came from connect-v8._internal, connect-v8-messages._internal, connect-v8-community
// (notify) and connect-v8-rooms (wallet). This file carries VERBATIM copies of exactly those functions (source file and
// line numbers cited above each block) so the Works modules run without importing any of those modules. Nothing here is
// new logic. Money stays on the sandbox wallet table only; nothing calls a provider.
// =====================================================================================================================
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// ---- connect-v8.cjs lines 42, 46-52, 60-69, 72-101 (module-level helpers) ----

const HANDLE_RE = /^[a-z0-9._]{3,30}$/;

const { hardenPrivateDir, assertPrivateDirSafe, readPrivateFileNoFollow } = require('./private-dir-hardening.cjs');
function text(v, max = 200) {
  return String(v ?? '').normalize('NFKC').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
}
function oneLine(v, max = 200) { return text(v, max * 4).replace(/\s+/g, ' ').slice(0, max); }
function count(v) { const n = Math.floor(Number(v)); return Number.isFinite(n) && n >= 0 ? n : 0; }
function iso(v) { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; }
function mediaUrl(v, inlineMax = 16384) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (/^https?:\/\/[^\s"'<>\\]{1,2000}$/i.test(s)) return s;
  if (/^\/(?!\/)[^\s"'<>\\]{0,1999}$/.test(s)) return s;
  if (/^data:(image\/(png|jpe?g|webp|gif|svg\+xml)|video\/(mp4|webm));base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= inlineMax) return s;
  return null;
}
const AVATAR_MAX = 240000;
// Defence in depth: drop identity-bearing keys at any depth.
const FORBIDDEN_KEY_RE = /^(id|_id|pk|uuid|.*_id|.*Id|.*_uuid|.*Uuid|howdi_?id|master_?id|email|e_?mail|phone|mobile|address.*|pincode|lat|lng|session.*|token.*|password.*|internal.*)$/i;
function stripInternal(v) {
  if (Array.isArray(v)) return v.map(stripInternal);
  if (!v || typeof v !== 'object') return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) if (!FORBIDDEN_KEY_RE.test(k)) out[k] = stripInternal(x);
  return out;
}

function authorCols(uid, p) {
  return `COALESCE(NULLIF(${p}cp.public_username,''), NULLIF(${p}vp.public_username,'')) AS ${p}a_handle,
    COALESCE(NULLIF(${p}vp.display_name,''), NULLIF(${p}u.full_name,'')) AS ${p}a_name,
    COALESCE(NULLIF(${p}cp.profile_image,''), NULLIF(${p}cp.avatar_data,''), NULLIF(${p}vp.avatar_url,'')) AS ${p}a_avatar,
    (COALESCE(${p}cp.identity_verified,FALSE) OR LOWER(COALESCE(${p}vp.verified_status,''))='verified') AS ${p}a_verified,
    (COALESCE(${p}cp.creator_mode,FALSE) AND (EXISTS(SELECT 1 FROM howdi_connect_creator_plans ${p}pl WHERE ${p}pl.creator_user_id=${p}u.id AND ${p}pl.is_active=TRUE AND COALESCE(${p}pl.price,0)>0)
      OR EXISTS(SELECT 1 FROM howdi_connect_subscription_plans ${p}sp WHERE ${p}sp.creator_user_id=${p}u.id AND ${p}sp.is_active=TRUE AND ${p}sp.price_monthly>0))) AS ${p}a_premium,
    (${p}u.is_active IS TRUE AND UPPER(TRIM(COALESCE(${p}u.account_status,'')))='ACTIVE' AND COALESCE(${p}cp.discoverable,TRUE)) AS ${p}a_ok`;
}
function authorJoins(uid, p) {
  return `LEFT JOIN users ${p}u ON ${p}u.id=(${uid})
    LEFT JOIN howdi_connect_profiles ${p}cp ON ${p}cp.user_id=${p}u.id
    LEFT JOIN vibe_creator_profiles ${p}vp ON ${p}vp.user_id=${p}u.id::text`;
}
function authorDto(r, p = '') {
  const h = String(r[p + 'a_handle'] || '').toLowerCase();
  if (!HANDLE_RE.test(h) || /^\d+$/.test(h.replace(/[._]/g, ''))) return null;
  return {
    public_username: h,
    display_name: oneLine(r[p + 'a_name'], 80) || '@' + h,
    avatar_url: mediaUrl(r[p + 'a_avatar'], AVATAR_MAX),
    verified: r[p + 'a_verified'] === true,
    premium: r[p + 'a_premium'] === true,
  };
}
// viewer ↔ owner block in either direction (Connect profile blocks + Vibe creator blocks). viewer/owner are SQL exprs.
function blockedSql(viewer, owner) {
  return `EXISTS(SELECT 1 FROM howdi_connect_profile_blocks bb WHERE (bb.blocker_user_id=${viewer} AND bb.blocked_user_id=${owner}) OR (bb.blocker_user_id=${owner} AND bb.blocked_user_id=${viewer}))
    OR EXISTS(SELECT 1 FROM vibe_creator_blocks vb WHERE (vb.blocker_user_id=${viewer}::text AND vb.blocked_creator_user_id=${owner}::text) OR (vb.blocker_user_id=${owner}::text AND vb.blocked_creator_user_id=${viewer}::text))`;
}


function createWorksV8Support({ pool, sendJSON, getBody, getSessionUserFromRequest, rateLimit, mediaDir, sandboxEnabled, logger = console }) {
  // ---- connect-v8.cjs lines 215-229 (responders, session viewer, rate limiter) ----

  const noStore = (res) => { res.setHeader('Cache-Control', 'no-store'); };
  const ok = (res, body, http = 200) => { noStore(res); sendJSON(res, http, { status: 'success', ...stripInternal(body) }); };
  const fail = (res, http, code, message) => { noStore(res); sendJSON(res, http, { status: 'error', code, message }); };
  async function viewer(req) {
    let u = null;
    try { u = await getSessionUserFromRequest(req); } catch { u = null; }
    const id = Number(u && u.id);
    if (!__mayAct(u) || !Number.isSafeInteger(id) || id <= 0) return null;
    return { ...u, id };
  }
  function limited(res, key, n, ms) {
    const r = rateLimit(key, n, ms);
    if (r && r.allowed === false) { res.setHeader('Retry-After', String(Math.ceil((r.retryAfterMs || ms) / 1000))); fail(res, 429, 'RATE_LIMITED', 'Too many actions. Please wait a moment.'); return true; }
    return false;
  }

  // ---- connect-v8.cjs lines 111 and 259-292 (media save + private documents; PRIVATE_DIR is never served statically) ----
  const MEDIA_DIR = path.join(mediaDir, 'v8');
  try { fs.mkdirSync(MEDIA_DIR, { recursive: true }); } catch { /* created on first write */ }

  const MIME_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov' };
  const EXT_MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
  function validateMedia(dataUrl, { images = true, videos = true, maxImage = 5 * 1024 * 1024, maxVideo = 20 * 1024 * 1024 } = {}) {
    const m = String(dataUrl || '').match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
    if (!m) throw Object.assign(new Error('Choose a photo or video.'), { code: 'MEDIA_INVALID' });
    const mime = m[1].toLowerCase();
    const ext = MIME_EXT[mime];
    if (!ext || (mime.startsWith('image/') && !images) || (mime.startsWith('video/') && !videos)) throw Object.assign(new Error('That file type is not supported. Use JPG, PNG, WebP, MP4, WebM or MOV.'), { code: 'MEDIA_TYPE' });
    const raw = Buffer.from(m[2], 'base64');
    const max = mime.startsWith('video/') ? maxVideo : maxImage;
    if (raw.length > max) throw Object.assign(new Error(mime.startsWith('video/') ? `Videos can be up to ${Math.round(maxVideo / 1048576)} MB.` : `Images can be up to ${Math.round(maxImage / 1048576)} MB.`), { code: 'MEDIA_TOO_LARGE' });
    // magic-byte check: the declared type must match the content
    const head = raw.subarray(0, 12).toString('hex');
    const sniff = head.startsWith('ffd8ff') ? 'image/jpeg' : head.startsWith('89504e47') ? 'image/png' : (head.startsWith('52494646') && raw.subarray(8, 12).toString() === 'WEBP') ? 'image/webp'
      : raw.subarray(4, 8).toString() === 'ftyp' ? 'video/mp4' : head.startsWith('1a45dfa3') ? 'video/webm' : '';
    const family = (x) => (x === 'video/quicktime' ? 'video/mp4' : x);
    if (!sniff || family(sniff) !== family(mime)) throw Object.assign(new Error('The file content does not match its type.'), { code: 'MEDIA_MISMATCH' });
    return { raw, mime, ext };
  }
  function saveMedia(dataUrl, opts) {
    const { raw, mime, ext } = validateMedia(dataUrl, opts);
    const name = crypto.randomBytes(16).toString('hex') + ext;
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    fs.writeFileSync(path.join(MEDIA_DIR, name), raw);
    return { url: `/api/v8/media/${name}`, mime, size: raw.length, type: mime.startsWith('video/') ? 'video' : 'image', sha256: crypto.createHash('sha256').update(raw).digest('hex') };
  }
  // View-once media and identity documents (worker ID photo, live selfie) live outside the served media folder: they are only
  // ever read back through an authorised API call.
  // Q-010-R2 N2 (deviation from the verbatim connect-v8 copy): the file was first written into MEDIA_DIR (the folder the
  // Connect lineage serves at /api/v8/media/*) and then renamed, so an identity document transited — and on a failed rename
  // stayed in — the public folder. It is now written only inside PRIVATE_DIR: a temporary name created exclusively with
  // owner-only permissions, then an atomic rename within the same folder. Nothing private ever touches MEDIA_DIR.
  const PRIVATE_DIR = path.join(mediaDir, 'v8-private');
  // Q-010-REV1-R1 A: an existing store (and the documents already in it) is tightened at start through no-follow
  // descriptors (private-dir-hardening.cjs): folder 0700, files 0600, contents untouched, nothing deleted. A symbolic
  // link, foreign owner or special file makes the store fail closed: private saves and reads are refused with
  // MEDIA_STORAGE_UNSAFE (logged with the reason) until an operator fixes it; the next private operation re-checks.
  // Q-010-REV2-R1 A: on Windows the store always fails closed (WINDOWS_ACL_UNVERIFIED); no ACL safety is claimed.
  let privateStoreSafe = false;
  function ensurePrivateStore() {
    if (!privateStoreSafe) { hardenPrivateDir(PRIVATE_DIR, { label: 'works v8-private', logger }); privateStoreSafe = true; return; }
    try { assertPrivateDirSafe(PRIVATE_DIR, { label: 'works v8-private', logger }); } catch (e) { privateStoreSafe = false; throw e; }
  }
  try { ensurePrivateStore(); } catch { /* logged by the hardening module; private operations stay refused */ }
  function savePrivate(dataUrl, opts) {
    const { raw, mime, ext } = validateMedia(dataUrl, opts);
    const name = crypto.randomBytes(16).toString('hex') + ext;
    try { ensurePrivateStore(); } catch (e) {
      throw Object.assign(new Error('Secure document storage is unavailable right now. Please try again later.'), { code: 'MEDIA_STORAGE_UNSAFE', status: 503 });
    }
    const tmp = path.join(PRIVATE_DIR, `.${name}.${process.pid}.tmp`);
    try {
      fs.writeFileSync(tmp, raw, { flag: 'wx', mode: 0o600 });
      fs.renameSync(tmp, path.join(PRIVATE_DIR, name));
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* nothing to clean */ }
      throw Object.assign(new Error('We could not save that file. Please try again.'), { code: 'MEDIA_SAVE_FAILED', cause: e });
    }
    return { file: name, mime, size: raw.length, type: mime.startsWith('video/') ? 'video' : 'image' };
  }
  function readPrivate(name) {
    if (!/^[0-9a-f]{32}\.(jpg|png|webp|mp4|webm|mov)$/.test(String(name || ''))) return null;
    try { ensurePrivateStore(); } catch { return null; }
    // Q-010-REV1-R1 A: O_NOFOLLOW read; a symbolic link or a non-regular / foreign-owned entry is never served.
    try { const buf = readPrivateFileNoFollow(PRIVATE_DIR, name); return buf ? { buf, mime: EXT_MIME[path.extname(name)] } : null; } catch { return null; }
  }
  function deletePrivate(name) {
    if (!/^[0-9a-f]{32}\.(jpg|png|webp|mp4|webm|mov)$/.test(String(name || ''))) return;
    try { ensurePrivateStore(); } catch { return; } // an unsafe store is left exactly as found
    fs.rm(path.join(PRIVATE_DIR, name), { force: true }, () => {});
  }

  // ---- connect-v8-messages.cjs lines 39-42, 80-96, 250, 252-263 (public refs registry, HPay PIN check, text helpers) ----

  const text = (v, max) => String(v ?? '').normalize('NFKC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
  const line = (v, max) => text(v, max * 2).replace(/\s+/g, ' ').slice(0, max);
  const iso = (v) => { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
  const money = (n) => Math.round(Number(n || 0) * 100) / 100;
  const PFX = { CONV: 'CNV', CMSG: 'CMS', PAY: 'PAY', UTL: 'UTL', WBKG: 'BKG', WAPP: 'WAP', VAPP: 'VAP', SORD: 'ORD', SRET: 'RTN', LCRS: 'CRS', LLSN: 'LSN', RAPP: 'RAP', RRPT: 'RPT', LWRK: 'WRK' };
  const CODE = /^(CNV|CMS|PAY|UTL|BKG|WAP|VAP|ORD|RTN|CRS|LSN|RAP|RPT|WRK)-[0-9A-F]{12}$/;
  async function issue(type, keys) {
    const uniq = [...new Set(keys.map(String))]; const out = new Map(); if (!uniq.length) return out;
    for (let a = 0; a < 4; a++) {
      const codes = uniq.map(() => `${PFX[type]}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`);
      try { await pool.query(`INSERT INTO howdi_v8_refs2(entity_type,entity_key,public_code) SELECT $1,x.k,x.c FROM unnest($2::text[],$3::text[]) x(k,c) ON CONFLICT DO NOTHING`, [type, uniq, codes]); break; }
      catch (e) { if (!(e && e.code === '23505') || a === 3) throw e; }
    }
    for (const r of (await pool.query(`SELECT entity_key, public_code FROM howdi_v8_refs2 WHERE entity_type=$1 AND entity_key=ANY($2::text[])`, [type, uniq])).rows) out.set(String(r.entity_key), r.public_code);
    return out;
  }
  async function resolve(code, type) {
    if (!CODE.test(String(code)) || !String(code).startsWith(PFX[type])) return null;
    const r = (await pool.query(`SELECT entity_key FROM howdi_v8_refs2 WHERE public_code=$1 AND entity_type=$2`, [code, type])).rows[0];
    return r ? Number(r.entity_key) : null;
  }
  const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
  async function checkPin(uid, pin) {
    const r = (await pool.query(`SELECT pin_hash, salt, failed, locked_until FROM howdi_v8_hpay_pins WHERE user_id=$1`, [uid])).rows[0];
    if (!r) return { error: [428, 'PIN_REQUIRED', 'Set your HPay PIN first.'] };
    if (r.locked_until && new Date(r.locked_until) > new Date()) return { error: [423, 'PIN_LOCKED', 'Too many wrong PINs. Try again in 15 minutes.'] };
    const good = /^\d{4,6}$/.test(String(pin || '')) && crypto.timingSafeEqual(Buffer.from(hashPin(pin, r.salt), 'hex'), Buffer.from(r.pin_hash, 'hex'));
    if (good) { if (r.failed) await pool.query(`UPDATE howdi_v8_hpay_pins SET failed=0, locked_until=NULL WHERE user_id=$1`, [uid]); return { ok: true }; }
    const failed = Number(r.failed || 0) + 1;
    // the 5th wrong PIN locks for 15 minutes and resets the counter, so the next window starts with 5 tries again
    await pool.query(`UPDATE howdi_v8_hpay_pins SET failed=$2, locked_until=CASE WHEN $3::boolean THEN NOW()+interval '15 minutes' ELSE NULL END WHERE user_id=$1`, [uid, failed >= 5 ? 0 : failed, failed >= 5]);
    return { error: failed >= 5 ? [423, 'PIN_LOCKED', 'Too many wrong PINs. Try again in 15 minutes.'] : [403, 'PIN_WRONG', `Wrong PIN. ${5 - failed} ${5 - failed === 1 ? 'try' : 'tries'} left.`] };
  }


  // ---- connect-v8-community.cjs lines 74-82 (in-app notification; its `line` is the messages `line` above) ----

  async function notify(userId, kind, title, body, route, actor) {
    if (!userId) return;
    try {
      // anti-spam: the same unread notice (same kind, route and actor) is refreshed instead of repeated
      const up = await pool.query(`UPDATE howdi_v8_notifications SET title=$3, body=$4, created_at=NOW() WHERE user_id=$1 AND kind=$2 AND read_at IS NULL AND route IS NOT DISTINCT FROM $5 AND actor_user_id IS NOT DISTINCT FROM $6::bigint`, [userId, kind, line(title, 160), line(body, 300) || null, route || null, actor || null]);
      if (up.rowCount) return;
      await pool.query(`INSERT INTO howdi_v8_notifications(user_id,kind,title,body,route,actor_user_id) VALUES($1,$2,$3,$4,$5,$6)`, [userId, kind, line(title, 160), line(body, 300) || null, route || null, actor || null]);
    } catch (e) { logger.error('[V8 notify]', e.message); }
  }

  // ---- connect-v8-rooms.cjs lines 122-125 (sandbox wallet: seeded only when the preview sandbox is on) ----

  async function wallet(uid, client = pool) {
    if (sandboxEnabled()) await client.query(`INSERT INTO howdi_v8_wallets(user_id,balance,sandbox) VALUES($1,2000,TRUE) ON CONFLICT DO NOTHING`, [uid]);
    return (await client.query(`SELECT balance, currency, sandbox FROM howdi_v8_wallets WHERE user_id=$1`, [uid])).rows[0] || null;
  }

  // ---- schema owned by the copied helpers: connect-v8-messages.cjs 48 + 76, connect-v8-rooms.cjs 38, connect-v8-community.cjs 50-51 ----
  async function ensureSchema() {

    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_v8_refs2(entity_type VARCHAR(16) NOT NULL, entity_key VARCHAR(64) NOT NULL, public_code VARCHAR(24) NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(entity_type, entity_key))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_v8_hpay_pins(user_id BIGINT PRIMARY KEY, pin_hash VARCHAR(128) NOT NULL, salt VARCHAR(32) NOT NULL, failed INT NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_v8_wallets(user_id BIGINT PRIMARY KEY, balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (balance>=0), currency CHAR(3) NOT NULL DEFAULT 'INR', sandbox BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    // Shared sandbox ledger (Learn/Me/Works): additive, idempotent migration safe for existing databases — see ledger-v8-schema.cjs.
    // Only where the sandbox money switch is ON (Works preview). The V8 customer preview (Learn/My HOWDI) passes sandboxEnabled=false: no money tables there.
    if (sandboxEnabled()) await require('./ledger-v8-schema.cjs').ensureLedgerSchema(pool);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_v8_notifications(id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, kind VARCHAR(32) NOT NULL, title VARCHAR(160) NOT NULL, body VARCHAR(300), route VARCHAR(200), actor_user_id BIGINT, read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_v8_notifications_user_idx ON howdi_v8_notifications(user_id, created_at DESC)`);
  }

  const helpers = { authorCols, authorJoins, authorDto, blockedSql, viewer, limited, ok, fail, saveMedia, savePrivate, readPrivate, deletePrivate, stripInternal };
  const messages = { issue, resolve, checkPin, money, line, text, iso };
  return { ensureSchema, helpers, messages, notify, wallet, PRIVATE_DIR };
}

module.exports = { createWorksV8Support };
