'use strict';
// Create-account verification (DEP-010): phone is verified with the existing OTP-4 controls under purpose 'signup'
// BEFORE any account row exists. The account is created only by /complete, after a verified pending row is locked.
// Responses never reveal whether a phone already has an account before the code has been verified.
const crypto = require('crypto');

const PENDING_TTL_MINUTES = 30;
const RESEND_AFTER_SECONDS = 60;
const PHONE_RE = /^[0-9]{10}$/;
const SIGNUP_PURPOSE = 'signup';

function hashToken(token) { return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex'); }
function newToken() { return 'howdi-signup-' + crypto.randomBytes(32).toString('base64url'); }
function plausibleToken(t) { return typeof t === 'string' && t.length >= 16 && t.length <= 128 && /^[A-Za-z0-9_-]+$/.test(t); }
// ID-PHONE-01: the national 10-digit mobile number, matching what sign-in looks up (the last 10 digits). Accepted forms: the bare
// number, the number with the India country code (91 / +91), or with a leading trunk 0. Anything else is refused, never truncated.
function nationalMobile(v) {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 10) return d;
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return '';
}
function maskPhone(phone) { return `******${phone.slice(-2)}`; }

async function ensureSignupSchema(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS auth_signup_pending (
    id BIGSERIAL PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    phone VARCHAR(10) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    verified_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    completed_user_id BIGINT
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS auth_signup_pending_phone_idx ON auth_signup_pending(phone, created_at DESC)`);
}

async function findPending(pool, token) {
  if (!plausibleToken(token)) return null;
  const r = await pool.query(`SELECT * FROM auth_signup_pending WHERE token_hash = $1`, [hashToken(token)]);
  return r.rows[0] || null;
}

function stageOf(row) {
  if (row.completed_at) return 'completed';
  if (new Date(row.expires_at).getTime() <= Date.now()) return 'expired';
  if (row.verified_at) return 'verified';
  return 'code_pending';
}

// Issues a 4-digit signup code and hands it to the delivery adapter. Never returns the code.
async function issueAndDeliver(deps, phone) {
  const code = await deps.sr04.issueOtp(deps.pool, phone, SIGNUP_PURPOSE, deps.env);
  if (code) {
    try { await deps.otpDelivery.deliver({ phone, code }); } catch { /* delivery failure is never reported to the client */ }
  }
  return Boolean(code);
}

async function start(deps, body) {
  const phone = nationalMobile(body.phone);
  if (!PHONE_RE.test(phone)) return [400, { status: 'error', message: 'A valid 10-digit mobile number is required' }];
  const token = newToken();
  const client = await deps.pool.connect();
  let open = false;
  try {
    await client.query('BEGIN');
    open = true;
    // Serialize starts by normalized phone. Without this lock, concurrent requests can both expire
    // the previous attempt before either inserts, leaving two simultaneously live signup tokens.
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('auth.signup:' || $1::text, 0))`, [phone]);
    await client.query(
      `UPDATE auth_signup_pending SET expires_at = NOW() WHERE phone = $1 AND completed_at IS NULL AND expires_at > NOW()`, [phone]);
    await client.query(
      `INSERT INTO auth_signup_pending (token_hash, phone, expires_at) VALUES ($1, $2, NOW() + ($3::int * INTERVAL '1 minute'))`,
      [hashToken(token), phone, PENDING_TTL_MINUTES]);
    await client.query('COMMIT');
    open = false;
  } catch (error) {
    if (open) {
      try { await client.query('ROLLBACK'); } catch { /* preserve the original failure */ }
    }
    throw error;
  } finally {
    client.release();
  }
  await issueAndDeliver(deps, phone);
  return [200, {
    status: 'success', signup_token: token, code_length: 4,
    masked_phone: maskPhone(phone), resend_after_seconds: RESEND_AFTER_SECONDS,
  }];
}

