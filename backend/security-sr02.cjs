'use strict';
// SR-02 security containment (founder-authorised 22 Oct 2026, local only). Shared by server.js; never reads process.env for policy.
//
// F1   Referral reward completion is closed. No browser request may mark a referral complete or set a reward amount;
//      a future completion must come from a verified server-side event (code change + approval).
// F5   ("withdraw" is deliberately not money vocabulary: boost/sports/volunteer withdrawals are not payments; a money
//      withdrawal path still uses wallet/payout words.)
// F5   Default-deny hold on financial writes. Every non-read request whose path uses money vocabulary (a whole path segment
//      or a hyphen-separated word inside one, e.g. creator-payouts, transfer-cashback) is refused with
//      MONEY_WRITES_HELD unless the exact route is in REVIEWED_FINANCIAL_ROUTES below (each entry says why it may run).
//      A new route that moves money is therefore held until someone reviews it and adds it here. Admin paths are not
//      handled here: /api/admin/* and /api/v1/vibes/admin/* already pass the fail-closed admin route policy
//      (admin-route-policy.cjs, money => MONEY_DISABLED). There is no environment switch.
// P    Passwords: salted scrypt for customer/vendor accounts, constant-time verification of legacy unsalted SHA-256
//      hashes (migrated on the next successful sign-in), and a dummy derivation when no account matches.
// T    Bounded sign-in throttling, persisted in PostgreSQL so it holds across restarts and processes.
// A    Session tokens never belong in audit records: redaction helper + a database trigger installed on audit tables.

const crypto = require('node:crypto');

// ---------------------------------------------------------------- F1
const REFERRAL_COMPLETION_CLOSED = Object.freeze({
  status: 'error',
  code: 'REFERRAL_COMPLETION_CLOSED',
  message: 'Referral rewards can only be recorded by verified HOWDI events. Nothing was changed.',
});

// ---------------------------------------------------------------- F5
const MONEY_WRITES_HELD = Object.freeze({
  status: 'error',
  code: 'MONEY_WRITES_HELD',
  message: 'Money movements are on hold. Nothing was charged, credited, refunded or paid.',
});

const FINANCIAL_SEGMENT = /(^|[\/-])(wallets?|payments?|payment-intents?|payment-links?|pay|payouts?|payout-[a-z0-9-]+|settlements?|settlement-[a-z0-9-]+|refunds?|cashback|transfer-cashback|gifts?|gift-cards?|rewards?|redeem|tips?|escrow|chargebacks?|transfers?|mandates|splits|commissions?|commission-[a-z0-9-]+|earnings|top-?ups?|add-money|invoices?|issue-invoices|credits?|credit-notes?|ledgers?|checkout|qr-intents|hpay|loyalty|points)([\/-]|$)/;
const REFERRAL_COMPLETE = /^\/api\/referrals\/[^/]+\/complete$/;
const ADMIN_GOVERNED = /^\/api\/(admin|v1\/vibes\/admin)(\/|$)/;

