// Account deactivation and deletion (founder direction, 24 Oct 2026). Shared by every HOWDI account; knows nothing about personas.
//
// Signed in (session + a fresh code to the account's phone, purpose 'account_close'):
//   POST /api/account/close/request                      -> sends the step-up code
//   GET  /api/account/lifecycle                          -> status + what would block a final deletion (shown before deleting)
//   POST /api/account/deactivate   { code }              -> DEACTIVATED; reactivation possible for 30 days; every session revoked
//   POST /api/account/delete       { code, confirm }     -> DELETION_PENDING; cancellable for 30 days; every session revoked
// Not signed in (fresh verification, purpose 'account_reactivate'):
//   POST /api/account/reactivate/request { phone }       -> the same reply for every number
//   POST /api/account/reactivate   { phone, code }       -> back to ACTIVE (reactivated / deletion cancelled) and signed in
//
// Rules:
// - Deactivation and deletion are separate actions with separate statuses and audit events.
// - Only DEACTIVATED and DELETION_PENDING accounts inside their 30-day window can come back. SUSPENDED, banned or security-blocked
//   accounts are never reactivated here, and normal sign-in still refuses every non-ACTIVE account (accountStatusAllowsLogin).
// - A non-ACTIVE account is refused on every request by the existing session gate (SR-01), so activity is restricted at once.
// - Final deletion is NOT performed here. It needs the documented retention schedule (founder decision) and is blocked while any
//   financial or legal obligation is open — including an HPay balance, which is never forfeited or erased silently. If an
//   obligation check cannot run, the result is "could not confirm" and final deletion stays blocked (fail closed).
'use strict';
const { mirrorStatus } = require('./account-status.cjs');

const CLOSE = 'account_close';
const REACTIVATE = 'account_reactivate';
const WINDOW_DAYS = 30;

const ORDER_DONE = ['DELIVERED', 'CANCELLED', 'CANCELED', 'REFUNDED', 'RETURNED', 'COMPLETED', 'FAILED', 'REJECTED'];
const DISPUTE_DONE = ['RESOLVED', 'CLOSED', 'REJECTED', 'WITHDRAWN', 'CANCELLED'];
const WORK_DONE = ['COMPLETED', 'CANCELLED', 'CLOSED', 'REFUNDED', 'DECLINED', 'EXPIRED', 'REJECTED'];

