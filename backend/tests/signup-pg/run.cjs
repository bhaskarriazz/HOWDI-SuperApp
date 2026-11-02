#!/usr/bin/env node
// DEP-010 create-account verification: real server + DISPOSABLE PostgreSQL, test-file OTP delivery (NODE_ENV=test).
// Requires explicit C4 identity runner/app URLs and a separate disposable checkout; see tests/c4-pg/README.md.
// Prints a PASS/FAIL matrix. Codes are read from the test delivery log only; they are never printed.
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const guard = require('../c4-pg/target-guard.cjs');
const { validateOtpCheckout } = require('../c4-pg/otp-checkout-guard.cjs');
const targets = guard.validateIdentityTargets(process.env);
const BACKEND = path.join(__dirname, '..', '..');
const OTP_LOG = path.join(BACKEND, '.dev-otp-log.jsonl');
const PORT = 56000 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
guard.validateLocalHttpTarget('SIGNUP_BASE', BASE);
if (!process.env.C4_SOURCE_CHECKOUT_ROOT || !process.env.C4_DISPOSABLE_CHECKOUT_ROOT) throw new Error('C4_CHECKOUT_ROOTS_REQUIRED');
const SOURCE_ROOT = fs.realpathSync(process.env.C4_SOURCE_CHECKOUT_ROOT || '');
const CHECKOUT_ROOT = fs.realpathSync(process.env.C4_DISPOSABLE_CHECKOUT_ROOT || '');
const BACKEND_ROOT = fs.realpathSync(BACKEND);
if (!fs.existsSync(path.join(SOURCE_ROOT, '.git')) || !fs.existsSync(path.join(CHECKOUT_ROOT, '.git'))) throw new Error('C4_GIT_CHECKOUT_REQUIRED');
let otpExists = false; let otpIsSymlink = false;
try { const st = fs.lstatSync(OTP_LOG); otpExists = true; otpIsSymlink = st.isSymbolicLink(); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
validateOtpCheckout({ sourceRoot: SOURCE_ROOT, checkoutRoot: CHECKOUT_ROOT, backendRoot: BACKEND_ROOT,
  otpPath: OTP_LOG, otpExists, otpIsSymlink });
const PG = targets.runnerUrl;
const APP_PG = targets.appUrl;
const { Pool } = require('pg');
const STRONG = 'Vx7!qLm2#Tz9Ro';
const pool = new Pool({ connectionString: PG, max: 4 });
const matrix = [];
const rnd = () => '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

function record(step, ok, detail = '') { matrix.push({ step, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? '  — ' + detail : ''}`); }
async function api(method, p, { body, token, headers = {} } = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  const r = await fetch(BASE + p, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { }
  return { status: r.status, json, text };
}
function lastCode(phone) {
  const lines = fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean) : [];
  const hits = lines.map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
  return hits.length ? hits[hits.length - 1].code : null;
}
const codeCount = (phone) => (fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').split('\n').filter((l) => l.includes(`"phone":"${phone}"`)).length : 0);
const wrongOf = (c) => (c === '0000' ? '1111' : '0000');

async function waitUp() {
  for (let i = 0; i < 120; i++) { try { await fetch(BASE + '/api/shop/wishlist'); return true; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  return false;
}

(async () => {
  const server = spawn(process.execPath, [path.join(BACKEND, 'server.js')], {
    cwd: BACKEND,
    env: guard.isolatedServerEnv({ NODE_ENV: 'test', HOWDI_OTP_DELIVERY: 'test-file', DATABASE_URL: APP_PG, PORT, HOST: '127.0.0.1' }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = ''; server.stdout.on('data', (d) => (serverLog += d)); server.stderr.on('data', (d) => (serverLog += d));
  if (!(await waitUp())) { record('server starts', false, 'no response'); console.log(serverLog.slice(-800)); process.exit(1); }
  record('server starts against disposable DB', true);

  // ---- 1. Full journey: new account, verified, logout, login again
  const phoneA = rnd();
  const st = await api('POST', '/api/auth/signup/start', { body: { phone: phoneA } });
  const tokA = st.json?.signup_token;
  record('start returns a pending token and 4-digit length', st.status === 200 && tokA && st.json.code_length === 4);
  const codeA = lastCode(phoneA);
  record('start response never carries the code', Boolean(codeA) && !st.text.includes(codeA));
  record('code delivered to test log only (4 digits)', /^[0-9]{4}$/.test(codeA || ''));
  record('no account exists before verification', (await pool.query('SELECT 1 FROM users WHERE phone=$1', [phoneA])).rowCount === 0);

  const wrong = await api('POST', '/api/auth/signup/verify', { body: { signup_token: tokA, code: wrongOf(codeA) } });
  record('wrong code rejected', wrong.status === 400 && wrong.json?.reason === 'wrong', `status ${wrong.status}`);
  const ok = await api('POST', '/api/auth/signup/verify', { body: { signup_token: tokA, code: codeA } });
  record('correct code verifies pending signup', ok.status === 200 && ok.json?.stage === 'verified');
  const stat = await api('GET', '/api/auth/signup/status', { headers: { 'x-signup-token': tokA } });
  record('refresh/resume: status reports verified', stat.json?.stage === 'verified');
  const weak = await api('POST', '/api/auth/signup/complete', { body: { signup_token: tokA, name: 'Asha Test', password: '1234' } });
  record('weak password rejected at complete', weak.status === 400 && weak.json?.code === 'WEAK_PASSWORD');
  const done = await api('POST', '/api/auth/signup/complete', { body: { signup_token: tokA, name: 'Asha Test', password: STRONG } });
  record('complete creates account and signs in', done.status === 201 && typeof done.json?.token === 'string', `status ${done.status}`);
  const sessA = done.json?.token;
  const dbUser = await pool.query('SELECT id, email, master_id, howdi_id FROM users WHERE phone=$1', [phoneA]);
  record('account row: null email, master id, howdi id', dbUser.rowCount === 1 && dbUser.rows[0].email === null && dbUser.rows[0].master_id && dbUser.rows[0].howdi_id);
  record('identity_master and identity_accounts created', (await pool.query('SELECT 1 FROM identity_accounts WHERE user_id=$1', [dbUser.rows[0].id])).rowCount === 1);
  record('CUSTOMER role linked', (await pool.query(`SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='CUSTOMER'`, [dbUser.rows[0].id])).rowCount === 1);
  const wl = await api('GET', '/api/shop/wishlist', { token: sessA });
  record('new session authorised on a protected route', wl.status === 200, `status ${wl.status}`);
  const replayC = await api('POST', '/api/auth/signup/complete', { body: { signup_token: tokA, name: 'Asha Test', password: STRONG } });
  record('replayed complete rejected (single account)', replayC.status === 409);
  const replayV = await api('POST', '/api/auth/signup/verify', { body: { signup_token: tokA, code: codeA } });
  record('replayed verify does not re-create or re-verify', replayV.status !== 201 && (await pool.query('SELECT COUNT(*)::int n FROM users WHERE phone=$1', [phoneA])).rows[0].n === 1);

  const out = await api('POST', '/api/auth/logout', { token: sessA });
  record('logout returns 200', out.status === 200);
  const after = await api('GET', '/api/shop/wishlist', { token: sessA });
  record('logout invalidates the server session (401 on reuse)', after.status === 401, `status ${after.status}`);
  const row = await pool.query(`SELECT s.is_active, s.revoked_reason FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE u.phone=$1 ORDER BY s.id DESC LIMIT 1`, [phoneA]);
  record('session row revoked in database (LOGOUT)', row.rows[0]?.is_active === false && row.rows[0]?.revoked_reason === 'LOGOUT');
  const login = await api('POST', '/api/auth/login', { body: { phone: phoneA, password: STRONG } });
  record('login again with the new account', login.status === 200 && typeof (login.json?.token) === 'string', `status ${login.status}`);
  const wl2 = await api('GET', '/api/shop/wishlist', { token: login.json?.token });
  record('home (protected) reachable after re-login', wl2.status === 200);

  // ---- 2. Invalid / expired / attempt limits
  const pB = rnd(); const sB = await api('POST', '/api/auth/signup/start', { body: { phone: pB } });
  const cB = lastCode(pB);
  await pool.query(`UPDATE auth_otp_codes SET expires_at = NOW() - INTERVAL '1 minute' WHERE phone=$1 AND purpose='signup'`, [pB]);
  const expired = await api('POST', '/api/auth/signup/verify', { body: { signup_token: sB.json.signup_token, code: cB } });
  record('expired code rejected', expired.status === 400 && ['expired', 'wrong'].includes(expired.json?.reason), expired.json?.reason);

  const pC = rnd(); const sC = await api('POST', '/api/auth/signup/start', { body: { phone: pC } });
  const cC = lastCode(pC); let lastReason = null;
  for (let i = 0; i < 3; i++) lastReason = (await api('POST', '/api/auth/signup/verify', { body: { signup_token: sC.json.signup_token, code: wrongOf(cC) } })).json?.reason;
  const afterLimit = await api('POST', '/api/auth/signup/verify', { body: { signup_token: sC.json.signup_token, code: cC } });
  record('attempt limit: correct code refused after failed guesses', afterLimit.status === 400 && afterLimit.json?.stage !== 'verified', `last reason ${lastReason}`);

  // ---- 3. Resend cooldown and generic answer
  const pD = rnd(); const sD = await api('POST', '/api/auth/signup/start', { body: { phone: pD } });
  const before = codeCount(pD);
  const rs = await api('POST', '/api/auth/signup/resend', { body: { signup_token: sD.json.signup_token } });
  record('resend within cooldown answers 200 without a new code', rs.status === 200 && codeCount(pD) === before);

  // ---- 4. Duplicate registration (phone already has an account)
  const pE = rnd();
  await pool.query(`INSERT INTO users (full_name,email,phone,password_hash,howdi_id,identity_uuid,account_type_id,account_status,role,is_active) VALUES ('Existing','',$1,'x','H-DUP-'||$1,gen_random_uuid(),(SELECT id FROM account_types WHERE code='CUSTOMER' LIMIT 1),'ACTIVE','customer',TRUE)`, [pE]).catch(async () => {
    await pool.query(`INSERT INTO users (full_name,phone,password_hash,howdi_id,identity_uuid,account_type_id,account_status,role,is_active) VALUES ('Existing',$1,'x',$2,gen_random_uuid(),(SELECT id FROM account_types WHERE code='CUSTOMER' LIMIT 1),'ACTIVE','customer',TRUE)`, [pE, 'H-DUP-' + pE]);
  });
  const sE = await api('POST', '/api/auth/signup/start', { body: { phone: pE } });
  const cE = lastCode(pE);
  const vE = await api('POST', '/api/auth/signup/verify', { body: { signup_token: sE.json.signup_token, code: cE } });
  const dupE = await api('POST', '/api/auth/signup/complete', { body: { signup_token: sE.json.signup_token, name: 'Asha Test', password: STRONG } });
  record('duplicate phone refused at complete (409), no second account', vE.status === 200 && dupE.status === 409 && (await pool.query('SELECT COUNT(*)::int n FROM users WHERE phone=$1', [pE])).rows[0].n === 1);

  // ---- 5. Concurrency: two completes on one verified signup create exactly one account
  const pF = rnd(); const sF = await api('POST', '/api/auth/signup/start', { body: { phone: pF } });
  await api('POST', '/api/auth/signup/verify', { body: { signup_token: sF.json.signup_token, code: lastCode(pF) } });
  const [r1, r2] = await Promise.all([1, 2].map(() => api('POST', '/api/auth/signup/complete', { body: { signup_token: sF.json.signup_token, name: 'Asha Test', password: STRONG } })));
  record('concurrent completes: exactly one 201', [r1.status, r2.status].filter((s) => s === 201).length === 1, `${r1.status}/${r2.status}`);

  // ---- 5b. Overlapping starts for one phone leave only the latest pending token usable
  const pJ = rnd();
  const [j1, j2] = await Promise.all([1, 2].map(() => api('POST', '/api/auth/signup/start', { body: { phone: pJ } })));
  const jTokens = [j1.json?.signup_token, j2.json?.signup_token];
  record('concurrent starts return distinct signup tokens', j1.status === 200 && j2.status === 200 && jTokens[0] && jTokens[1] && jTokens[0] !== jTokens[1]);
  const jStates = await Promise.all(jTokens.map((token) => api('GET', '/api/auth/signup/status', { headers: { 'x-signup-token': token } })));
  const activeIndex = jStates.findIndex((r) => r.json?.stage === 'code_pending');
  const expiredIndex = jStates.findIndex((r) => r.json?.stage === 'expired');
  const pendingStarts = await pool.query(`SELECT count(*)::int AS n FROM auth_signup_pending WHERE phone = $1 AND completed_at IS NULL AND expires_at > NOW()`, [pJ]);
  record('overlapping starts expire the older token and keep exactly one active token', activeIndex >= 0 && expiredIndex >= 0 && activeIndex !== expiredIndex && pendingStarts.rows[0]?.n === 1,
    `stages ${jStates.map((r) => r.json?.stage).join('/')}, active rows ${pendingStarts.rows[0]?.n}`);
  const staleVerify = await api('POST', '/api/auth/signup/verify', { body: { signup_token: jTokens[expiredIndex], code: lastCode(pJ) } });
  const currentVerify = await api('POST', '/api/auth/signup/verify', { body: { signup_token: jTokens[activeIndex], code: lastCode(pJ) } });
  record('expired overlapping token cannot consume the phone OTP', staleVerify.status === 410);
  record('latest overlapping token can verify with the current phone-bound OTP', currentVerify.status === 200 && currentVerify.json?.stage === 'verified');

  // ---- 6. Interrupted signup: pending remains expired after its window
  const pG = rnd(); const sG = await api('POST', '/api/auth/signup/start', { body: { phone: pG } });
  await pool.query(`UPDATE auth_signup_pending SET expires_at = NOW() - INTERVAL '1 minute' WHERE phone=$1`, [pG]);
  const exG = await api('POST', '/api/auth/signup/complete', { body: { signup_token: sG.json.signup_token, name: 'Asha Test', password: STRONG } });
  record('expired signup token cannot complete (410)', exG.status === 410);

  // ---- 7. Expired session
  const sessExp = (await api('POST', '/api/auth/login', { body: { phone: phoneA, password: STRONG } })).json?.token;
  await pool.query(`UPDATE user_sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id=(SELECT id FROM users WHERE phone=$1) AND is_active=TRUE`, [phoneA]);
  const expS = await api('GET', '/api/shop/wishlist', { token: sessExp });
  record('expired session rejected (401)', expS.status === 401);

  // ---- 8. ID-PHONE-01: a +91 number is stored as the national number that sign-in looks up (never truncated)
  const nat = rnd(); const intl = '+91 ' + nat.slice(0, 5) + ' ' + nat.slice(5); const truncated = ('91' + nat).slice(0, 10);
  const sI = await api('POST', '/api/auth/signup/start', { body: { phone: intl } });
  record('ID-PHONE-01 +91 number accepted at start', sI.status === 200 && Boolean(sI.json?.signup_token), `status ${sI.status}`);
  const cI = lastCode(nat);
  record('ID-PHONE-01 code delivered for the national number', /^[0-9]{4}$/.test(cI || '') && lastCode(truncated) === null);
  await api('POST', '/api/auth/signup/verify', { body: { signup_token: sI.json?.signup_token, code: cI } });
  const dI = await api('POST', '/api/auth/signup/complete', { body: { signup_token: sI.json?.signup_token, name: 'Asha Test', password: STRONG } });
  record('ID-PHONE-01 account created', dI.status === 201, `status ${dI.status}`);
  const rowI = await pool.query('SELECT phone FROM users WHERE phone = $1 OR phone = $2', [nat, truncated]);
  record('ID-PHONE-01 stored phone is the national number, not the truncated one', rowI.rowCount === 1 && rowI.rows[0].phone === nat, JSON.stringify(rowI.rows));
  const lI1 = await api('POST', '/api/auth/login', { body: { phone: '+91' + nat, password: STRONG } });
  const lI2 = await api('POST', '/api/auth/login', { body: { phone: nat, password: STRONG } });
  record('ID-PHONE-01 sign-in works with the +91 form and with the bare number', lI1.status === 200 && lI2.status === 200, `${lI1.status}/${lI2.status}`);
  const badI = await api('POST', '/api/auth/signup/start', { body: { phone: '+1 415 555 0100' } });
  record('ID-PHONE-01 malformed / non-Indian number refused (400), nothing pending', badI.status === 400 && (await pool.query(`SELECT 1 FROM auth_signup_pending WHERE phone IN ('1415555010', '4155550100')`)).rowCount === 0, `status ${badI.status}`);

  server.kill('SIGTERM');
  const fails = matrix.filter((m) => !m.ok).length;
  console.log(`\nSUMMARY ${matrix.length - fails} pass, ${fails} fail`);
  await pool.end();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error('harness error:', e.message); await pool.end().catch(() => {}); process.exit(1); });