// Reviewed routes that may keep running during the hold. `why` is the reviewed reason; tests assert every entry is
// reachable and documented, and that anything else with money vocabulary is held.
const R = (method, re, why) => Object.freeze({ method, re, why });
const REVIEWED_FINANCIAL_ROUTES = Object.freeze([
  R('POST', /^\/api\/orders\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/simulate-test-payment$/i,
    'Deterministic owner-bound TEST MODE state only; handler also requires MONEY_DISABLED=true, an explicit sandbox flag and the exact allowlisted disposable Customer database; writes no provider confirmation, paid transaction status, invoice, settlement or ledger entry'),
  R('POST', /^\/api\/v8\/sandbox\/checkout\/orders$/, 'Phase 3 synthetic-only test wallet/order tables; explicit sandbox flags + non-production HOWDI *_preview database + MONEY_DISABLED=true; never production orders, stock or real money'),
  R('POST', /^\/api\/v8\/sandbox\/checkout\/provider-orders$/, 'Synthetic Razorpay Test/Cashfree Sandbox order only; route requires non-production sandbox flags, an allowlisted disposable database, server-priced catalogue items, and MONEY_DISABLED=true; no real-money or fulfillment path'),
  R('POST', /^\/api\/v8\/sandbox\/checkout\/provider-orders\/SCP-[A-F0-9]{24}\/verify$/i, 'Server-verified status for an account-owned synthetic provider order only; exact route is gated to configured non-production provider sandboxes and MONEY_DISABLED=true'),
  R('POST', /^\/api\/v8\/sandbox\/checkout\/providers\/(razorpay|cashfree)\/webhook$/i, 'Signed provider event reconciliation for synthetic disposable-database orders only; route verifies provider signatures and server status; no real-money or fulfillment path'),
  // Closed by an earlier SR-01 constant — kept here only so their own refusal codes stay authoritative.
  R('POST', /^\/api\/wallet\/(credit|add-money)$/, 'SR-01 CLIENT_CREDIT_CLOSED in the handler'),
  R('POST', /^\/api\/wallet\/transactions$/, 'CREDIT closed by SR-01; DEBIT of the caller\'s own balance only (session-bound)'),
  R('POST', /^\/api\/wallet\/(debit|transfer-cashback)$/, 'session-bound debit of the caller\'s own balance; DEP-072 functional defect (rolls back)'),
  R('POST', /^\/api\/rewards\/earn$/, 'SR-01 CLIENT_CREDIT_CLOSED in the handler'),
  R('POST', /^\/api\/rewards\/redeem$/, 'session-bound, transactional, only decrements the caller\'s points'),
  R('POST', /^\/api\/gifts\/issue$/, 'SR-01 CLIENT_CREDIT_CLOSED in the handler'),
  R('POST', /^\/api\/gifts\/redeem$/, 'session-bound; converts the caller\'s own card once (SR-02 F2: atomic)'),
  R('POST', /^\/api\/payments$/, 'saved payment-method records of the caller (no charge)'),
  R('POST', /^\/api\/payments\/adapter\/events$/, 'SR-01 LEGACY_LEARN_PAYMENTS_CLOSED earlier in the pipeline'),
  // Requests and records only: nothing is paid, settled or credited; settlement routes are admin money (held).
  R('POST', /^\/api\/works\/customer\/bookings\/HOWDI-WORK-\d+\/(pay|tip)$/i, 'session+ownership-bound; creates a PENDING record that needs provider confirmation'),
  R('POST', /^\/api\/connect\/posts\/\d+\/tip$/, 'K5E session-bound; creates a PENDING tip ("complete through HPay")'),
  R('POST', /^\/api\/connect\/realtime\/\d+\/tip$/, 'K5E session-bound; creates a PENDING tip'),
  R('POST', /^\/api\/connect\/spaces\/\d+\/gift$/, 'K5E session-bound; only zero-value gifts run — valued gifts are refused in the handler (SR-02)'),
  R('POST', /^\/api\/connect\/creator-memberships\/\d+\/gift$/, 'membership entitlement gift; no money table'),
  R('POST', /^\/api\/connect\/creator-invites\/redeem$/, 'invite-code access to creator resources; no money table'),
  R('POST', /^\/api\/connect\/creator-payouts$/, 'K5E session-bound payout REQUEST under a locked balance check; settlement is admin money (held)'),
  R('PATCH', /^\/api\/connect\/creator-payouts\/\d+\/status$/, 'creator may only acknowledge PROCESSING on their own request'),
  R('POST', /^\/api\/v1\/vibes\/commerce\/payout-request$/, 'creator payout REQUEST record; settlement is admin money (held)'),
  R('POST', /^\/api\/v1\/vibes\/commerce\/settlement-dispute$/, 'creator dispute record'),
  R('PATCH', /^\/api\/v1\/vibes\/commerce\/payout-profile$/, 'payout profile details; no money moves'),
  R('POST', /^\/api\/v1\/vibes\/commerce\/earnings\/reconcile$/, 'server recomputation from existing attributions; no client amount'),
  R('PUT', /^\/api\/vendor\/payout-setup$/, 'vendor payout details; no money moves'),
  R('POST', /^\/api\/teacher\/onboarding\/payout$/, 'teacher payout details; no money moves'),
  R('POST', /^\/api\/teacher\/earnings\/statement-cases$/, 'teacher support case about a statement'),
  R('POST', /^\/api\/hpay\/accounts$/, 'HPay account record of the caller (no balance)'),
  R('POST', /^\/api\/hpay\/requests$/, 'HPay payment REQUEST record; nothing is paid'),
  R('POST', /^\/api\/hpay\/v164b\/webhooks\/[^/]+$/, 'records signed provider events only (verified at SR-01 closeout)'),
  // Already refused by their own handlers (409/503): kept so their documented codes stay visible to clients.
  R('POST', /^\/api\/hpay\/v164a\/(payment-intents|transfers|refunds|escrow)$/, 'handler answers 409 (no authoritative obligation)'),
  R('POST', /^\/api\/works\/bookings\/[^/]+\/payment-intent$/, 'handler answers 409 SERVER_PRICING_REQUIRED'),
  R('POST', /^\/api\/howdi\/v165a\/payment-links$/, 'handler answers 409 SERVER_PRICING_REQUIRED'),
  R('*', /^\/api\/shop\/v162[a-z]?\/(?!(.*\/)?admin(\/|$))/i, 'Shop V16.2 guard (shopV162GuardR2) refuses every non-admin write with 403 "endpoint retired"'),
  // Admin-session HPay app routes: the R2 admin guard answers 401 without a session and the admin route policy answers
  // MONEY_DISABLED with one (adm-routes-pg pins both), so they stay governed there.
  R('POST', /^\/api\/hpay\/v164b\/(payouts|chargebacks)$/, 'admin route guard: 401 without an admin session, MONEY_DISABLED with one'),
  R('PATCH', /^\/api\/hpay\/v164a\/escrow\/[^/]+\/status$/, 'admin route guard: 401 without an admin session, MONEY_DISABLED with one'),
  R('*', /^\/api\/v8\/hpay(\/|$)/, 'v8 gate answers 503 HPAY_UNAVAILABLE'),
  R('*', /^\/api\/v8\/(shop|vendor)(\/|$)/, 'v8 gate answers 404 SHOP_FEATURE_DISABLED for every method (S3 closure contract)'),
  R('*', /^\/api\/v8\/me\/rewards(\/|$)/, 'v8 gate answers 404 ME_FEATURE_DISABLED'),
  R('POST', /^\/api\/v8\/rides\/HR-[A-F0-9]+\/(cash|pay)$/i, 'Rides V8 sandbox fare state; served only on a *_preview database with the Rides preview and sandbox switches'),
  R('POST', /^\/api\/v8\/works\/worker\/payouts$/, 'Works V8 sandbox ledger; served only on a *_preview database with the sandbox switch'),
]);

