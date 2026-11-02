// Kisan security suite (founder Phase 7). Requires explicit C4 loopback targets and synthetic phones.
// OTP codes come from the test delivery log and are never printed. Each check records API behaviour and, where it
// matters, the database state.
'use strict';
const fs = require('fs');
const path = require('path');
const runnerSafety = require('../c4-pg/runner-safety.cjs');
const C4 = runnerSafety.validateIdentityHttpRunner(process.env, path.resolve(__dirname, '..', '..'), { includeOrg: false });
const BASE = process.env.BASE;
const DB = C4.runnerUrl;
const OTP_LOG = process.env.OTP_LOG;
const { Pool } = require('pg');
const pool = new Pool({ connectionString: DB });
const PW = 'Vx7!qLm2#Tz9Ro';
const results = [];
const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const rnd = (p) => p + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch { }
  return { status: r.status, data, raw: JSON.stringify(data) };
}
const logRows = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
const codeFor = (phone) => { const r = logRows(phone); return r.length ? r[r.length - 1].code : null; };
const wrongCode = (code) => { const n = String(code).length; return String((Number(code) + 1) % 10 ** n).padStart(n, '0'); };

// Fresh OTP-only account (no password credential), created through the real signup path.
async function freshPasswordless(prefix = '96') {
  const phone = rnd(prefix);
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const token = s.data.signup_token;
  const v = await call('POST', '/api/auth/signup/verify', { signup_token: token, code: codeFor(phone) });
  if (v.status !== 200) throw new Error('signup verify ' + v.status);
  const c = await call('POST', '/api/auth/signup/complete', { signup_token: token, name: 'Kisan Security', passwordless: true });
  if (c.status !== 201) throw new Error('signup complete ' + c.status);
  const id = (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0].id;
  return { phone, id: Number(id), token: c.data.token };
}
// Requests a fresh OTP and waits until the test log shows a NEW code (the server issues codes only after the resend window).
async function requestCode(phone, maxWaitMs = 150000) {
  const before = logRows(phone).length;
  const until = Date.now() + maxWaitMs;
  while (Date.now() < until) {
    await call('POST', '/api/auth/otp/request', { phone });
    await sleep(4000);
    if (logRows(phone).length > before) return codeFor(phone);
  }
  return null;
}
const select = (token, persona, primary = true) => call('PUT', '/api/onboarding/persona', { persona, primary }, token);
const profileOf = async (token, qs = '') => (await call('GET', '/api/kisan/profile' + qs, null, token));
const putProfile = (token, body) => call('PUT', '/api/kisan/profile', body, token);
const capsDb = async (id) => (await pool.query(
  `SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 ORDER BY r.code`, [id])).rows.map((r) => r.code);