async function resend(deps, body) {
  const row = await findPending(deps.pool, body.signup_token);
  if (!row || stageOf(row) !== 'code_pending') return [410, { status: 'error', message: 'This signup has expired. Start again.' }];
  await issueAndDeliver(deps, row.phone);
  // Same answer whether or not a code was issued (cooldown, caps): no throttle signal leaks to the client.
  return [200, { status: 'success', resend_after_seconds: RESEND_AFTER_SECONDS }];
}

async function verify(deps, body) {
  const row = await findPending(deps.pool, body.signup_token);
  if (!row) return [410, { status: 'error', message: 'This signup has expired. Start again.' }];
  const st = stageOf(row);
  if (st === 'completed') return [409, { status: 'error', message: 'This account has already been created. Sign in instead.' }];
  if (st === 'expired') return [410, { status: 'error', message: 'This signup has expired. Start again.' }];
  if (st === 'verified') return [200, { status: 'success', stage: 'verified' }];
  const result = await deps.sr04.verifyOtp(deps.pool, row.phone, String(body.code ?? ''), { purpose: SIGNUP_PURPOSE, env: deps.env });
  if (!result.ok) {
    const retry = result.retryAfterSec || undefined;
    return [400, { status: 'error', reason: result.reason, retry_after_seconds: retry,
      message: result.reason === 'cooldown' ? 'Too many attempts. Wait a moment and try again.' : 'That code is not valid. Check it and try again.' }];
  }
  // Single-use: verifyOtp has consumed the code. Mark the pending row verified only while it is still open.
  const upd = await deps.pool.query(
    `UPDATE auth_signup_pending SET verified_at = NOW() WHERE id = $1 AND verified_at IS NULL AND completed_at IS NULL AND expires_at > NOW() RETURNING id`, [row.id]);
  if (!upd.rowCount) return [410, { status: 'error', message: 'This signup has expired. Start again.' }];
  return [200, { status: 'success', stage: 'verified' }];
}

async function status(deps, token) {
  const row = await findPending(deps.pool, token);
  if (!row) return [410, { status: 'error', message: 'This signup has expired. Start again.' }];
  return [200, { status: 'success', stage: stageOf(row), masked_phone: maskPhone(row.phone) }];
}

