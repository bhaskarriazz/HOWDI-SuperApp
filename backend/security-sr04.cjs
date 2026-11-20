'use strict';
// SR-04 P0 remediation (founder-authorised 22 Oct 2026, local only).
//
// OTP     One live sign-in code per phone and purpose (a new code supersedes older ones). Every wrong guess is charged to every
//         live code, verification is serialised per phone (advisory lock) and throttled per phone and per client address
//         independently of code generation, codes are HMAC-SHA-256 under a server secret, single use, expiring, and a new
//         code cannot be requested inside the cooldown. The plaintext developer OTP file is opt-in only.
// Admin   No default or empty shared-admin credentials in any environment (see security-batch1.cjs).
// Session Customer bearer tokens are stored as SHA-256 hashes. Phase A ("compat", the default) also keeps writing the
//         plaintext column so an older build can still read new sessions; lookups use the hash first and fall back to the
//         plaintext column only for rows that have no hash yet (filled lazily and by the batched backfill). Phase C
//         ("hash_only", after the founder-approved forced re-login) stops writing and reading plaintext.

const crypto = require('node:crypto');

// ---------------------------------------------------------------- OTP
// OTP-4 (founder direction 23 Oct 2026, LOCAL SECURITY CANDIDATE): the approved Zen V2 code is four digits. CODE_LENGTH is the
// single authoritative length: generation, validation, API messages (and through `code_length`, the UI) all read it. Because a
// 4-digit code has only 10,000 values, the code is short-lived (3 min), allows 3 guesses, and every wrong guess also feeds a
// per-phone progressive cooldown (bounded, decays) and a service-wide circuit breaker, all inside the same per-phone
// transaction so concurrent requests and multiple server instances share one state (PostgreSQL rows + advisory locks).
const OTP = Object.freeze({
  CODE_LENGTH: 4,
  TTL_SECONDS: 180,
  TTL_MINUTES: 3,
  MAX_ATTEMPTS_PER_CODE: 3,
  REQUEST_COOLDOWN_SECONDS: 60,
  MAX_REQUESTS_PER_HOUR: 5,
  MAX_REQUESTS_PER_DAY: 10,
  // Progressive per-phone cooldown: every FAILS_PER_STEP wrong guesses start the next cooldown step. Bounded (max 12 h) and
  // forgiven after DECAY_HOURS with no wrong guess, so an attacker can never lock a phone out permanently. Password sign-in
  // is never affected.
  FAILS_PER_STEP: 3,
  COOLDOWN_STEPS_MINUTES: [5, 15, 60, 240, 720],
  DECAY_HOURS: 24,
  // Re-authentication safeguard: once a phone has used up REAUTH_AFTER_LOCKS cooldowns, code sign-in for it stays off until a
  // successful PASSWORD sign-in for that account (or DECAY_HOURS pass without a failure). Bounded, never permanent.
  REAUTH_AFTER_LOCKS: 1,
  // Service-wide breaker: more than GLOBAL_MAX_FAILS wrong guesses across all phones inside GLOBAL_WINDOW_MINUTES pauses code
  // sign-in for GLOBAL_PAUSE_MINUTES (bounded; password sign-in unaffected).
  GLOBAL_MAX_FAILS: 300,
  GLOBAL_WINDOW_MINUTES: 5,
  GLOBAL_PAUSE_MINUTES: 5,
  // Founder direction 23 Oct: in production the service-wide threshold is ALERT-ONLY (a security event is logged, nothing is
  // paused), so an attacker cannot switch code sign-in off for everyone. Per-phone and per-network controls stay enforced.
  // Outside production the bounded pause stays available for tests (HOWDI_OTP_GLOBAL_MODE=pause|alert, default pause).
  PURPOSE_LOGIN: 'login',
});
const CODE_RE = new RegExp(`^[0-9]{${OTP.CODE_LENGTH}}$`);
function isWellFormedCode(code) { return CODE_RE.test(String(code || '')); }
// Uniform over 0..10^n-1 (crypto.randomInt rejects modulo bias); zero-padded; never derived from a longer code.
function newOtpCode() { return String(crypto.randomInt(0, 10 ** OTP.CODE_LENGTH)).padStart(OTP.CODE_LENGTH, '0'); }