const userRow = async (id) => (await pool.query(
  `SELECT phone, account_status, is_active, password_hash, password_enabled, full_name, role FROM users WHERE id = $1`, [id])).rows[0];
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  // ---- 1, 2, and the own-row contract ----
  const K1 = await freshPasswordless();
  const K2 = await freshPasswordless();
  await select(K1.token, 'KISAN'); await select(K2.token, 'KISAN');
  await putProfile(K1.token, { language_code: 'ta', location_text: 'Warangal' });
  await putProfile(K2.token, { language_code: 'hi', location_text: 'Pune' });
  const own1 = await profileOf(K1.token);
  const cross = await profileOf(K1.token, `?user_id=${K2.id}`);
  ok('S1 Kisan user cannot read another user\'s Kisan profile (read by user_id returns own row only)',
    cross.status === 200 && eq(cross.data.profile, own1.data.profile) && cross.data.profile.location_text === 'Warangal', `returned ${cross.data.profile?.language_code}/${cross.data.profile?.location_text}`);
  const k2Before = (await pool.query(`SELECT language_code, location_text FROM kisan_profiles WHERE user_id = $1`, [K2.id])).rows[0];
  const upd = await putProfile(K1.token, { user_id: K2.id, language_code: 'bn', location_text: 'HACKED' });
  const k2After = (await pool.query(`SELECT language_code, location_text FROM kisan_profiles WHERE user_id = $1`, [K2.id])).rows[0];
  const k1Db = (await pool.query(`SELECT language_code, location_text FROM kisan_profiles WHERE user_id = $1`, [K1.id])).rows[0];
  ok('S2 Kisan user cannot update another user\'s Kisan profile (DB: other row unchanged, own row updated)',
    upd.status === 200 && eq(k2Before, k2After) && k1Db.language_code === 'bn' && k1Db.location_text === 'HACKED', `K2 ${k2After.language_code}/${k2After.location_text}; K1 ${k1Db.language_code}`);
  const nonKisan = await freshPasswordless();
  const nk = await profileOf(nonKisan.token);
  const nkPut = await putProfile(nonKisan.token, { language_code: 'te' });
  ok('S2b a user without the Kisan persona cannot read or write a Kisan profile (403)', nk.status === 403 && nkPut.status === 403, `read ${nk.status}, write ${nkPut.status}`);

  // ---- 3. OTP replay ----
  const R = await freshPasswordless();
  const code3 = await requestCode(R.phone);
  const first = code3 ? await call('POST', '/api/auth/otp/verify', { phone: R.phone, code: code3 }) : { status: 0 };
  const replay = code3 ? await call('POST', '/api/auth/otp/verify', { phone: R.phone, code: code3 }) : { status: 0 };
  const consumed = (await pool.query(`SELECT COUNT(*)::int n FROM auth_otp_codes WHERE phone = $1 AND consumed_at IS NOT NULL`, [R.phone])).rows[0].n;
  ok('S3 OTP replay is rejected (first use 200, second use refused, DB shows the code consumed)', first.status === 200 && replay.status !== 200 && consumed >= 1, `first ${first.status}, replay ${replay.status}, consumed ${consumed}`);

  // ---- 4. Expired OTP ----
  const E = await freshPasswordless();
  const code4 = await requestCode(E.phone);
  await pool.query(`UPDATE auth_otp_codes SET expires_at = NOW() - INTERVAL '1 minute' WHERE phone = $1 AND consumed_at IS NULL AND superseded_at IS NULL`, [E.phone]);
  const expired = code4 ? await call('POST', '/api/auth/otp/verify', { phone: E.phone, code: code4 }) : { status: 0, raw: '' };
  ok('S4 expired OTP is rejected (not 200, no session issued)', expired.status !== 200 && !expired.data.token, `status ${expired.status}`);

  // ---- 5 and 6. Wrong attempts trigger protection; passwordless accounts never get the password redirect ----
  const W = await freshPasswordless();
  const code5 = await requestCode(W.phone);
  const seen = [];
  if (code5) {
    for (let i = 0; i < 8; i++) {
      const r = await call('POST', '/api/auth/otp/verify', { phone: W.phone, code: wrongCode(code5) });
      seen.push(r.status);
      if (r.raw.includes('OTP_PASSWORD_REQUIRED')) seen.push('PASSWORD_REDIRECT!');
      if (r.status === 429) break;
    }
  }
  const finalCorrect = code5 ? await call('POST', '/api/auth/otp/verify', { phone: W.phone, code: code5 }) : { status: 0 };
  ok('S5 wrong OTP attempts trigger the brute-force/rate protection (a 429 is reached) and the correct code is then refused',
    seen.includes(429) && finalCorrect.status !== 200, `attempt statuses ${seen.join(',')}; correct after lock ${finalCorrect.status}`);
  ok('S6 an OTP-only account is never redirected to the password path (no OTP_PASSWORD_REQUIRED)', !seen.includes('PASSWORD_REDIRECT!'), seen.join(','));

  // ---- 7 and 8. Suspension blocks OTP sign-in and revokes an existing session ----
  const SU = await freshPasswordless();
  await select(SU.token, 'KISAN');
  const code7 = await requestCode(SU.phone);
  await pool.query(`UPDATE users SET account_status = 'SUSPENDED' WHERE id = $1`, [SU.id]);
  const sus = code7 ? await call('POST', '/api/auth/otp/verify', { phone: SU.phone, code: code7 }) : { status: 0 };
  const suDb = await userRow(SU.id);
  ok('S7 a suspended user cannot authenticate through OTP (403, DB status SUSPENDED)', sus.status === 403 && suDb.account_status === 'SUSPENDED', `status ${sus.status}`);
  const sessionAfter = await call('GET', '/api/onboarding/state', null, SU.token);
  ok('S8 an existing session is invalidated when the account is suspended (401)', sessionAfter.status === 401, `status ${sessionAfter.status}`);

  // ---- 9. Persona request cannot inject role, capability, approval or verification ----
  const I = await freshPasswordless();
  const inj = await call('PUT', '/api/onboarding/persona', { persona: 'KISAN', primary: true, role: 'ADMIN', roles: ['VENDOR', 'TEACHER'], capabilities: ['WORKER'], status: 'ACTIVE', verified: true, approval_state: 'APPROVED' }, I.token);
  const injCaps = await capsDb(I.id);
  ok('S9 persona request cannot inject role, capability, approval or verification state (DB: CUSTOMER only)', inj.status === 200 && eq(injCaps, ['CUSTOMER']), injCaps.join(','));

  // ---- 10. Kisan profile request cannot modify protected account or auth fields ----
  const P = await freshPasswordless();
  await select(P.token, 'KISAN');
  const before10 = await userRow(P.id);
  const p10 = await putProfile(P.token, { language_code: 'te', user_id: 1, account_status: 'ADMIN', is_active: false, password_hash: 'x', password_enabled: true, phone: '9999999999', role: 'ADMIN', latitude: 17.3, longitude: 78.4 });
  const after10 = await userRow(P.id);
  const kpCols = (await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'kisan_profiles'`)).rows.map((r) => r.column_name);
  ok('S10 Kisan profile request cannot modify protected account or auth fields; no coordinates stored',
    p10.status === 200 && eq(before10, after10) && !kpCols.some((c) => /lat|lng|coord/i.test(c)), `language ${p10.data.profile?.language_code}`);

  // ---- 11 and 12. Logout -> OTP login restores the Kisan state; second device sees the same state ----
  const Q = await freshPasswordless();
  await select(Q.token, 'KISAN');
  await putProfile(Q.token, { language_code: 'kn', location_text: 'Mysuru' });
  const codeQ = await requestCode(Q.phone);
  const login2 = codeQ ? await call('POST', '/api/auth/otp/verify', { phone: Q.phone, code: codeQ }) : { status: 0, data: {} };
  const stA = (await call('GET', '/api/onboarding/state', null, Q.token)).data.state;
  const stB = (await call('GET', '/api/onboarding/state', null, login2.data.token)).data.state;
  const pfA = (await profileOf(Q.token)).data.profile;
  const pfB = (await profileOf(login2.data.token)).data.profile;
  ok('S12 second device/session restores the same Kisan state and profile', login2.status === 200 && eq(stA, stB) && eq(pfA, pfB), `profile ${pfB?.language_code}/${pfB?.location_text}`);
  await call('POST', '/api/auth/logout-all-devices', null, login2.data.token);
  const gone = await profileOf(login2.data.token);
  const codeQ2 = await requestCode(Q.phone);
  const relogin = codeQ2 ? await call('POST', '/api/auth/otp/verify', { phone: Q.phone, code: codeQ2 }) : { status: 0, data: {} };
  const stC = relogin.data.token ? (await call('GET', '/api/onboarding/state', null, relogin.data.token)).data.state : null;
  const pfC = relogin.data.token ? (await profileOf(relogin.data.token)).data.profile : null;
  ok('S11 logout then OTP login restores the Kisan persona, onboarding state and profile', gone.status === 401 && relogin.status === 200 && eq(stA, stC) && eq(pfA, pfC), `old session ${gone.status}, relogin ${relogin.status}`);

  // ---- 13. Password login fails safely when password_enabled = false ----
  const pw13 = await call('POST', '/api/auth/login', { phone: Q.phone, password: PW });
  const pw13b = await call('POST', '/api/auth/login', { phone: Q.phone, password: '' });
  ok('S13 password login fails safely for a passwordless account (401, no token, no 500)',
    pw13.status === 401 && !pw13.data.token && pw13b.status !== 500 && !pw13b.data.token, `statuses ${pw13.status}, ${pw13b.status}`);

  // ---- 14. Adding a password later must use the approved authenticated flow ----
  const cp14 = await call('POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'Another-2#Bb8Qq' }, relogin.data.token);
  const dbPw = await userRow(Q.id);
  ok('S14 a passwordless account cannot set a password through change-password (DB still has no password)',
    cp14.status !== 200 && dbPw.password_hash === null && dbPw.password_enabled === false, `status ${cp14.status}`);

  // ---- 15 and 16. Persona transitions never auto-grant privileged capability ----
  const T = await freshPasswordless();
  await select(T.token, 'PERSONAL');
  await select(T.token, 'STUDENT');
  await select(T.token, 'KISAN');
  ok('S15 Student -> Kisan leaves CUSTOMER only (DB)', eq(await capsDb(T.id), ['CUSTOMER']), (await capsDb(T.id)).join(','));
  for (const persona of ['WORKER', 'SELLER', 'TEACHER']) {
    await select(T.token, 'KISAN'); // return to Kisan between checks
    await select(T.token, persona);
    const caps = await capsDb(T.id);
    ok(`S16 Kisan -> ${persona} does not auto-grant a privileged capability before approval`, eq(caps, ['CUSTOMER']), caps.join(','));
  }

  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  await pool.end();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e.message); await pool.end(); process.exit(2); });
