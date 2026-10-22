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
const OTP = Object.freeze({
  TTL_MINUTES: 5,
  MAX_ATTEMPTS_PER_CODE: 5,
  REQUEST_COOLDOWN_SECONDS: 30,
  PURPOSE_LOGIN: 'login',
});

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
function devOtpLogEnabled(env = process.env) {
  return String(env.HOWDI_DEV_OTP_LOG || '') === '1' && String(env.NODE_ENV || '').toLowerCase() !== 'production';
}

async function ensureOtpSchema(pool) {
  await pool.query(`ALTER TABLE auth_otp_codes ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'login'`);
  await pool.query(`ALTER TABLE auth_otp_codes ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMPTZ`);
  await pool.query(`CREATE INDEX IF NOT EXISTS auth_otp_codes_live_idx ON auth_otp_codes(phone, purpose, created_at DESC) WHERE consumed_at IS NULL AND superseded_at IS NULL`);
}

const LIVE = `consumed_at IS NULL AND superseded_at IS NULL AND expires_at > NOW()`;

// Issues a code unless one was issued inside the cooldown. Supersedes every older live code for the same phone and purpose.
// Returns the plaintext code (for delivery only) or null when nothing was issued. Callers answer identically either way.
async function issueOtp(pool, phone, purpose = OTP.PURPOSE_LOGIN, env = process.env) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('howdi-otp:' || $1 || ':' || $2))`, [phone, purpose]);
    const recent = (await c.query(`SELECT 1 FROM auth_otp_codes WHERE phone=$1 AND purpose=$2 AND created_at > NOW() - ($3::int * INTERVAL '1 second') LIMIT 1`,
      [phone, purpose, OTP.REQUEST_COOLDOWN_SECONDS])).rowCount;
    if (recent) { await c.query('ROLLBACK'); return null; }
    await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE phone=$1 AND purpose=$2 AND ${LIVE}`, [phone, purpose]);
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await c.query(`INSERT INTO auth_otp_codes(phone, code_hash, purpose, max_attempts, expires_at) VALUES($1,$2,$3,$4,NOW() + ($5::int * INTERVAL '1 minute'))`,
      [phone, otpHash(phone, code, purpose, env), purpose, OTP.MAX_ATTEMPTS_PER_CODE, OTP.TTL_MINUTES]);
    await c.query('COMMIT');
    return code;
  } catch (e) { try { await c.query('ROLLBACK'); } catch { } throw e; } finally { c.release(); }
}

// Atomic verification, serialised per phone+purpose. Returns { ok:true } | { ok:false, reason:'expired'|'locked'|'wrong' }.
// A code is accepted only if it is the live, unconsumed, unexpired, unsuperseded code AND no live code for the phone has used
// up its attempts. A wrong guess is charged to every live code, so older codes can never be guessed for free.
// legacyHash (optional) accepts rows written before SR-04 (unsalted SHA-256) for their remaining few minutes of life.
async function verifyOtp(pool, phone, code, { purpose = OTP.PURPOSE_LOGIN, legacyHash = null, env = process.env } = {}) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('howdi-otp:' || $1 || ':' || $2))`, [phone, purpose]);
    const live = (await c.query(`SELECT id, code_hash, attempts, max_attempts FROM auth_otp_codes WHERE phone=$1 AND purpose=$2 AND ${LIVE} ORDER BY created_at DESC FOR UPDATE`,
      [phone, purpose])).rows;
    if (!live.length) { await c.query('COMMIT'); return { ok: false, reason: 'expired' }; }
    if (live.some((r) => r.attempts >= r.max_attempts)) {
      await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE id = ANY($1::uuid[])`, [live.map((r) => r.id)]);
      await c.query('COMMIT'); return { ok: false, reason: 'locked' };
    }
    const want = otpHash(phone, code, purpose, env);
    const hit = live.find((r) => safeEq(r.code_hash, want) || (legacyHash && safeEq(r.code_hash, legacyHash)));
    if (!hit) {
      const upd = (await c.query(`UPDATE auth_otp_codes SET attempts=attempts+1 WHERE id = ANY($1::uuid[]) RETURNING attempts, max_attempts`, [live.map((r) => r.id)])).rows;
      await c.query('COMMIT');
      return { ok: false, reason: upd.some((r) => r.attempts >= r.max_attempts) ? 'locked' : 'wrong' };
    }
    await c.query(`UPDATE auth_otp_codes SET consumed_at=NOW() WHERE id=$1`, [hit.id]);
    await c.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE phone=$1 AND purpose=$2 AND id<>$3 AND ${LIVE}`, [phone, purpose, hit.id]);
    await c.query('COMMIT');
    return { ok: true };
  } catch (e) { try { await c.query('ROLLBACK'); } catch { } throw e; } finally { c.release(); }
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
  OTP, otpSecret, otpHash, devOtpLogEnabled, ensureOtpSchema, issueOtp, verifyOtp,
  sessionTokenMode, newSessionToken, hashSessionToken, plausibleToken, ensureSessionSchema, backfillSessionHashes,
};
