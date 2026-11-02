// Forgot password (reset an existing password with a code). Requires explicit C4 loopback targets.
// Synthetic phones only. OTP codes come from the test delivery log and are never printed.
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
const OLD = 'Vx7!qLm2#Tz9Ro';
const NEW = 'Kestrel-Harbour-73!';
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
const resetCodes = async (phone) => (await pool.query(`SELECT count(*)::int n FROM auth_otp_codes WHERE phone = $1 AND purpose = 'password_reset'`, [phone])).rows[0].n;
async function newCode(phone, before, ms = 20000) { const until = Date.now() + ms; while (Date.now() < until) { const r = logRows(phone); if (r.length > before) return r[r.length - 1].code; await sleep(500); } return null; }
async function signup(phone, name, password) {
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const code = await newCode(phone, 0);
  await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code });
  return call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name, ...(password ? { password } : { passwordless: true }) });
}

(async () => {
  const pwPhone = rnd('91'); const plPhone = rnd('92'); const nobody = rnd('93');
  const a = await signup(pwPhone, 'Reset Tester', OLD);
  const b = await signup(plPhone, 'No Password', null);
  ok('setup: a password account and a passwordless account exist', a.status === 201 && b.status === 201, `${a.status}/${b.status}`);
  const tokenA = a.data.token;
  const login2 = await call('POST', '/api/auth/login', { phone: pwPhone, password: OLD });
  const tokenB = login2.data.token;

  // R1 no account-existence oracle
  const rKnown = await call('POST', '/api/auth/password/reset/request', { phone: pwPhone });
  const rPl = await call('POST', '/api/auth/password/reset/request', { phone: plPhone });
  const rNone = await call('POST', '/api/auth/password/reset/request', { phone: nobody });
  ok('R1 the same reply for a password account, a passwordless account and an unknown number',
    rKnown.status === 200 && rPl.status === 200 && rNone.status === 200 && rKnown.raw === rPl.raw && rPl.raw === rNone.raw, `${rKnown.status}/${rPl.status}/${rNone.status}`);
  // R2 no code for passwordless or unknown
  ok('R2 no reset code is issued for a passwordless account or an unknown number', (await resetCodes(plPhone)) === 0 && (await resetCodes(nobody)) === 0);
  const plTry = await call('POST', '/api/auth/password/reset', { phone: plPhone, code: '1234', new_password: NEW });
  ok('R2 a passwordless account cannot get a password through reset (401, still no password)', plTry.status === 401 &&
    (await pool.query(`SELECT password_enabled FROM users WHERE phone = $1`, [plPhone])).rows[0].password_enabled === false, `status ${plTry.status}`);
  // R3 code issued with its own purpose
  ok('R3 a reset code is issued for the password account (purpose password_reset)', (await resetCodes(pwPhone)) === 1);
  const resetCode = logRows(pwPhone).slice(-1)[0].code;
  // R3b a login code never resets a password (checked before any wrong attempt, so no attempt guard is involved)
  await sleep(31000); // SR-04 per-phone cooldown before another code
  const beforeLogin = logRows(pwPhone).length;
  await call('POST', '/api/auth/otp/request', { phone: pwPhone });
  const loginCode = await newCode(pwPhone, beforeLogin);
  const viaLogin = loginCode ? await call('POST', '/api/auth/password/reset', { phone: pwPhone, code: loginCode, new_password: NEW }) : { status: 0 };
  ok('R3b a login code cannot reset the password (401)', !!loginCode && loginCode !== resetCode && viaLogin.status === 401, `status ${viaLogin.status}`);
  ok('R3b the old password still works after the refused attempt', (await call('POST', '/api/auth/login', { phone: pwPhone, password: OLD })).status === 200);
  // R4 a reset code never signs in
  const otpLogin = await call('POST', '/api/auth/otp/verify', { phone: pwPhone, code: resetCode });
  ok('R4 the reset code does not sign anyone in', otpLogin.status >= 400 && !otpLogin.data.token, `status ${otpLogin.status}`);
  // R5 weak password refused before the code is used
  const weak = await call('POST', '/api/auth/password/reset', { phone: pwPhone, code: resetCode, new_password: 'abc' });
  ok('R5 a weak password is refused by the shared policy (400)', weak.status === 400, `status ${weak.status}`);
  // R6 wrong code refused
  const wrongCode = resetCode.split('').map((d) => (Number(d) + 1) % 10).join('');
  const wrong = await call('POST', '/api/auth/password/reset', { phone: pwPhone, code: wrongCode, new_password: NEW });
  ok('R6 a wrong code is refused (401)', wrong.status === 401, `status ${wrong.status}`);
  // R7 correct code resets (code still valid after the weak attempt)
  const good = await call('POST', '/api/auth/password/reset', { phone: pwPhone, code: resetCode, new_password: NEW });
  ok('R7 the right code and a strong password reset the password (200)', good.status === 200, `status ${good.status}`);
  // R8 every session revoked
  const s1 = await call('GET', '/api/onboarding/state', null, tokenA);
  const s2 = await call('GET', '/api/onboarding/state', null, tokenB);
  ok('R8 every earlier session is revoked (401 on both devices)', s1.status === 401 && s2.status === 401, `${s1.status}/${s2.status}`);
  // R9 old password refused, new password works
  const oldLogin = await call('POST', '/api/auth/login', { phone: pwPhone, password: OLD });
  const newLogin = await call('POST', '/api/auth/login', { phone: pwPhone, password: NEW });
  ok('R9 the old password no longer works; the new one does', oldLogin.status === 401 && newLogin.status === 200 && !!newLogin.data.token, `${oldLogin.status}/${newLogin.status}`);
  // R10 the code is single use
  const reuse = await call('POST', '/api/auth/password/reset', { phone: pwPhone, code: resetCode, new_password: 'Another-Strong-Pass-91!' });
  // Refused as already used (401) or by the attempt guard after earlier wrong tries (429); the password must not change.
  ok('R10 the code cannot be used twice (refused: 401 or 429)', reuse.status === 401 || reuse.status === 429, `status ${reuse.status}`);
  ok('R10 the password is unchanged after the refused reuse', (await call('POST', '/api/auth/login', { phone: pwPhone, password: NEW })).status === 200);
  await pool.end();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