async function complete(deps, body, req) {
  const name = deps.clean(body.name ?? body.fullName ?? body.full_name);
  const passwordless = body.passwordless === true;
  const password = String(body.password || '');
  // Passwordless signup is an explicit choice (Kisan OTP-only journey). No password credential is created at all.
  if (!name || (!passwordless && !password)) return [400, { status: 'error', message: passwordless ? 'Name is required' : 'Name and password are required' }];
  const row0 = await findPending(deps.pool, body.signup_token);
  if (!row0) return [410, { status: 'error', message: 'This signup has expired. Start again.' }];
  if (!passwordless && !deps.sr05.checkNewPassword(password, { email: '', phone: row0.phone, name }).ok) return [400, deps.sr05.WEAK_PASSWORD];

  const client = await deps.pool.connect();
  try {
    await client.query('BEGIN');
    // Row lock serialises concurrent completes for the same signup: the second one sees completed_at and stops.
    const lock = (await client.query(`SELECT * FROM auth_signup_pending WHERE id = $1 FOR UPDATE`, [row0.id])).rows[0];
    const st = stageOf(lock);
    if (st === 'completed') { await client.query('ROLLBACK'); return [409, { status: 'error', message: 'This account has already been created. Sign in instead.' }]; }
    if (st === 'expired') { await client.query('ROLLBACK'); return [410, { status: 'error', message: 'This signup has expired. Start again.' }]; }
    if (st !== 'verified') { await client.query('ROLLBACK'); return [403, { status: 'error', message: 'Verify your phone number first' }]; }

    const phone = lock.phone;
    const dup = await client.query(`SELECT id FROM users WHERE phone = $1 LIMIT 1`, [phone]);
    if (dup.rows.length) { await client.query('ROLLBACK'); return [409, { status: 'error', message: 'An account with this phone number already exists' }]; }

    const accountType = await client.query(`SELECT id FROM account_types WHERE code = 'CUSTOMER' AND is_active = TRUE LIMIT 1`);
    if (!accountType.rows.length) throw new Error('Identity Foundation error: active CUSTOMER account type is missing');
    const accountTypeId = accountType.rows[0].id;

    let howdiId = deps.customerId();
    while ((await client.query(`SELECT id FROM users WHERE howdi_id = $1 LIMIT 1`, [howdiId])).rows.length) howdiId = deps.customerId();
    const identityUuid = crypto.randomUUID();

    // Mirrors /api/auth/register account creation, without the placeholder email and without referral handling.
    const ins = await client.query(
      `INSERT INTO users (full_name, email, phone, password_hash, password_enabled, howdi_id, identity_uuid, master_id, account_type_id, account_status, role, is_active)
       VALUES ($1, NULL, $2, $3, $4, $5, $6, NULL, $7, 'ACTIVE', 'customer', TRUE)
       RETURNING id, full_name, email, phone, howdi_id, identity_uuid, account_type_id, account_status, role, is_active`,
      [name, phone, passwordless ? null : await deps.sr02.hashPassword(password), !passwordless, howdiId, identityUuid, accountTypeId]);
    const created = ins.rows[0];
    const masterId = deps.masterIdentityIdFromUserId(created.id);

    const im = (await client.query(
      `INSERT INTO identity_master (master_id, identity_uuid, account_status, primary_user_id) VALUES ($1, $2, 'ACTIVE', $3) RETURNING id`,
      [masterId, identityUuid, created.id])).rows[0];
    await client.query(`UPDATE users SET master_id = $1, updated_at = NOW() WHERE id = $2`, [masterId, created.id]);
    await client.query(
      `INSERT INTO identity_accounts (identity_master_id, account_type_id, user_id, account_reference, account_status, is_primary)
       VALUES ($1, $2, $3, $4, 'ACTIVE', TRUE)`,
      [im.id, accountTypeId, created.id, howdiId]);
    await client.query(
      `INSERT INTO user_roles (user_id, role_id, is_primary)
       SELECT $1, r.id, TRUE FROM roles r WHERE r.code = 'CUSTOMER'
       ON CONFLICT (user_id, role_id) DO UPDATE SET is_primary = TRUE`, [created.id]);
    await client.query(`UPDATE auth_signup_pending SET completed_at = NOW(), completed_user_id = $2 WHERE id = $1`, [lock.id, created.id]);
    await client.query('COMMIT');

    const session = await deps.createUserSession(created.id, req);
    await deps.logSecurityEvent({ userId: created.id, eventType: 'REGISTER_SUCCESS', eventMessage: 'Account created after phone verification', req });
    return [201, {
      status: 'success', message: 'Account created successfully', token: session.token,
      user: { name: created.full_name, full_name: created.full_name, email: null, phone: created.phone,
        public_username: null, account_type_id: created.account_type_id, account_status: created.account_status, role: created.role },
    }];
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { }
    if (e && e.code === '23505') return [409, { status: 'error', message: 'An account with this phone number already exists' }];
    throw e;
  } finally { client.release(); }
}

// Returns true when the request was handled.
async function handle(req, res, pathname, deps) {
  const send = (tuple) => { deps.sendJSON(res, tuple[0], tuple[1]); return true; };
  if (req.method === 'GET' && pathname === '/api/auth/signup/status') {
    return send(await status(deps, String(req.headers['x-signup-token'] || '')));
  }
  if (req.method !== 'POST') return false;
  const routes = { '/api/auth/signup/start': start, '/api/auth/signup/resend': resend, '/api/auth/signup/verify': verify, '/api/auth/signup/complete': complete };
  const fn = routes[pathname];
  if (!fn) return false;
  const body = await deps.getBody(req);
  return send(await fn(deps, body, req));
}

module.exports = { ensureSignupSchema, handle, hashToken, stageOf, nationalMobile, SIGNUP_PURPOSE };