function otpSecret(env = process.env) {
  // SR-05 N-2: same validity rule as the production start-up check (32+ characters, 10+ distinct characters).
  const v = String(env.HOWDI_OTP_SECRET || '').trim();
  return v.length >= 32 && new Set(v).size >= 10 ? { key: v, configured: true } : null;
}
// Without a configured secret a random per-process key is used: codes simply stop verifying after a restart (fail closed).
const EPHEMERAL_OTP_KEY = crypto.randomBytes(32).toString('hex');
function otpKey(env = process.env) { const s = otpSecret(env); return s ? s.key : EPHEMERAL_OTP_KEY; }
function otpHash(phone, code, purpose = OTP.PURPOSE_LOGIN, env = process.env) {
  return 'h2:' + crypto.createHmac('sha256', otpKey(env)).update(`otp:v2:${purpose}:${phone}:${code}`).digest('hex');
}
const guardKey = (phone, purpose) => crypto.createHash('sha256').update(`howdi-otp-guard:${purpose}:${phone}`).digest('hex');
const GLOBAL_KEY = '__global__';
function devOtpLogEnabled(env = process.env) { return require('./otp-delivery.cjs').deliveryMode(env) === 'test-file'; }

async function ensureOtpSchema(pool) {
  await pool.query(`ALTER TABLE auth_otp_codes ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'login'`);
  await pool.query(`ALTER TABLE auth_otp_codes ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMPTZ`);
  // OTP-4: rows written before this change have no length (they were 6 digits). Only rows of the current length can verify.
  await pool.query(`ALTER TABLE auth_otp_codes ADD COLUMN IF NOT EXISTS code_length SMALLINT`);
  await pool.query(`CREATE INDEX IF NOT EXISTS auth_otp_codes_live_idx ON auth_otp_codes(phone, purpose, created_at DESC) WHERE consumed_at IS NULL AND superseded_at IS NULL`);
  // Per-phone (and one service-wide) guard row; keyed by a hash so phone numbers are not stored a second time.
  await pool.query(`ALTER TABLE IF EXISTS howdi_otp_guard ADD COLUMN IF NOT EXISTS reauth_until TIMESTAMPTZ`).catch(() => {});
  await pool.query(`CREATE TABLE IF NOT EXISTS howdi_otp_guard (
    key_hash VARCHAR(64) PRIMARY KEY,
    fails INTEGER NOT NULL DEFAULT 0,
    step INTEGER NOT NULL DEFAULT 0,
    window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_fail_at TIMESTAMPTZ,
    locked_until TIMESTAMPTZ,
    reauth_until TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`ALTER TABLE howdi_otp_guard ADD COLUMN IF NOT EXISTS reauth_until TIMESTAMPTZ`);
}

const LIVE = `consumed_at IS NULL AND superseded_at IS NULL AND expires_at > NOW()`;

// Returns { left, reauth }: seconds remaining on the phone's cooldown or the service-wide pause (0 when free), and whether the
// phone needs a password sign-in before codes work again. Read inside the caller's per-phone lock.
async function guardState(c, phone, purpose) {
  const r = (await c.query(`SELECT key_hash, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (locked_until - NOW()))))::int AS left,
      COALESCE(reauth_until > NOW(), FALSE) AS reauth FROM howdi_otp_guard
    WHERE key_hash = ANY($1::text[]) AND (locked_until > NOW() OR reauth_until > NOW())`, [[guardKey(phone, purpose), GLOBAL_KEY]])).rows;
  return { left: r.reduce((m, x) => Math.max(m, x.left), 0), reauth: r.some((x) => x.reauth && x.key_hash !== GLOBAL_KEY) };
}
async function guardBlock(c, phone, purpose) { const g = await guardState(c, phone, purpose); return g.reauth ? Math.max(g.left, 1) : g.left; }

// Records one wrong guess for the phone (progressive, bounded, decaying) and for the service-wide breaker. Atomic upserts.
function globalMode(env = process.env) {
  if (String(env.NODE_ENV || '').trim().toLowerCase() === 'production') return 'alert';
  return String(env.HOWDI_OTP_GLOBAL_MODE || 'pause').trim().toLowerCase() === 'alert' ? 'alert' : 'pause';
}
async function recordFailure(c, phone, purpose, env = process.env) {
  const steps = OTP.COOLDOWN_STEPS_MINUTES;
  await c.query(`
    INSERT INTO howdi_otp_guard(key_hash, fails, step, window_start, last_fail_at, locked_until, updated_at)
    VALUES($1, 1, 0, NOW(), NOW(), NULL, NOW())
    ON CONFLICT(key_hash) DO UPDATE SET
      step = CASE WHEN howdi_otp_guard.last_fail_at < NOW() - ($2::int * INTERVAL '1 hour') THEN 0 ELSE howdi_otp_guard.step END,
      fails = CASE WHEN howdi_otp_guard.last_fail_at < NOW() - ($2::int * INTERVAL '1 hour') THEN 1 ELSE howdi_otp_guard.fails + 1 END,
      last_fail_at = NOW(), updated_at = NOW()`, [guardKey(phone, purpose), OTP.DECAY_HOURS]);
  const g = (await c.query(`SELECT fails, step FROM howdi_otp_guard WHERE key_hash=$1`, [guardKey(phone, purpose)])).rows[0];
  if (g && g.fails >= OTP.FAILS_PER_STEP) {
    if (g.step >= OTP.REAUTH_AFTER_LOCKS) {
      await c.query(`UPDATE howdi_otp_guard SET fails=0, step=LEAST(step+1, $2::int), reauth_until=NOW() + ($3::int * INTERVAL '1 hour'), locked_until=NULL WHERE key_hash=$1`,
        [guardKey(phone, purpose), steps.length - 1, OTP.DECAY_HOURS]);
    } else {
      const minutes = steps[Math.min(g.step, steps.length - 1)];
      await c.query(`UPDATE howdi_otp_guard SET fails=0, step=LEAST(step+1, $2::int), locked_until=NOW() + ($3::int * INTERVAL '1 minute') WHERE key_hash=$1`,
        [guardKey(phone, purpose), steps.length - 1, minutes]);
    }
  }
  await c.query(`
    INSERT INTO howdi_otp_guard(key_hash, fails, window_start, last_fail_at, updated_at) VALUES($1, 1, NOW(), NOW(), NOW())
    ON CONFLICT(key_hash) DO UPDATE SET
      fails = CASE WHEN howdi_otp_guard.window_start < NOW() - ($2::int * INTERVAL '1 minute') THEN 1 ELSE howdi_otp_guard.fails + 1 END,
      window_start = CASE WHEN howdi_otp_guard.window_start < NOW() - ($2::int * INTERVAL '1 minute') THEN NOW() ELSE howdi_otp_guard.window_start END,
      locked_until = CASE WHEN howdi_otp_guard.locked_until > NOW() THEN howdi_otp_guard.locked_until
                          WHEN howdi_otp_guard.window_start >= NOW() - ($2::int * INTERVAL '1 minute') AND howdi_otp_guard.fails + 1 > $3::int
                            THEN NOW() + ($4::int * INTERVAL '1 minute') ELSE NULL END,
      last_fail_at = NOW(), updated_at = NOW()`, [GLOBAL_KEY, OTP.GLOBAL_WINDOW_MINUTES, OTP.GLOBAL_MAX_FAILS, globalMode(env) === 'alert' ? 0 : OTP.GLOBAL_PAUSE_MINUTES]);
  if (globalMode(env) === 'alert') {
    // Alert-only: clear any pause and raise one security event per window (no phone number, no code).
    const a = (await c.query(`UPDATE howdi_otp_guard SET locked_until=NULL WHERE key_hash=$1 RETURNING fails, (window_start >= NOW() - ($2::int * INTERVAL '1 minute')) AS in_window`, [GLOBAL_KEY, OTP.GLOBAL_WINDOW_MINUTES])).rows[0];
    if (a && a.in_window && a.fails === OTP.GLOBAL_MAX_FAILS + 1) console.warn(`[OTP-4 SECURITY ALERT] more than ${OTP.GLOBAL_MAX_FAILS} failed code verifications across all phones in ${OTP.GLOBAL_WINDOW_MINUTES} minutes (alert-only; per-phone and per-network limits still apply)`);
  }
}

// Issues a code unless: inside the 60 s cooldown, over 5/hour or 10/day for the phone, or the phone / service is cooling down.
// Supersedes every older live code for the same phone and purpose. Returns the plaintext code (for delivery only) or null when
// nothing was issued. Callers answer identically either way (no account-existence or throttle signal).
async function issueOtp(pool, phone, purpose = OTP.PURPOSE_LOGIN, env = process.env) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('howdi-otp:' || $1 || ':' || $2))`, [phone, purpose]);
    const n = (await c.query(`SELECT
        COUNT(*) FILTER (WHERE created_at > NOW() - ($3::int * INTERVAL '1 second'))::int AS cool,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')::int AS hour,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 day')::int AS day
      FROM auth_otp_codes WHERE phone=$1 AND purpose=$2 AND created_at > NOW() - INTERVAL '1 day'`, [phone, purpose, OTP.REQUEST_COOLDOWN_SECONDS])).rows[0];
    if (n.cool > 0 || n.hour >= OTP.MAX_REQUESTS_PER_HOUR || n.day >= OTP.MAX_REQUESTS_PER_DAY || (await guardBlock(c, phone, purpose)) > 0) {
      await c.query('ROLLBACK'); return null;
    }
    await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE phone=$1 AND purpose=$2 AND ${LIVE}`, [phone, purpose]);
    const code = newOtpCode();
    await c.query(`INSERT INTO auth_otp_codes(phone, code_hash, purpose, max_attempts, expires_at, code_length) VALUES($1,$2,$3,$4,NOW() + ($5::int * INTERVAL '1 minute'),$6)`,
      [phone, otpHash(phone, code, purpose, env), purpose, OTP.MAX_ATTEMPTS_PER_CODE, OTP.TTL_MINUTES, OTP.CODE_LENGTH]);
    await c.query('COMMIT');
    return code;
  } catch (e) { try { await c.query('ROLLBACK'); } catch { } throw e; } finally { c.release(); }
}

// Atomic verification, serialised per phone+purpose. Returns { ok:true } | { ok:false, reason:'expired'|'locked'|'wrong'|'cooldown', retryAfterSec? }.
// Only the live, unconsumed, unexpired, unsuperseded code of the CURRENT length is accepted, and only while no live code has used
// up its attempts and neither the phone nor the service is cooling down. A wrong guess is charged to every live code and to
// the progressive guard. Live codes of an older length (6-digit, pre-OTP-4) are superseded on first use and never verify.
async function verifyOtp(pool, phone, code, { purpose = OTP.PURPOSE_LOGIN, env = process.env } = {}) {
  if (!isWellFormedCode(code)) return { ok: false, reason: 'wrong' };
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('howdi-otp:' || $1 || ':' || $2))`, [phone, purpose]);
    const gs = await guardState(c, phone, purpose);
    if (gs.reauth) { await c.query('COMMIT'); return { ok: false, reason: 'reauth' }; }
    if (gs.left > 0) { await c.query('COMMIT'); return { ok: false, reason: 'cooldown', retryAfterSec: gs.left }; }
    await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE phone=$1 AND purpose=$2 AND ${LIVE} AND COALESCE(code_length, 6) <> $3`, [phone, purpose, OTP.CODE_LENGTH]);
    const live = (await c.query(`SELECT id, code_hash, attempts, max_attempts FROM auth_otp_codes WHERE phone=$1 AND purpose=$2 AND ${LIVE} ORDER BY created_at DESC FOR UPDATE`,
      [phone, purpose])).rows;
    if (!live.length) {
      // No live code (none issued, expired, or no such account): charged to the guard exactly like a wrong guess, so the
      // response sequence (wrong … cooldown) is identical whether or not the phone has an account.
      await recordFailure(c, phone, purpose);
      const st = await guardState(c, phone, purpose);
      await c.query('COMMIT');
      return st.reauth ? { ok: false, reason: 'reauth' } : st.left > 0 ? { ok: false, reason: 'cooldown', retryAfterSec: st.left } : { ok: false, reason: 'expired' };
    }
    if (live.some((r) => r.attempts >= r.max_attempts)) {
      await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE id = ANY($1::uuid[])`, [live.map((r) => r.id)]);
      // Charged like any other failed guess so a used-up code and "no such account" stay indistinguishable.
      await recordFailure(c, phone, purpose);
      const st = await guardState(c, phone, purpose);
      await c.query('COMMIT'); return st.reauth ? { ok: false, reason: 'reauth' } : st.left > 0 ? { ok: false, reason: 'cooldown', retryAfterSec: st.left } : { ok: false, reason: 'locked' };
    }
    const want = otpHash(phone, code, purpose, env);
    const hit = live.find((r) => safeEq(r.code_hash, want));
    if (!hit) {
      const upd = (await c.query(`UPDATE auth_otp_codes SET attempts=attempts+1 WHERE id = ANY($1::uuid[]) RETURNING attempts, max_attempts`, [live.map((r) => r.id)])).rows;
      await recordFailure(c, phone, purpose);
      const st = await guardState(c, phone, purpose);
      await c.query('COMMIT');
      if (st.reauth) return { ok: false, reason: 'reauth' };
      if (st.left > 0) return { ok: false, reason: 'cooldown', retryAfterSec: st.left };
      return { ok: false, reason: upd.some((r) => r.attempts >= r.max_attempts) ? 'locked' : 'wrong' };
    }
    await c.query(`UPDATE auth_otp_codes SET consumed_at=NOW() WHERE id=$1`, [hit.id]);
    await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE phone=$1 AND purpose=$2 AND id<>$3 AND ${LIVE}`, [phone, purpose, hit.id]);
    await c.query('COMMIT');
    return { ok: true };
  } catch (e) { try { await c.query('ROLLBACK'); } catch { } throw e; } finally { c.release(); }
}

// Successful PASSWORD sign-in for the account that owns `phone`: lifts its code cooldown and re-authentication requirement.
async function clearOtpGuard(pool, phone, purpose = OTP.PURPOSE_LOGIN) {
  if (!/^[0-9]{10}$/.test(String(phone || ''))) return;
  await pool.query(`DELETE FROM howdi_otp_guard WHERE key_hash=$1`, [guardKey(String(phone), purpose)]).catch(() => {});
}

function safeEq(a, b) { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }

// ---------------------------------------------------------------- customer session tokens
const SESSION_MODES = new Set(['compat', 'hash_only']);
function sessionTokenMode(env = process.env) {
  const m = String(env.HOWDI_SESSION_TOKEN_MODE || 'compat').trim().toLowerCase();
  return SESSION_MODES.has(m) ? m : 'compat'; // unknown values fall back to the rollback-safe mode
}
// Opaque: 256 random bits, no account id, no timestamp. Keeps the "howdi-session-" prefix so SR-02 audit redaction matches it.
function newSessionToken() { return 'howdi-session-v2-' + crypto.randomBytes(32).toString('base64url'); }
function hashSessionToken(token) { return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex'); }
// Bearer values we will even look up: bounded length and charset (refuses oversized / control-character input early).
function plausibleToken(token) { return typeof token === 'string' && token.length >= 1 && token.length <= 256 && /^[A-Za-z0-9_.~+/=-]+$/.test(token); }

async function ensureSessionSchema(pool) {
  await pool.query(`ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS session_token_hash CHAR(64)`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS user_sessions_token_hash_uidx ON user_sessions(session_token_hash) WHERE session_token_hash IS NOT NULL`);
  await pool.query(`ALTER TABLE user_sessions ALTER COLUMN session_token DROP NOT NULL`);
}

// Batched, idempotent backfill: adds the hash to rows that only have plaintext. Never removes plaintext (that is Phase C).
async function backfillSessionHashes(pool, { batch = 1000, maxBatches = 1000 } = {}) {
  let total = 0;
  for (let i = 0; i < maxBatches; i++) {
    const n = (await pool.query(`
      UPDATE user_sessions SET session_token_hash = encode(sha256(convert_to(session_token,'UTF8')),'hex')
      WHERE id IN (SELECT id FROM user_sessions WHERE session_token_hash IS NULL AND session_token IS NOT NULL LIMIT $1 FOR UPDATE SKIP LOCKED)`, [batch])).rowCount;
    total += n; if (n < batch) break;
  }
  return total;
}

module.exports = {
  OTP, otpSecret, otpHash, devOtpLogEnabled, ensureOtpSchema, issueOtp, verifyOtp, isWellFormedCode, newOtpCode, clearOtpGuard, globalMode,
  sessionTokenMode, newSessionToken, hashSessionToken, plausibleToken, ensureSessionSchema, backfillSessionHashes,
};
