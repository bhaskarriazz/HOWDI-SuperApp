// Devices (session list + sign out one device) and change password. Requires explicit C4 local HTTP target.
'use strict';
const fs = require('fs');
const path = require('path');
const runnerSafety = require('../c4-pg/runner-safety.cjs');
runnerSafety.validateHttpOtpRunner(process.env, path.resolve(__dirname, '..', '..'));
const BASE = process.env.BASE;
const OTP_LOG = process.env.OTP_LOG;
const PW = 'Vx7!qLm2#Tz9Ro'; const NEW = 'Harbour-Lantern-58!';
const results = [];
const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const rnd = (p) => p + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token, ua) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(ua ? { 'user-agent': ua } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let data = {}; try { data = JSON.parse(text); } catch { }
  return { status: r.status, data, text };
}
const logRows = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
async function newCode(phone, before, ms = 20000) { const until = Date.now() + ms; while (Date.now() < until) { const r = logRows(phone); if (r.length > before) return r[r.length - 1].code; await sleep(400); } return null; }
async function signup(phone, name) {
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const code = await newCode(phone, 0);
  await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code });
  return call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name, password: PW });
}
const login = async (phone, ua, pw = PW) => (await call('POST', '/api/auth/login', { phone, password: pw }, null, ua)).data.token;

(async () => {
  const p = rnd('71'); await signup(p, 'Device Owner');
  const phoneTok = await login(p, 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile');
  const laptopTok = await login(p, 'Mozilla/5.0 (Windows NT 10.0) Firefox/121');
  const list = await call('GET', '/api/auth/sessions/me', null, phoneTok);
  const sess = list.data.sessions || [];
  ok('S1 the device list is returned for the signed-in account', list.status === 200 && sess.length >= 3, `count ${sess.length}`);
  ok('S2 no row id, token, hash or IP address leaves the server', !/"id"|ip_address|session_token|howdi-session-|[0-9a-f]{64}/.test(list.text));
  ok('S3 each device has an opaque reference', sess.every((s) => /^[A-Za-z0-9_-]{22}$/.test(s.ref)));
  ok('S4 exactly one device is marked as this device', sess.filter((s) => s.current).length === 1);
  const laptopRef = (await call('GET', '/api/auth/sessions/me', null, laptopTok)).data.sessions.find((s) => s.current).ref;
  const meRef = sess.find((s) => s.current).ref;
  ok('S5 the current device cannot be signed out here (409, use Sign out)', (await call('POST', '/api/auth/sessions/revoke', { ref: meRef }, phoneTok)).status === 409);
  ok('S6 a malformed reference is refused (400)', (await call('POST', '/api/auth/sessions/revoke', { ref: '1' }, phoneTok)).status === 400);
  // another account cannot sign out this account's device
  const q = rnd('72'); await signup(q, 'Other Person'); const otherTok = await login(q);
  ok('S7 another account cannot sign out this device (404)', (await call('POST', '/api/auth/sessions/revoke', { ref: laptopRef }, otherTok)).status === 404);
  ok('S7 the laptop session still works after the refused attempt', (await call('GET', '/api/onboarding/state', null, laptopTok)).status === 200);
  const revokes = await Promise.all([
    call('POST', '/api/auth/sessions/revoke', { ref: laptopRef }, phoneTok),
    call('POST', '/api/auth/sessions/revoke', { ref: laptopRef }, phoneTok),
  ]);
  ok('S8 concurrent owner revocation has one winner and one stale-reference 404', revokes.filter((r) => r.status === 200).length === 1 && revokes.filter((r) => r.status === 404).length === 1, revokes.map((r) => r.status));
  ok('S8 the laptop session is refused afterwards (401)', (await call('GET', '/api/onboarding/state', null, laptopTok)).status === 401);
  ok('S8 this device keeps working', (await call('GET', '/api/onboarding/state', null, phoneTok)).status === 200);
  ok('S9 signing out an already signed-out device answers 404', (await call('POST', '/api/auth/sessions/revoke', { ref: laptopRef }, phoneTok)).status === 404);
  ok('S10 the list needs a session (401 without)', (await call('GET', '/api/auth/sessions/me')).status === 401);
  // change password
  const wrong = await call('POST', '/api/auth/change-password', { current_password: 'Not-The-Password-1!', new_password: NEW }, phoneTok);
  ok('C1 change password refuses a wrong current password (401)', wrong.status === 401, `status ${wrong.status}`);
  const weak = await call('POST', '/api/auth/change-password', { current_password: PW, new_password: 'abc' }, phoneTok);
  ok('C2 change password refuses a weak new password (400)', weak.status === 400, `status ${weak.status}`);
  const other = await login(p, 'Mozilla/5.0 (Macintosh) Safari/17');
  const ch = await call('POST', '/api/auth/change-password', { current_password: PW, new_password: NEW }, phoneTok);
  ok('C3 change password succeeds with the right current password (200)', ch.status === 200, `status ${ch.status}`);
  ok('C4 every device is signed out after the change', (await call('GET', '/api/onboarding/state', null, phoneTok)).status === 401 && (await call('GET', '/api/onboarding/state', null, other)).status === 401);
  ok('C5 the old password is refused and the new one works', !(await login(p, null, PW)) && !!(await login(p, null, NEW)));
  const logoutTok = await login(p, 'Q012 current-session logout check', NEW);
  ok('L1 the authenticated current session works before logout', !!logoutTok && (await call('GET', '/api/onboarding/state', null, logoutTok)).status === 200);
  ok('L2 current-session logout is idempotent and returns success', (await call('POST', '/api/auth/logout', null, logoutTok)).status === 200 && (await call('POST', '/api/auth/logout', null, logoutTok)).status === 200);
  ok('L3 the logged-out bearer session cannot be reused', (await call('GET', '/api/onboarding/state', null, logoutTok)).status === 401);
  ok('L4 logout without a bearer token is refused (401)', (await call('POST', '/api/auth/logout')).status === 401);
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