function normalisePath(pathname) {
  let p = String(pathname || '');
  try { p = decodeURIComponent(p); } catch (_) { /* keep raw */ }
  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return p || '/';
}

function isRead(method, headers) {
  const m = String(method || 'GET').toUpperCase();
  const override = headers && (headers['x-http-method-override'] || headers['x-method-override']);
  return (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') && !override;
}

// Returns null when the request may continue, or { status, body, route } when it is held.
function financialWriteDecision(method, pathname, headers) {
  if (isRead(method, headers)) return null;
  const p = normalisePath(pathname);
  const lower = p.toLowerCase();
  if (ADMIN_GOVERNED.test(lower)) return null;
  if (REFERRAL_COMPLETE.test(lower)) return { status: 403, body: REFERRAL_COMPLETION_CLOSED, route: 'referral-complete' };
  if (!FINANCIAL_SEGMENT.test(lower)) return null;
  const m = String(method || '').toUpperCase();
  const override = headers && String(headers['x-http-method-override'] || headers['x-method-override'] || '').toUpperCase();
  for (const r of REVIEWED_FINANCIAL_ROUTES) {
    if (r.method !== '*' && r.method !== m) continue;
    if (override && r.method !== '*' && override !== r.method) continue;
    if (r.re.test(p)) return null;
  }
  return { status: 403, body: MONEY_WRITES_HELD, route: 'unreviewed-financial-write' };
}

// ---------------------------------------------------------------- P
const SCRYPT = Object.freeze({ N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 });
const LEGACY_SHA256 = /^[0-9a-f]{64}$/i;
const scryptAsync = (pw, salt, o) => new Promise((ok, bad) => crypto.scrypt(pw, salt, o.keylen, { N: o.N, r: o.r, p: o.p, maxmem: SCRYPT.maxmem }, (e, k) => (e ? bad(e) : ok(k))));

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(String(password), salt, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

function passwordScheme(stored) {
  const s = String(stored || '');
  if (s.startsWith('scrypt$')) return 'scrypt';
  if (LEGACY_SHA256.test(s)) return 'legacy-sha256';
  return 'unknown';
}

const DUMMY_SALT = crypto.randomBytes(16);
// Constant-shape verification. Always performs one scrypt derivation (also when no account matched), so response time
// does not reveal whether an account exists or which scheme it uses.
async function verifyPassword(stored, password) {
  const s = String(stored || '');
  const pw = String(password);
  const scheme = passwordScheme(s);
  if (scheme === 'scrypt') {
    const parts = s.split('$');
    const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
    let salt, want;
    try { salt = Buffer.from(parts[4], 'base64'); want = Buffer.from(parts[5], 'base64'); } catch { salt = null; }
    const okParams = parts.length === 6 && [N, r, p].every(Number.isSafeInteger) && N >= 1024 && N <= 1 << 20 && r >= 1 && r <= 32 && p >= 1 && p <= 16 && salt && salt.length >= 8 && want && want.length >= 32 && want.length <= 128;
    if (!okParams) { await scryptAsync(pw, DUMMY_SALT, SCRYPT); return { ok: false, scheme, needsRehash: false }; }
    const got = await scryptAsync(pw, salt, { N, r, p, keylen: want.length });
    const ok = crypto.timingSafeEqual(got, want);
    const needsRehash = ok && (N !== SCRYPT.N || r !== SCRYPT.r || p !== SCRYPT.p || want.length !== SCRYPT.keylen);
    return { ok, scheme, needsRehash };
  }
  await scryptAsync(pw, DUMMY_SALT, SCRYPT); // equalise cost for legacy / unknown / missing hashes
  if (scheme === 'legacy-sha256') {
    const got = crypto.createHash('sha256').update(pw).digest();
    const ok = crypto.timingSafeEqual(got, Buffer.from(s.toLowerCase(), 'hex'));
    return { ok, scheme, needsRehash: ok };
  }
  return { ok: false, scheme, needsRehash: false };
}

// Verifies a users row and, after a successful legacy verification, upgrades the stored hash with a compare-and-swap so a
// concurrent password change or migration is never overwritten. A failed upgrade never fails the sign-in.
async function verifyUserPassword(pool, user, password, log = () => {}) {
  if (!user) { await verifyPassword(null, password); return false; }
  // Passwordless accounts have no password credential: never verify against a missing hash.
  if (user.password_enabled === false || user.password_hash == null) { await verifyPassword(null, password); return false; }
  const v = await verifyPassword(user.password_hash, password);
  if (v.ok && v.needsRehash) {
    try {
      const next = await hashPassword(password);
      const r = await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2 AND password_hash=$3', [next, user.id, user.password_hash]);
      log(r.rowCount ? 'migrated' : 'skipped', user.id);
    } catch (e) { log('failed', user.id, e && e.message); }
  }
  return v.ok;
}

// ---------------------------------------------------------------- T
const TOO_MANY_ATTEMPTS = Object.freeze({
  status: 'error',
  code: 'TOO_MANY_ATTEMPTS',
  message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
});
const THROTTLE_UNAVAILABLE = Object.freeze({ status: 'error', code: 'SIGN_IN_UNAVAILABLE', message: 'Sign-in is temporarily unavailable. Please try again shortly.' });

// Limits per 15-minute window. Every attempt is counted BEFORE the password is checked (so a parallel burst cannot exceed
// the limit); a successful sign-in clears the identifier counter and gives the network-address attempt back.
const THROTTLE_LIMITS = Object.freeze({
  identifier: { max: 5, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
  ip: { max: 100, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
  admin_user: { max: 5, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
  admin_ip: { max: 20, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
  pw_change: { max: 5, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
  // SR-04: OTP verification, counted before the code is checked and independent of code generation.
  otp_phone: { max: 10, windowMs: 15 * 60 * 1000, lockMs: 30 * 60 * 1000 },
  otp_ip: { max: 20, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 }, // OTP-4: tightened for 4-digit codes
  passkey_ip: { max: 30, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
  phone_otp_request_ip: { max: 20, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 },
});

// Network address used for throttling. X-Forwarded-For is client-controlled, so it is trusted only for the number of proxy
// hops the deployment declares (server.js passes HOWDI_TRUSTED_PROXY_HOPS, default 0 = the socket address only). With N
// trusted hops the client is the N-th entry from the right, i.e. the address the outermost trusted proxy saw.
function clientAddress(req, trustedHops = 0) {
  const sock = String((req && req.socket && req.socket.remoteAddress) || '');
  const hops = Number.isSafeInteger(trustedHops) && trustedHops > 0 ? trustedHops : 0;
  if (!hops) return sock || 'unknown';
  const list = String((req.headers && req.headers['x-forwarded-for']) || '').split(',').map((x) => x.trim()).filter(Boolean);
  return list.length >= hops ? list[list.length - hops] : (sock || 'unknown');
}

const keyHash = (scope, key) => crypto.createHash('sha256').update(`howdi-auth-throttle:${scope}:${String(key || '').trim().toLowerCase()}`).digest('hex');

function createAuthThrottle(pool, { now = () => Date.now() } = {}) {
  let ready = null;
  // The application role is deliberately denied CREATE on public. Provision
  // this table and index through the preview DBA setup, then let runtime only
  // verify the grant it needs. Startup DDL here made every sign-in fail closed
  // with 503 under the correctly restricted role.
  const ensure = () => (ready = ready || pool.query('SELECT 1 FROM howdi_auth_throttle LIMIT 0')
    .then(() => true)
    .catch((e) => { ready = null; throw e; }));

  // Atomically records one attempt for each (scope,key). Returns { blocked, retryAfterSec }.
  async function attempt(entries) {
    await ensure();
    let blocked = false, retry = 0;
    for (const { scope, key } of entries) {
      if (key === undefined || key === null || key === '') continue;
      const L = THROTTLE_LIMITS[scope];
      const row = (await pool.query(`
        INSERT INTO howdi_auth_throttle(scope,key_hash,attempts,window_start,locked_until,updated_at)
        VALUES($1,$2,1,NOW(),NULL,NOW())
        ON CONFLICT(scope,key_hash) DO UPDATE SET
          attempts = CASE WHEN howdi_auth_throttle.locked_until IS NOT NULL AND howdi_auth_throttle.locked_until > NOW() THEN howdi_auth_throttle.attempts
                          WHEN howdi_auth_throttle.window_start < NOW() - ($3::int * INTERVAL '1 millisecond') THEN 1
                          ELSE howdi_auth_throttle.attempts + 1 END,
          window_start = CASE WHEN (howdi_auth_throttle.locked_until IS NULL OR howdi_auth_throttle.locked_until <= NOW())
                               AND howdi_auth_throttle.window_start < NOW() - ($3::int * INTERVAL '1 millisecond') THEN NOW() ELSE howdi_auth_throttle.window_start END,
          locked_until = CASE WHEN howdi_auth_throttle.locked_until IS NOT NULL AND howdi_auth_throttle.locked_until > NOW() THEN howdi_auth_throttle.locked_until
                              WHEN howdi_auth_throttle.window_start >= NOW() - ($3::int * INTERVAL '1 millisecond') AND howdi_auth_throttle.attempts + 1 > $4::int
                                THEN NOW() + ($5::int * INTERVAL '1 millisecond')
                              ELSE NULL END,
          updated_at = NOW()
        RETURNING attempts, locked_until, EXTRACT(EPOCH FROM (locked_until - NOW()))::int AS retry`,
        [scope, keyHash(scope, key), L.windowMs, L.max, L.lockMs])).rows[0];
      const locked = row.locked_until && row.retry > 0;
      if (locked || row.attempts > L.max) { blocked = true; retry = Math.max(retry, row.retry || Math.ceil(L.lockMs / 1000)); }
    }
    if (Math.random() < 0.01) pool.query(`DELETE FROM howdi_auth_throttle WHERE updated_at < NOW() - INTERVAL '1 day' AND (locked_until IS NULL OR locked_until < NOW())`).catch(() => {});
    return { blocked, retryAfterSec: retry };
  }
  // Successful sign-in: clear the identifier counters, give one network-address attempt back.
  async function success(entries) {
    await ensure();
    for (const { scope, key } of entries) {
      if (key === undefined || key === null || key === '') continue;
      if (scope === 'ip' || scope === 'admin_ip') {
        await pool.query(`UPDATE howdi_auth_throttle SET attempts=GREATEST(attempts-1,0),updated_at=NOW() WHERE scope=$1 AND key_hash=$2 AND (locked_until IS NULL OR locked_until<=NOW())`, [scope, keyHash(scope, key)]);
      } else {
        await pool.query(`DELETE FROM howdi_auth_throttle WHERE scope=$1 AND key_hash=$2 AND (locked_until IS NULL OR locked_until<=NOW())`, [scope, keyHash(scope, key)]);
      }
    }
  }
  return { ensure, attempt, success, keyHash };
}

// ---------------------------------------------------------------- A
// Shapes of bearer secrets this server issues: shared/staff admin sessions and customer sessions.
const SESSION_TOKEN_RE = /howdi-(admin-[0-9a-f]{32,}|session-[A-Za-z0-9_-]{24,})/g;
function redactTokens(value) {
  if (typeof value === 'string') return value.replace(SESSION_TOKEN_RE, (t) => `[REDACTED-TOKEN sha256:${crypto.createHash('sha256').update(t).digest('hex').slice(0, 16)}]`);
  if (Array.isArray(value)) return value.map(redactTokens);
  if (value && typeof value === 'object') { const o = {}; for (const [k, v] of Object.entries(value)) o[k] = redactTokens(v); return o; }
  return value;
}

// Installs (idempotently) a BEFORE INSERT OR UPDATE trigger on every table whose name contains "audit" that replaces any
// session token in the row with a fingerprint (first 16 hex of SHA-256 — the same digest howdi_admin_sessions.token_hash
// stores, so an operator can still find the session), then redacts tokens already stored. Returns the tables covered.
async function installAuditTokenRedaction(pool) {
  await pool.query(`
    CREATE OR REPLACE FUNCTION howdi_redact_session_tokens_text(t TEXT) RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $f$
    DECLARE m TEXT; out TEXT := t;
    BEGIN
      IF t IS NULL OR t !~ 'howdi-(admin-[0-9a-f]{32,}|session-[A-Za-z0-9_-]{24,})' THEN RETURN t; END IF;
      FOR m IN SELECT (regexp_matches(t, 'howdi-(?:admin-[0-9a-f]{32,}|session-[A-Za-z0-9_-]{24,})', 'g'))[1] LOOP
        out := replace(out, m, '[REDACTED-TOKEN sha256:' || left(encode(sha256(convert_to(m, 'UTF8')), 'hex'), 16) || ']');
      END LOOP;
      RETURN out;
    END $f$`);
  await pool.query(`
    CREATE OR REPLACE FUNCTION howdi_redact_session_tokens() RETURNS trigger LANGUAGE plpgsql AS $f$
    DECLARE j JSONB; r TEXT;
    BEGIN
      j := to_jsonb(NEW);
      IF j::text !~ 'howdi-(admin-[0-9a-f]{32,}|session-[A-Za-z0-9_-]{24,})' THEN RETURN NEW; END IF;
      r := howdi_redact_session_tokens_text(j::text);
      NEW := jsonb_populate_record(NEW, r::jsonb);
      RETURN NEW;
    END $f$`);
  const tables = (await pool.query(`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE '%audit%' ORDER BY 1`)).rows.map((r) => r.relname);
  const redacted = [], failed = [];
  for (const t of tables) {
    const q = '"' + t.replace(/"/g, '""') + '"';
    await pool.query(`DROP TRIGGER IF EXISTS howdi_redact_session_tokens ON ${q}`);
    await pool.query(`CREATE TRIGGER howdi_redact_session_tokens BEFORE INSERT OR UPDATE ON ${q} FOR EACH ROW EXECUTE FUNCTION howdi_redact_session_tokens()`);
    // Existing rows: a no-op UPDATE of only the rows that contain a token fires the trigger, which rewrites them.
    const cols = (await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND data_type IN ('text','character varying','jsonb','json')`, [t])).rows.map((r) => r.column_name);
    if (!cols.length) continue;
    const cond = cols.map((c) => `"${c.replace(/"/g, '""')}"::text ~ 'howdi-(admin-[0-9a-f]{32,}|session-[A-Za-z0-9_-]{24,})'`).join(' OR ');
    const first = `"${cols[0].replace(/"/g, '""')}"`;
    try { const r = await pool.query(`UPDATE ${q} SET ${first}=${first} WHERE ${cond}`); if (r.rowCount) redacted.push(`${t}:${r.rowCount}`); }
    catch (e) { failed.push(`${t}: ${String(e && e.message || e).slice(0, 120)}`); } // e.g. an append-only audit table; reported, never fatal
  }
  return { tables, redacted, failed };
}

module.exports = {
  REFERRAL_COMPLETION_CLOSED,
  MONEY_WRITES_HELD,
  REVIEWED_FINANCIAL_ROUTES,
  FINANCIAL_SEGMENT,
  financialWriteDecision,
  normalisePath,
  SCRYPT,
  hashPassword,
  verifyPassword,
  verifyUserPassword,
  passwordScheme,
  TOO_MANY_ATTEMPTS,
  THROTTLE_UNAVAILABLE,
  THROTTLE_LIMITS,
  createAuthThrottle,
  clientAddress,
  redactTokens,
  SESSION_TOKEN_RE,
  installAuditTokenRedaction,
};
