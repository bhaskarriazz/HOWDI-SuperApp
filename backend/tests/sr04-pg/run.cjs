#!/usr/bin/env node
// SR-04 P0 remediation — real backend/server.js on a fresh disposable PostgreSQL database, synthetic people only, no-egress preload.
// Requires SR04_SETUP_PG_URL (cluster setup role), SR04_TESTER_PG_URL, SR04_APP_PG_URL,
// C4_SOURCE_CHECKOUT_ROOT, C4_DISPOSABLE_CHECKOUT_ROOT, and OTP_LOG pointing into that checkout.
//   optional SR04_BASELINE_BACKEND=/path/to/older/backend  → rollback rehearsal: the older build serves the migrated database.
// Baseline rollback rehearsal is blocked until that additional checkout has an independently reviewed isolation gate.
// OTP:     older-code attack, attempt limits across challenges, concurrent guesses, throttling independent of generation,
//          expiry, single use, replay, cooldown, keyed hashing, opt-in developer code file, enumeration parity.
// Admin:   no admin/admin or empty-password fallback in any environment; configured shared login still works.
// Session: hashed storage, opaque tokens, legacy plaintext sessions keep working (lazy + start-up backfill), concurrency,
//          logout / logout-others / password change / suspension revocation, malformed tokens, rollback compatibility,
//          hash_only mode and the prepared Phase C cutover (exercised ONLY on this disposable database).
'use strict';
const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path'); const fs = require('node:fs');
const safety = require('../c4-pg/otp-runner-safety.cjs');
const { isolatedServerEnv, validateLocalHttpTarget } = require('../c4-pg/target-guard.cjs');
const HERE = path.join(__dirname, '../..');
const db = `howdi_sr04_${process.pid}_${crypto.randomBytes(4).toString('hex')}_preview`;
const targets = safety.validateOtpDatabaseRunner(process.env, HERE, { suite: 'SR04', database: db });
const { Pool } = require('pg');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
async function section(name, fn) { try { await fn(); } catch (e) { fail++; console.log('CRASH in section', name, '-', String(e && e.stack || e).slice(0, 400)); } }
const GUARD = path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs');
const EGRESS = path.join(require('node:os').tmpdir(), `sr04-egress-${process.pid}-${crypto.randomBytes(4).toString('hex')}.log`);
const AU = 'sr04-admin', AP = 'Sr04!' + crypto.randomBytes(8).toString('hex');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
let srv = null, base = '', log = '', backDir = HERE;
async function boot(extra = {}, dir = HERE) {
  backDir = dir; const port = await freePort(); base = 'http://127.0.0.1:' + port; log = '';
  validateLocalHttpTarget('SR04_BASE', base);
  const env = isolatedServerEnv({ DATABASE_URL: targets.appUrl, PORT: String(port), HOST: '127.0.0.1', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, NODE_ENV: 'development',
    HOWDI_CONNECT_REF_SECRET: 'sr04-ref', HOWDI_DEV_OTP_LOG: '1', NODE_OPTIONS: `--require=${GUARD}`, SR01_EGRESS_LOG: EGRESS, ...extra });
  srv = spawn(process.execPath, [path.join(dir, 'server.js')], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 150 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(1500); return true; } } catch { } }
  return false;
}
async function stop() { if (srv) { srv.kill(); await new Promise((r) => { if (srv.exitCode !== null) return r(); srv.once('exit', r); setTimeout(r, 5000); }); srv = null; } }
const api = async (m, p, { tok, body, headers } = {}) => { const h = { 'content-type': 'application/json', ...(headers || {}) }; if (tok !== undefined) h.authorization = 'Bearer ' + tok;
  const r = await fetch(base + p, { method: m, headers: h, body: (m === 'GET' || body === undefined) ? undefined : JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text }; };
const otpFile = () => path.join(backDir, '.dev-otp-log.jsonl');
const codes = (phone) => { try { return fs.readFileSync(otpFile(), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone).map((x) => x.code); } catch { return []; } };
const randPhone = () => '9' + String(crypto.randomInt(100000000, 999999999));
const wrongCode = (avoid) => { let w; do { w = String(crypto.randomInt(0, 10000)).padStart(4, '0'); /* OTP-4: 4-digit codes */ } while (avoid.includes(w)); return w; };

(async () => {
  const admin = new Pool({ connectionString: targets.setupUrl }); await admin.query(`CREATE DATABASE "${db}"`);
  const pool = new Pool({ connectionString: targets.testerUrl });
  const q1 = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
  const clearThrottle = () => Promise.all([pool.query('DELETE FROM howdi_auth_throttle').catch(() => {}), pool.query('DELETE FROM howdi_otp_guard').catch(() => {})]); // OTP-4 guard isolated per section
  const hasCol = async (tb, col) => !!(await q1(`SELECT 1 x FROM information_schema.columns WHERE table_name=$1 AND column_name=$2`, [tb, col]));
  const U = {}; let seq = 0;
  const mk = async (name) => { seq++; const tag = crypto.randomBytes(3).toString('hex') + seq; const phone = randPhone();
    const email = `sr04.${name}.${tag}@example.test`; const password = 'Sr04!Pass_' + tag;
    const r = await api('POST', '/api/auth/register', { body: { full_name: 'SR04 ' + name, email, phone, password } });
    if (!(r.status === 200 || r.status === 201)) throw new Error('register ' + name + ' ' + r.text.slice(0, 200));
    const id = Number((await q1('SELECT id FROM users WHERE phone=$1', [phone])).id); return U[name] = { id, email, phone, password, token: r.json.token }; };
  const login = async (u) => { const r = await api('POST', '/api/auth/login', { body: { email: u.email, password: u.password } }); return r.json && r.json.token; };
  const me = async (tok) => (await api('GET', '/api/auth/sessions/me', { tok })).status;
  try {
    t('server up (boot 1: shared admin configured, opt-in dev OTP file)', await boot(), log.slice(-600));
    for (const n of ['otp1', 'otp2', 'otp3', 'otp4', 'otp5', 'otp6', 's1', 's2', 's3', 's4', 's5']) await mk(n);
    const sessionsHashed = await hasCol('user_sessions', 'session_token_hash');

    // ===================================================================== OTP
    await section('OTP older-code attack', async () => {
      const u = U.otp1; await clearThrottle();
      await api('POST', '/api/auth/otp/request', { body: { phone: u.phone } });
      await sleep(61000); // past the OTP-4 60 s request cooldown, so a second code really is issued
      await api('POST', '/api/auth/otp/request', { body: { phone: u.phone } });
      const [older, newer] = codes(u.phone);
      t('fixture: two codes were issued 61 s apart', !!older && !!newer, codes(u.phone).length);
      const live = Number((await q1(`SELECT count(*)::int n FROM auth_otp_codes WHERE phone=$1 AND consumed_at IS NULL AND expires_at>NOW() ${await hasCol('auth_otp_codes', 'superseded_at') ? 'AND superseded_at IS NULL' : ''}`, [u.phone])).n);
      t('a new code supersedes the older one (exactly one live code)', live === 1, live);
      const st = {}; for (let i = 0; i < 60; i++) { const r = await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: wrongCode([older, newer]) } }); st[r.status] = (st[r.status] || 0) + 1; }
      console.log('  info: 60 wrong guesses →', JSON.stringify(st));
      t('wrong guesses are refused (401/429), never accepted', !st[200], st);
      await clearThrottle(); // isolate the code-level defence from the throttle
      const r1 = await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: older } });
      t('EXPLOIT C-1: the OLDER code is refused after 60 wrong guesses', r1.status !== 200 && !(r1.json && r1.json.token), r1.status);
      const r2 = await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: newer } });
      t('the newer code is also refused once its attempts are spent', r2.status !== 200, r2.status);
    });
    await section('OTP attempt limit across challenges', async () => {
      const u = U.otp2; await clearThrottle();
      await api('POST', '/api/auth/otp/request', { body: { phone: u.phone } }); const [c] = codes(u.phone);
      for (let i = 0; i < 3; i++) await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: wrongCode([c]) } });
      await pool.query('DELETE FROM howdi_auth_throttle').catch(() => {}); await pool.query('DELETE FROM howdi_otp_guard').catch(() => {});
      const r = await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: c } });
      t('after 3 wrong guesses the correct code is refused (used-up code, generic refusal)', r.status !== 200 && !(r.json && r.json.token), r.status);
      const rows = (await pool.query(`SELECT attempts,max_attempts FROM auth_otp_codes WHERE phone=$1`, [u.phone])).rows;
      t('the attempt counter reached the per-code cap', rows.some((x) => x.attempts >= x.max_attempts), rows);
    });
    await section('OTP concurrent guesses', async () => {
      const u = U.otp3; await clearThrottle();
      await api('POST', '/api/auth/otp/request', { body: { phone: u.phone } }); const [c] = codes(u.phone);
      const rs = await Promise.all(Array.from({ length: 25 }, () => api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: wrongCode([c]) } })));
      const charged = Number((await q1(`SELECT COALESCE(max(attempts),0)::int n FROM auth_otp_codes WHERE phone=$1`, [u.phone])).n);
      t('25 parallel wrong guesses: none succeeds', rs.every((r) => r.status !== 200), rs.map((r) => r.status));
      t('parallel guesses cannot exceed the per-code cap without locking the code (attempts >= 3)', charged >= 3, charged);
      await clearThrottle();
      t('the correct code is refused after the parallel burst', (await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: c } })).status !== 200);
    });
    await section('OTP single use, replay, parallel correct code, expiry, cooldown, hashing', async () => {
      const u = U.otp4; await clearThrottle();
      await api('POST', '/api/auth/otp/request', { body: { phone: u.phone } }); const [c] = codes(u.phone);
      const before = Number((await q1('SELECT count(*)::int n FROM user_sessions WHERE user_id=$1', [u.id])).n);
      const rs = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: c } })));
      t('8 parallel verifications of the correct code: exactly one succeeds', rs.filter((r) => r.status === 200).length === 1, rs.map((r) => r.status));
      t('exactly one session created', Number((await q1('SELECT count(*)::int n FROM user_sessions WHERE user_id=$1', [u.id])).n) - before === 1);
      t('replay of a consumed code is refused', (await api('POST', '/api/auth/otp/verify', { body: { phone: u.phone, code: c } })).status !== 200);
      const row = await q1(`SELECT code_hash FROM auth_otp_codes WHERE phone=$1 ORDER BY created_at DESC LIMIT 1`, [u.phone]);
      t('stored code is keyed (HMAC), not the reversible unsalted SHA-256', row && row.code_hash !== sha(`otp:${u.phone}:${c}`) && /^h2:[0-9a-f]{64}$/.test(row.code_hash), row && row.code_hash.slice(0, 8));
      const v = U.otp5; await clearThrottle();
      await api('POST', '/api/auth/otp/request', { body: { phone: v.phone } }); await api('POST', '/api/auth/otp/request', { body: { phone: v.phone } });
      t('cooldown: two requests inside 60 s issue one code', codes(v.phone).length === 1, codes(v.phone).length);
      const [cv] = codes(v.phone); await pool.query(`UPDATE auth_otp_codes SET expires_at=NOW()-INTERVAL '1 second' WHERE phone=$1`, [v.phone]);
      const re = await api('POST', '/api/auth/otp/verify', { body: { phone: v.phone, code: cv } });
      t('an expired code is refused (generic 401)', re.status === 401, re.status);
    });
    await section('OTP verification throttled independently of generation', async () => {
      await clearThrottle(); const ghost = randPhone(); const st = [];
      for (let i = 0; i < 12; i++) st.push((await api('POST', '/api/auth/otp/verify', { body: { phone: ghost, code: '1234' } })).status);
      t('EXPLOIT C-1b: per-phone verify throttle trips (429) with no code ever requested', st.slice(10).every((s) => s === 429), st);
      await clearThrottle(); const st2 = [];
      for (let i = 0; i < 25; i++) st2.push((await api('POST', '/api/auth/otp/verify', { body: { phone: randPhone(), code: '1234' } })).status);
      t('per-address verify throttle trips across many phones (429 after 20)', st2.slice(20).every((s) => s === 429), st2.slice(15));
      await clearThrottle();
      const a = await api('POST', '/api/auth/otp/request', { body: { phone: randPhone() } }); const b = await api('POST', '/api/auth/otp/request', { body: { phone: U.otp6.phone } });
      t('enumeration parity kept: unknown and known phone get byte-identical responses', a.status === 200 && a.text === b.text, [a.text, b.text]);
    });

    // ===================================================================== Sessions (Phase A)
    await section('session storage', async () => {
      const u = U.s1; const tok = u.token;
      const row = await q1(`SELECT * FROM user_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`, [u.id]);
      t('EXPLOIT A-1: the database row carries a SHA-256 hash of the bearer token', sessionsHashed && row.session_token_hash === sha(tok), sessionsHashed);
      const dec = (() => { try { return Buffer.from(tok.replace(/^howdi-session-/, ''), 'base64url').toString('utf8'); } catch { return ''; } })();
      t('A-2: the token is opaque (v2 format, no account id inside)', /^howdi-session-v2-[A-Za-z0-9_-]{43}$/.test(tok) && !dec.startsWith(String(u.id) + ':'), tok.slice(0, 20));
      t('Phase A compat: plaintext column still written (rollback-safe until Phase C)', row.session_token === tok);
      const list = await api('GET', '/api/auth/sessions/me', { tok });
      t('session list exposes no token or hash', list.status === 200 && !/session_token|howdi-session-|[0-9a-f]{64}/.test(list.text), list.text.slice(0, 200));
      for (const [label, bad] of [['empty', ''], ['short', 'abc'], ['oversized', 'x'.repeat(5000)], ['invalid characters', 'howdi-session-v2-%$<>;' + 'a'.repeat(40)], ['SQL-shaped', "' OR '1'='1' -- " + 'a'.repeat(30)], ['hash instead of token', row.session_token_hash || sha('x')]])
        t(`malformed bearer (${label}) → 401, not 500`, (await me(bad)) === 401);
    });
    let legacyTok = '';
    await section('legacy plaintext session (pre-SR-04 row) keeps working and is upgraded lazily', async () => {
      const u = U.s2; legacyTok = 'howdi-session-' + Buffer.from(`${u.id}:${Date.now()}:${crypto.randomBytes(18).toString('hex')}`).toString('base64url');
      await pool.query(`INSERT INTO user_sessions(user_id,session_token,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')`, [u.id, legacyTok]);
      const rs = await Promise.all(Array.from({ length: 10 }, () => me(legacyTok)));
      t('10 parallel first requests with a legacy token are all authenticated', rs.every((s) => s === 200), rs);
      const row = await q1(`SELECT * FROM user_sessions WHERE session_token=$1`, [legacyTok]);
      t('the legacy row now has its hash (exactly one row, plaintext kept for rollback)', sessionsHashed && row.session_token_hash === sha(legacyTok) && Number((await q1(`SELECT count(*)::int n FROM user_sessions WHERE session_token=$1`, [legacyTok])).n) === 1);
      t('legacy token still works after the upgrade', (await me(legacyTok)) === 200);
    });
    await section('revocation paths', async () => {
      const u = U.s3; const a = u.token, b = await login(u), c = await login(u);
      const legacy = 'howdi-session-' + Buffer.from(`${u.id}:${Date.now()}:${crypto.randomBytes(18).toString('hex')}`).toString('base64url');
      await pool.query(`INSERT INTO user_sessions(user_id,session_token,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')`, [u.id, legacy]);
      t('fixture: three new-format sessions + one legacy session work', [a, b, c, legacy].length === 4 && (await me(b)) === 200 && (await me(legacy)) === 200);
      const lo = await api('POST', '/api/auth/logout', { tok: c });
      t('logout (new token) → 200 and the token is dead', lo.status === 200 && (await me(c)) === 401);
      const all = await api('POST', '/api/auth/logout-all-devices', { tok: a, body: { session_token: a } });
      t('logout-others keeps the presented session', all.status === 200 && (await me(a)) === 200, all.status);
      t('logout-others revokes the other new-format session', (await me(b)) === 401);
      t('logout-others revokes the legacy plaintext session (no NULL-hash escape)', (await me(legacy)) === 401);
      const v = U.s4; const legacyKeep = 'howdi-session-' + Buffer.from(`${v.id}:${Date.now()}:${crypto.randomBytes(18).toString('hex')}`).toString('base64url');
      await pool.query(`INSERT INTO user_sessions(user_id,session_token,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')`, [v.id, legacyKeep]);
      const lo2 = await api('POST', '/api/auth/logout', { tok: legacyKeep });
      t('logout with a legacy token revokes it', lo2.status === 200 && (await me(legacyKeep)) === 401);
      const pw = await api('POST', '/api/auth/change-password', { tok: v.token, body: { current_password: v.password, new_password: v.password + 'X9!' } });
      t('password change revokes every session (hashed rows included)', pw.status === 200 && (await me(v.token)) === 401, pw.status);
      const w = U.s5; await pool.query(`UPDATE users SET account_status='SUSPENDED' WHERE id=$1`, [w.id]);
      t('suspension revokes hashed sessions', (await me(w.token)) === 401);
    });
    await section('shared admin with configured credentials', async () => {
      t('correct configured credentials → 200', (await api('POST', '/api/admin/login', { body: { username: AU, password: AP } })).status === 200);
      t('wrong password → 401', (await api('POST', '/api/admin/login', { body: { username: AU, password: AP + 'x' } })).status === 401);
      t('empty password → 401', (await api('POST', '/api/admin/login', { body: { username: AU, password: '' } })).status === 401);
      t('admin/admin → refused', (await api('POST', '/api/admin/login', { body: { username: 'admin', password: 'admin' } })).status !== 200);
    });
    // seed rows that predate SR-04 (no hash) to prove the start-up backfill
    const seeded = [];
    for (let i = 0; i < 3; i++) { const tk = 'howdi-session-' + Buffer.from(`${U.s1.id}:${Date.now()}:${crypto.randomBytes(18).toString('hex')}`).toString('base64url'); seeded.push(tk);
      await pool.query(`INSERT INTO user_sessions(user_id,session_token,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')`, [U.s1.id, tk]); }
    if (sessionsHashed) await pool.query(`UPDATE user_sessions SET session_token_hash=NULL WHERE session_token = ANY($1)`, [seeded]);
    await stop();

    // ===================================================================== boot 2: no shared credentials, no dev OTP opt-in
    const otpEvidenceBeforeNoOptIn = fs.existsSync(otpFile()) ? sha(fs.readFileSync(otpFile())) : null;
    t('server up (boot 2: no ADMIN_USERNAME/ADMIN_PASSWORD, development, no OTP opt-in)', await boot({ ADMIN_USERNAME: undefined, ADMIN_PASSWORD: undefined, HOWDI_DEV_OTP_LOG: undefined }), log.slice(-600));
    await section('admin default credentials', async () => {
      for (const env of ['development']) {
        const r = await api('POST', '/api/admin/login', { body: { username: 'admin', password: 'admin' } });
        t(`EXPLOIT B-1: admin/admin with no configured credentials (${env}) → 503, no session`, r.status === 503 && !(r.json && r.json.token), [r.status, r.text.slice(0, 80)]);
        t('empty username/password with no configured credentials → not 200', (await api('POST', '/api/admin/login', { body: { username: '', password: '' } })).status !== 200);
      }
    });
    await section('start-up backfill and dev OTP opt-in', async () => {
      t('start-up backfill hashed the pre-SR-04 rows', sessionsHashed && Number((await q1(`SELECT count(*)::int n FROM user_sessions WHERE session_token = ANY($1) AND session_token_hash IS NOT NULL`, [seeded])).n) === 3, log.match(/SR-04 session tokens:[^\n]*/));
      t('backfilled sessions still authenticate', (await me(seeded[0])) === 200);
      await clearThrottle(); await api('POST', '/api/auth/otp/request', { body: { phone: U.otp6.phone } });
      const otpEvidenceAfterNoOptIn = fs.existsSync(otpFile()) ? sha(fs.readFileSync(otpFile())) : null;
      t('OTP opt-out boot does not change existing OTP evidence', otpEvidenceAfterNoOptIn === otpEvidenceBeforeNoOptIn);
    });
    const newTok = U.s1.token;
    await stop();

    // ===================================================================== boot 3: rollback rehearsal on the older build
    if (process.env.SR04_BASELINE_BACKEND) {
      t('server up (boot 3: OLDER build on the migrated database)', await boot({}, process.env.SR04_BASELINE_BACKEND), log.slice(-600));
      await section('rollback compatibility (Phase A)', async () => {
        t('older build accepts a session issued by the SR-04 build (compat mode)', (await me(newTok)) === 200);
        t('older build accepts a lazily upgraded legacy session', (await me(legacyTok)) === 200);
        t('older build still refuses revoked sessions', (await me(U.s3.token)) === 200 && (await me(U.s4.token)) === 401);
      });
      await stop();
    }

    // ===================================================================== boot 4: Phase C rehearsal on THIS disposable database only
    if (sessionsHashed) {
      t('server up (boot 4: hash_only mode, before cutover)', await boot({ HOWDI_SESSION_TOKEN_MODE: 'hash_only' }), log.slice(-600));
      await section('hash_only mode and prepared Phase C cutover (disposable database only)', async () => {
        const plainOnly = 'howdi-session-' + Buffer.from(`${U.s1.id}:${Date.now()}:${crypto.randomBytes(18).toString('hex')}`).toString('base64url');
        await pool.query(`INSERT INTO user_sessions(user_id,session_token,expires_at) VALUES($1,$2,NOW()+INTERVAL '1 day')`, [U.s1.id, plainOnly]);
        t('hash_only: a plaintext-only row is NOT accepted (no fallback)', (await me(plainOnly)) === 401);
        t('hash_only: hashed sessions keep working', (await me(newTok)) === 200);
        const fresh = await login(U.s1);
        t('hash_only: new sign-in stores no plaintext', fresh && (await q1(`SELECT session_token FROM user_sessions WHERE session_token_hash=$1`, [sha(fresh)])).session_token === null);
        const { cutover, counts } = require(path.join(HERE, 'scripts/sr04-session-cutover.cjs'));
        const c0 = await counts(pool); const dry = await cutover(pool);
        t('cutover dry run is read-only', dry.mode === 'dry-run' && JSON.stringify(await counts(pool)) === JSON.stringify(c0), dry);
        t('cutover refuses without the confirmation phrase', (await cutover(pool, { execute: true })).mode === 'refused');
        const ex = await cutover(pool, { execute: true, confirm: 'FORCED-RELOGIN' });
        t('cutover executed: every session revoked, zero plaintext, CHECK in place', ex.mode === 'executed' && ex.after.active_sessions === 0 && ex.after.rows_with_plaintext === 0, ex);
        t('forced re-login: previously valid tokens are refused', (await me(newTok)) === 401 && (await me(fresh)) === 401);
        let blocked = false; try { await pool.query(`UPDATE user_sessions SET session_token='x' WHERE id=(SELECT id FROM user_sessions LIMIT 1)`); } catch { blocked = true; }
        t('plaintext can no longer be written (CHECK constraint)', blocked);
        const again = await login(U.s1);
        t('after cutover people can sign in again (hash_only)', !!again && (await me(again)) === 200);
      });
      await stop();
    }
    const egress = fs.existsSync(EGRESS) ? fs.readFileSync(EGRESS, 'utf8').trim() : '';
    t('no outbound network calls attempted', !egress, egress.slice(0, 300));
  } catch (e) { fail++; console.log('CRASH', e && e.stack || e); }
  finally {
    await stop();
    await pool.end(); await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`).catch(() => { }); await admin.end();
    console.log(`sr04-remediation: ${pass} passed, ${fail} failed (database ${db})`); process.exit(fail ? 1 : 0);
  }
})();
