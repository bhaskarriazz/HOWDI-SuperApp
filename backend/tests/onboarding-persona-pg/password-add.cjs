// Optional password: Skip for now -> later add through the session-bound flow. Requires explicit C4 loopback targets.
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
const STRONG = 'Vx7!qLm2#Tz9Ro';
const WEAK = 'abc';
const results = [];
const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const rnd = () => '95' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch { }
  return { status: r.status, data, raw: JSON.stringify(data) };
}
const logRows = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
const codeFor = (phone) => { const r = logRows(phone); return r.length ? r[r.length - 1].code : null; };
async function requestCode(phone, path, token, maxWaitMs = 150000) {
  const before = logRows(phone).length;
  const until = Date.now() + maxWaitMs;
  while (Date.now() < until) {
    const r = await call('POST', path, { phone }, token);
    if (r.status === 429 && r.data.code === 'OTP_COOLDOWN') { await sleep(4000); continue; }
    await sleep(3000);
    if (logRows(phone).length > before) return codeFor(phone);
  }
  return null;
}
const dbPw = async (id) => (await pool.query(`SELECT password_hash, password_enabled FROM users WHERE id = $1`, [id])).rows[0];

(async () => {
  // Skip-for-now account: OTP-only, created through the real signup path with no password.
  const phone = rnd();
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const v = await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code: codeFor(phone) });
  const c = await call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name: 'Skip Password', passwordless: true });
  const token = c.data.token;
  const id = Number((await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0].id);
  const d0 = await dbPw(id);
  ok('P1 skip-for-now account: session created, password_enabled = false, password_hash = NULL, no generated credential',
    v.status === 200 && c.status === 201 && !!token && d0.password_enabled === false && d0.password_hash === null, `complete ${c.status}`);
  const st0 = await call('GET', '/api/auth/password/status', null, token);
  ok('P2 status reports no password', st0.status === 200 && st0.data.password_enabled === false, JSON.stringify(st0.data));
  const noSess = await call('POST', '/api/auth/password/add/request', {});
  ok('P3 add-password request without a session is refused (401)', noSess.status === 401, `status ${noSess.status}`);
  const pwLoginBefore = await call('POST', '/api/auth/login', { phone, password: STRONG });
  ok('P4 password login is refused before a password is added', pwLoginBefore.status === 401 && !pwLoginBefore.data.token, `status ${pwLoginBefore.status}`);

  const code = await requestCode(phone, '/api/auth/password/add/request', token);
  ok('P5 add-password request sends a code to the account phone (session + step-up)', !!code && /^[0-9]{4}$/.test(code));
  const weak = await call('POST', '/api/auth/password/add', { code, new_password: WEAK }, token);
  ok('P6 a weak password is refused by the shared policy (400)', weak.status === 400, `status ${weak.status}`);
  const wrong = await call('POST', '/api/auth/password/add', { code: code.split('').reverse().join('') === code ? '0000' : code.split('').map((d) => (Number(d) + 1) % 10).join(''), new_password: STRONG }, token);
  ok('P7 a wrong code is refused (401), no password is set', wrong.status === 401 && (await dbPw(id)).password_enabled === false, `status ${wrong.status}`);
  const added = await call('POST', '/api/auth/password/add', { code, new_password: STRONG }, token);
  const d1 = await dbPw(id);
  ok('P8 correct code + valid password: DB password_enabled = true and a scrypt hash is stored',
    added.status === 200 && d1.password_enabled === true && typeof d1.password_hash === 'string' && d1.password_hash.startsWith('scrypt$'),
    `status ${added.status}`);
  const again = await call('POST', '/api/auth/password/add', { code, new_password: 'Another-2#Bb8Qq' }, token);
  ok('P9 a second add is refused (409); an existing password is never replaced here', again.status === 409, `status ${again.status}`);
  const again2 = await call('POST', '/api/auth/password/add/request', {}, token);
  ok('P10 requesting a code once a password exists is refused (409)', again2.status === 409, `status ${again2.status}`);
  const pwLogin = await call('POST', '/api/auth/login', { phone, password: STRONG });
  ok('P11 password login works after the password is added', pwLogin.status === 200 && !!pwLogin.data.token, `status ${pwLogin.status}`);
  const badPw = await call('POST', '/api/auth/login', { phone, password: 'Wrong-1!Aaa' });
  ok('P12 wrong password is still refused', badPw.status === 401, `status ${badPw.status}`);
  const otpCode = await requestCode(phone, '/api/auth/otp/request', null);
  const otpLogin = otpCode ? await call('POST', '/api/auth/otp/verify', { phone, code: otpCode }) : { status: 0, data: {} };
  ok('P13 OTP login still works after the password is added (both methods)', otpLogin.status === 200 && !!otpLogin.data.token, `status ${otpLogin.status}`);
  const status2 = await call('GET', '/api/auth/password/status', null, otpLogin.data.token);
  ok('P14 status now reports a password', status2.data.password_enabled === true);

  // An account that already has a password cannot use the add flow at all.
  const pw = rnd();
  const s2 = await call('POST', '/api/auth/signup/start', { phone: pw });
  await call('POST', '/api/auth/signup/verify', { signup_token: s2.data.signup_token, code: codeFor(pw) });
  const c2 = await call('POST', '/api/auth/signup/complete', { signup_token: s2.data.signup_token, name: 'Has Password', password: STRONG });
  const r409 = await call('POST', '/api/auth/password/add/request', {}, c2.data.token);
  ok('P15 an account created with a password is refused by the add flow (409)', c2.status === 201 && r409.status === 409, `status ${r409.status}`);

  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  await pool.end();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e.message); await pool.end(); process.exit(2); });