async function ensureSchema(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS account_lifecycle_events (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    action VARCHAR(30) NOT NULL CHECK (action IN ('DEACTIVATED','REACTIVATED','DELETION_REQUESTED','DELETION_CANCELLED')),
    from_status VARCHAR(30), to_status VARCHAR(30) NOT NULL,
    window_ends_at TIMESTAMPTZ,
    obligations JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query(`CREATE INDEX IF NOT EXISTS account_lifecycle_events_user_idx ON account_lifecycle_events (user_id, created_at DESC)`);
  // Retention policy framework. One row per record class. Periods and legal bases are NOT invented here: every class starts
  // unapproved with no period. A class becomes "approved" only with a legal basis, a period, who approved it and when
  // (set through a reviewed change after legal approval). Final deletion stays blocked while any class is unapproved.
  await pool.query(`CREATE TABLE IF NOT EXISTS retention_policies (
    record_class VARCHAR(40) PRIMARY KEY CHECK (record_class ~ '^[a-z_]{3,40}$'),
    description TEXT NOT NULL,
    legal_basis TEXT,
    retention_period_days INT CHECK (retention_period_days IS NULL OR retention_period_days > 0),
    status VARCHAR(12) NOT NULL DEFAULT 'unapproved' CHECK (status IN ('unapproved','approved')),
    approved_by VARCHAR(80), approved_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (status <> 'approved' OR (legal_basis IS NOT NULL AND char_length(btrim(legal_basis)) > 0 AND retention_period_days IS NOT NULL AND approved_by IS NOT NULL AND approved_at IS NOT NULL)))`);
  for (const [cls, desc] of RETENTION_CLASSES) {
    await pool.query(`INSERT INTO retention_policies (record_class, description) VALUES ($1, $2) ON CONFLICT (record_class) DO NOTHING`, [cls, desc]);
  }
}

const RETENTION_CLASSES = [
  ['account_profile', 'Name, phone, email, handle and profile details'],
  ['security_logs', 'Sign-in, session and security events'],
  ['financial_ledger', 'HPay wallet, ledger, payouts and refunds'],
  ['tax_invoices', 'Invoices and tax records for orders and payments'],
  ['orders', 'Shop and Work orders, bookings and their history'],
  ['disputes', 'Disputes, chargebacks and their evidence'],
  ['messages', 'Messages and shared media'],
  ['kyc_documents', 'Identity and verification documents'],
  ['organisation_records', 'Organisation applications, evidence and memberships'],
  ['audit_trails', 'Tamper-evident audit records'],
];

async function retentionReadiness(pool) {
  const rows = (await pool.query(`SELECT record_class, status FROM retention_policies ORDER BY record_class`)).rows;
  const unapproved = rows.filter((r) => r.status !== 'approved').map((r) => r.record_class);
  return { classes: rows.length, approved: rows.length - unapproved.length, unapproved };
}

// What would block a final deletion. Each check reports open items; a check that cannot run is reported as unconfirmed.
async function obligations(pool, user, getOrgPool) {
  const items = []; const unconfirmed = [];
  const check = async (name, fn) => { try { const n = await fn(); if (n > 0) items.push({ kind: name, count: n }); } catch { unconfirmed.push(name); } };
  await check('hpay_balance', async () => {
    if (!user.identity_uuid) return 0;
    const r = (await pool.query(`SELECT COALESCE(SUM(COALESCE(available_balance,0) + COALESCE(held_balance,0)),0)::numeric AS b FROM howdi_hpay_wallets_v164a WHERE user_id = $1`, [user.identity_uuid])).rows[0];
    return Number(r.b) > 0 ? 1 : 0;
  });
  // v8 Shop and HPay sandbox tables (moved here from the removed /api/v8/me/deletion check). A table that does not exist means the
  // feature never ran for anyone, so there is nothing open; a check that errors is still "unconfirmed" and blocks.
  const exists = async (t) => (await pool.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${t}`])).rows[0].ok;
  await check('hpay_balance_v8', async () => ((await exists('howdi_v8_wallets')) ? (Number((await pool.query(`SELECT COALESCE(SUM(balance),0) AS b FROM howdi_v8_wallets WHERE user_id = $1`, [user.id])).rows[0].b) > 0 ? 1 : 0) : 0));
  await check('open_shop_orders', async () => ((await exists('howdi_v8_shop_orders')) ? Number((await pool.query(`SELECT count(*)::int n FROM howdi_v8_shop_orders WHERE buyer_user_id = $1 AND state IN ('placed','accepted','packed','shipped')`, [user.id])).rows[0].n) : 0));
  await check('open_store_sales', async () => ((await exists('howdi_v8_shop_orders')) && (await exists('vendor_profiles')) ? Number((await pool.query(`SELECT count(*)::int n FROM howdi_v8_shop_orders s JOIN vendor_profiles v ON v.id = s.vendor_profile_id WHERE v.user_id = $1 AND s.state IN ('placed','accepted','packed','shipped')`, [user.id])).rows[0].n) : 0));
  await check('open_orders', async () => (await pool.query(`SELECT count(*)::int n FROM orders WHERE user_id = $1 AND NOT (upper(COALESCE(status,'')) = ANY($2::text[]))`, [user.id, ORDER_DONE])).rows[0].n);
  await check('open_disputes', async () => {
    if (!user.identity_uuid) return 0;
    return (await pool.query(`SELECT count(*)::int n FROM howdi_shop_disputes_v162d WHERE opened_by_user_id = $1 AND NOT (upper(COALESCE(status,'')) = ANY($2::text[]))`, [user.identity_uuid, DISPUTE_DONE])).rows[0].n;
  });
  await check('open_work_orders', async () => (await pool.query(`SELECT count(*)::int n FROM works_work_orders WHERE (customer_user_id::text = $1 OR worker_user_id::text = $1) AND NOT (upper(COALESCE(status,'')) = ANY($2::text[]))`, [String(user.id), WORK_DONE])).rows[0].n);
  // The last active owner of an active organisation must transfer ownership first.
  const orgPool = getOrgPool ? getOrgPool() : null;
  if (orgPool) {
    await check('organisation_last_owner', async () => {
      const { createOrgDb } = require('./org/org-db.cjs');
      const db = createOrgDb(orgPool);
      const owned = await db.asUser(user.id, async (q) => (await q.query(
        `SELECT m.tenant_id FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
         JOIN howdi_org.howdi_org_tenants t ON t.id = m.tenant_id
         WHERE m.user_id = $1 AND m.status = 'active' AND b.code = 'owner' AND t.status = 'active'`, [String(user.id)])).rows);
      let last = 0;
      for (const o of owned) {
        const others = await db.asTenant({ tenantId: String(o.tenant_id), userId: String(user.id) }, async (q) => (await q.query(
          `SELECT count(*)::int n FROM howdi_org.howdi_org_memberships m JOIN howdi_org.howdi_org_role_bundles b ON b.id = m.bundle_id
           WHERE m.tenant_id = $1 AND b.code = 'owner' AND m.status = 'active' AND m.user_id <> $2`, [String(o.tenant_id), String(user.id)])).rows[0].n);
        if (others < 1) last += 1;
      }
      return last;
    });
  }
  let retention;
  try { retention = await retentionReadiness(pool); } catch { unconfirmed.push('retention_policy'); retention = null; }
  const retentionBlocked = !retention || retention.unapproved.length > 0 || retention.classes === 0;
  // Final deletion is also blocked until every retention class is approved (no irreversible deletion before legal approval).
  return { items, unconfirmed, retention, final_deletion_blocked: items.length > 0 || unconfirmed.length > 0 || retentionBlocked };
}

async function handle(req, res, pathname, deps) {
  const { pool, sendJSON, getBody, requireSelf, sr04, otpDelivery, createUserSession, getOrgPool } = deps;
  const known = ['/api/account/close/request', '/api/account/lifecycle', '/api/account/deactivate', '/api/account/delete', '/api/account/reactivate/request', '/api/account/reactivate'];
  if (!known.includes(pathname)) return false;
  const send = (code, body) => { sendJSON(res, code, body); return true; };
  const guardFail = (result) => {
    if (result.reason === 'cooldown') { res.setHeader('Retry-After', String(result.retryAfterSec || 60)); return send(429, { status: 'error', code: 'OTP_COOLDOWN', message: 'Too many attempts. Wait a moment and try again.' }); }
    if (result.reason === 'reauth') { res.setHeader('Retry-After', '900'); return send(429, { status: 'error', code: 'OTP_RETRY_LATER', message: 'Too many attempts. Try again later.' }); }
    return send(401, { status: 'error', code: 'OTP_INVALID', message: "That code didn't work. Check it, or request a new one." });
  };
  const loadUser = async (where, val) => (await pool.query(
    `SELECT id, full_name, email, phone, account_type_id, account_status, role, is_active, identity_uuid FROM users WHERE ${where} = $1 LIMIT 1`, [val])).rows[0];

  // ---------- not signed in: fresh verification to reactivate or cancel a deletion ----------
  if (pathname === '/api/account/reactivate/request' || pathname === '/api/account/reactivate') {
    if (req.method !== 'POST') return send(405, { status: 'error', message: 'Use POST.' });
    const body = (await getBody(req)) || {};
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (!/^[0-9]{10}$/.test(phone)) return send(400, { status: 'error', message: 'A valid 10-digit mobile number is required' });
    const eligibleFor = async (c, lock) => {
      const u = (await c.query(`SELECT id, full_name, email, phone, account_type_id, account_status, role, is_active FROM users WHERE phone = $1 AND is_active = TRUE LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [phone])).rows[0];
      if (!u || !['DEACTIVATED', 'DELETION_PENDING'].includes(String(u.account_status || '').toUpperCase())) return null;
      const ev = (await c.query(`SELECT action, window_ends_at FROM account_lifecycle_events WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, [u.id])).rows[0];
      const expected = String(u.account_status).toUpperCase() === 'DEACTIVATED' ? 'DEACTIVATED' : 'DELETION_REQUESTED';
      if (!ev || ev.action !== expected || !ev.window_ends_at || new Date(ev.window_ends_at) <= new Date()) return null;
      return u;
    };
    if (pathname === '/api/account/reactivate/request') {
      const GENERIC = { status: 'success', message: `If this mobile number has a HOWDI account that can be restored, a ${sr04.OTP.CODE_LENGTH}-digit code can be requested for it.`, code_length: sr04.OTP.CODE_LENGTH, expires_in: sr04.OTP.TTL_SECONDS,
        delivery: otpDelivery.customerChannel?.() || 'not_connected' };
      const u = await eligibleFor(pool, false);
      if (!u) return send(200, GENERIC);
      const recent = (await pool.query(`SELECT COUNT(*)::int n FROM auth_otp_codes WHERE phone = $1 AND created_at > NOW() - INTERVAL '10 minutes'`, [phone])).rows[0].n;
      if (recent >= 5) return send(200, GENERIC);
      const code = await sr04.issueOtp(pool, phone, REACTIVATE);
      if (code) void otpDelivery.deliver({ phone, code, customerPurpose: REACTIVATE });
      return send(200, GENERIC);
    }
    const code = String(body.code || '').replace(/\D/g, '');
    if (!sr04.isWellFormedCode(code)) return send(400, { status: 'error', message: `Enter the ${sr04.OTP.CODE_LENGTH}-digit code.` });
    if (!(await eligibleFor(pool, false))) return send(401, { status: 'error', code: 'OTP_INVALID', message: "That code didn't work. Check it, or request a new one." });
    const result = await sr04.verifyOtp(pool, phone, code, { purpose: REACTIVATE });
    if (!result.ok) return guardFail(result);
    const client = await pool.connect(); let user; let action;
    try {
      await client.query('BEGIN');
      user = await eligibleFor(client, true);
      if (!user) { await client.query('ROLLBACK'); return send(401, { status: 'error', code: 'OTP_INVALID', message: "That code didn't work. Check it, or request a new one." }); }
      const from = String(user.account_status).toUpperCase();
      action = from === 'DEACTIVATED' ? 'REACTIVATED' : 'DELETION_CANCELLED';
      await client.query(`UPDATE users SET account_status = 'ACTIVE', updated_at = NOW() WHERE id = $1`, [user.id]);
      await mirrorStatus(client, user.id, 'ACTIVE');
      await client.query(`INSERT INTO account_lifecycle_events (user_id, action, from_status, to_status) VALUES ($1, $2, $3, 'ACTIVE')`, [user.id, action, from]);
      await client.query('COMMIT');
    } catch (e) { try { await client.query('ROLLBACK'); } catch { } throw e; } finally { client.release(); }
    const publicUsername = (await pool.query(`SELECT public_username FROM howdi_connect_profiles WHERE user_id = $1 LIMIT 1`, [user.id]).catch(() => ({ rows: [] }))).rows[0]?.public_username || null;
    return send(200, {
      status: 'success', action: action === 'REACTIVATED' ? 'reactivated' : 'deletion_cancelled',
      message: action === 'REACTIVATED' ? 'Welcome back. Your account is active again.' : 'Your deletion request is cancelled. Your account is active again.',
      token: (await createUserSession(user.id, req)).token,
      user: { name: user.full_name, full_name: user.full_name, email: user.email, phone: user.phone, public_username: publicUsername, account_type_id: user.account_type_id, account_status: 'ACTIVE', role: user.role },
    });
  }

  // ---------- signed in ----------
  const userId = await requireSelf(req, res);
  if (userId === null) return true;
  const user = await loadUser('id', userId);
  if (!user || user.is_active !== true || String(user.account_status || '').toUpperCase() !== 'ACTIVE') return send(403, { status: 'error', message: 'This account is currently unavailable.' });

  if (pathname === '/api/account/lifecycle' && req.method === 'GET') {
    const ob = await obligations(pool, user, getOrgPool);
    return send(200, { status: 'success', account_status: 'ACTIVE', window_days: WINDOW_DAYS, deletion: ob });
  }
  if (req.method !== 'POST') return send(405, { status: 'error', message: 'Use POST.' });

  if (pathname === '/api/account/close/request') {
    const code = await sr04.issueOtp(pool, user.phone, CLOSE);
    if (!code) return send(429, { status: 'error', code: 'OTP_COOLDOWN', message: 'Please wait a moment before requesting another code.' });
    const delivery = await otpDelivery.deliver({ phone: user.phone, code, customerPurpose: CLOSE });
    if (otpDelivery.customerChannel?.() === 'sms' && !delivery?.accepted) {
      return send(503, { status: 'error', code: 'OTP_DELIVERY_UNCONFIRMED', message: 'Code delivery could not be confirmed. Wait before requesting another code.' });
    }
    return send(200, { status: 'success', message: 'Code requested.', code_length: sr04.OTP.CODE_LENGTH, expires_in: sr04.OTP.TTL_SECONDS,
      delivery: delivery?.channel || 'not_connected' });
  }

  const body = (await getBody(req)) || {};
  const code = String(body.code || '').replace(/\D/g, '');
  if (!sr04.isWellFormedCode(code)) return send(400, { status: 'error', message: `Enter the ${sr04.OTP.CODE_LENGTH}-digit code.` });
  const deleting = pathname === '/api/account/delete';
  if (deleting && body.confirm !== 'DELETE') return send(400, { status: 'error', code: 'CONFIRM_REQUIRED', message: 'Confirm that you want to delete your account.' });
  const result = await sr04.verifyOtp(pool, user.phone, code, { purpose: CLOSE });
  if (!result.ok) return guardFail(result);
  const ob = deleting ? await obligations(pool, user, getOrgPool) : null;
  const to = deleting ? 'DELETION_PENDING' : 'DEACTIVATED';
  const action = deleting ? 'DELETION_REQUESTED' : 'DEACTIVATED';
  const client = await pool.connect(); let windowEnds;
  try {
    await client.query('BEGIN');
    const locked = (await client.query(`SELECT account_status FROM users WHERE id = $1 FOR UPDATE`, [user.id])).rows[0];
    if (!locked || String(locked.account_status || '').toUpperCase() !== 'ACTIVE') { await client.query('ROLLBACK'); return send(409, { status: 'error', message: 'This account is not active.' }); }
    await client.query(`UPDATE users SET account_status = $2, updated_at = NOW() WHERE id = $1`, [user.id, to]);
    await mirrorStatus(client, user.id, to);
    windowEnds = (await client.query(
      `INSERT INTO account_lifecycle_events (user_id, action, from_status, to_status, window_ends_at, obligations)
       VALUES ($1, $2, 'ACTIVE', $3, NOW() + make_interval(days => $4), $5) RETURNING window_ends_at`,
      [user.id, action, to, WINDOW_DAYS, ob ? JSON.stringify(ob) : null])).rows[0].window_ends_at;
    await client.query(`UPDATE user_sessions SET is_active = FALSE, revoked_at = NOW(), revoked_reason = $2 WHERE user_id = $1 AND is_active = TRUE`, [user.id, deleting ? 'DELETION_REQUESTED' : 'ACCOUNT_DEACTIVATED']);
    await client.query('COMMIT');
  } catch (e) { try { await client.query('ROLLBACK'); } catch { } throw e; } finally { client.release(); }
  return send(200, {
    status: 'success', account_status: to, window_ends_at: new Date(windowEnds).toISOString(), window_days: WINDOW_DAYS,
    ...(deleting ? { deletion: ob } : {}),
    message: deleting
      ? `Deletion requested. You can cancel it until ${new Date(windowEnds).toISOString().slice(0, 10)} by verifying your phone number.`
      : `Account deactivated. You can reactivate it until ${new Date(windowEnds).toISOString().slice(0, 10)} by verifying your phone number.`,
  });
}

module.exports = { handle, ensureSchema, obligations, retentionReadiness, RETENTION_CLASSES, WINDOW_DAYS, CLOSE, REACTIVATE };
