// Account deactivation and deletion (founder direction 24 Oct 2026). Requires explicit C4 disposable targets; see ../c4-pg/README.md.
// Synthetic phones only; codes come from the test delivery log and are never printed.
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
async function newCode(phone, before, ms = 20000) { const until = Date.now() + ms; while (Date.now() < until) { const r = logRows(phone); if (r.length > before) return r[r.length - 1].code; await sleep(400); } return null; }
const codesFor = async (phone, purpose) => (await pool.query(`SELECT count(*)::int n FROM auth_otp_codes WHERE phone = $1 AND purpose = $2`, [phone, purpose])).rows[0].n;
const status = async (phone) => (await pool.query(`SELECT account_status FROM users WHERE phone = $1`, [phone])).rows[0]?.account_status;
const uid = async (phone) => (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0].id;
async function signup(phone, name) {
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const code = await newCode(phone, 0);
  await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code });
  return call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name, password: PW });
}
async function closeCode(phone, token) { const b = logRows(phone).length; const r = await call('POST', '/api/account/close/request', {}, token); return r.status === 200 ? newCode(phone, b) : null; }
const wrong = (c) => c.split('').map((d) => (Number(d) + 1) % 10).join('');

(async () => {
  // ---------- deactivation ----------
  const p1 = rnd('81'); const a = await signup(p1, 'Lifecycle One');
  const t1 = a.data.token; const t1b = (await call('POST', '/api/auth/login', { phone: p1, password: PW })).data.token;
  ok('setup: account created with two sessions', a.status === 201 && !!t1 && !!t1b);
  ok('D1 the step-up code needs a session (401 without)', (await call('POST', '/api/account/close/request', {})).status === 401);
  const c1 = await closeCode(p1, t1);
  ok('D2 a step-up code (purpose account_close) is sent to the account phone', !!c1 && (await codesFor(p1, 'account_close')) === 1);
  const bad = await call('POST', '/api/account/deactivate', { code: wrong(c1) }, t1);
  ok('D3 a wrong code is refused and nothing changes', bad.status === 401 && (await status(p1)) === 'ACTIVE', `status ${bad.status}`);
  const d = await call('POST', '/api/account/deactivate', { code: c1 }, t1);
  ok('D4 deactivation with the right code (200, DEACTIVATED, 30-day window)', d.status === 200 && d.data.account_status === 'DEACTIVATED' && d.data.window_days === 30 && (await status(p1)) === 'DEACTIVATED', `status ${d.status}`);
  const s1 = await call('GET', '/api/onboarding/state', null, t1); const s2 = await call('GET', '/api/onboarding/state', null, t1b);
  ok('D5 every session is revoked (401 on both devices)', s1.status === 401 && s2.status === 401, `${s1.status}/${s2.status}`);
  const pwLogin = await call('POST', '/api/auth/login', { phone: p1, password: PW });
  ok('D6 normal password login refuses a deactivated account', pwLogin.status >= 400 && !pwLogin.data.token, `status ${pwLogin.status}`);
  const bL = logRows(p1).length; await call('POST', '/api/auth/otp/request', { phone: p1 }); const lc = await newCode(p1, bL, 8000);
  const otpLogin = lc ? await call('POST', '/api/auth/otp/verify', { phone: p1, code: lc }) : { status: 0, data: {} };
  ok('D7 normal code login refuses a deactivated account', !otpLogin.data.token && otpLogin.status >= 400, `status ${otpLogin.status}`);
  // generic reply for active, unknown and deactivated numbers
  const pActive = rnd('82'); await signup(pActive, 'Still Active');
  const rq1 = await call('POST', '/api/account/reactivate/request', { phone: p1 });
  const rq2 = await call('POST', '/api/account/reactivate/request', { phone: pActive });
  const rq3 = await call('POST', '/api/account/reactivate/request', { phone: rnd('83') });
  ok('D8 the same reactivation reply for deactivated, active and unknown numbers', rq1.raw === rq2.raw && rq2.raw === rq3.raw && rq1.status === 200, `${rq1.status}/${rq2.status}/${rq3.status}`);
  ok('D8 a reactivation code is issued only for the deactivated account', (await codesFor(p1, 'account_reactivate')) === 1 && (await codesFor(pActive, 'account_reactivate')) === 0);
  const reCode = logRows(p1).slice(-1)[0].code;
  if (lc) { const viaLogin = await call('POST', '/api/account/reactivate', { phone: p1, code: lc }); ok('D9 a login code cannot reactivate (401)', viaLogin.status === 401 && (await status(p1)) === 'DEACTIVATED', `status ${viaLogin.status}`); }
  const re = await call('POST', '/api/account/reactivate', { phone: p1, code: reCode });
  ok('D10 the reactivation code restores the account and signs in', re.status === 200 && re.data.action === 'reactivated' && !!re.data.token && (await status(p1)) === 'ACTIVE', `status ${re.status}`);
  ok('D10 the new session works', (await call('GET', '/api/onboarding/state', null, re.data.token)).status === 200);
  const ev = (await pool.query(`SELECT action FROM account_lifecycle_events WHERE user_id = $1 ORDER BY id`, [await uid(p1)])).rows.map((r) => r.action);
  ok('D11 audit events recorded in order', JSON.stringify(ev) === '["DEACTIVATED","REACTIVATED"]', JSON.stringify(ev));

  // ---------- window expiry ----------
  const p2 = rnd('84'); const b2 = await signup(p2, 'Lifecycle Two');
  const c2 = await closeCode(p2, b2.data.token); await call('POST', '/api/account/deactivate', { code: c2 }, b2.data.token);
  await pool.query(`UPDATE account_lifecycle_events SET window_ends_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1`, [await uid(p2)]);
  await call('POST', '/api/account/reactivate/request', { phone: p2 });
  ok('E1 after 30 days no reactivation code is issued', (await codesFor(p2, 'account_reactivate')) === 0 && (await status(p2)) === 'DEACTIVATED');

  // ---------- suspended accounts are never reactivated here ----------
  const p3 = rnd('85'); await signup(p3, 'Lifecycle Three');
  await pool.query(`UPDATE users SET account_status = 'SUSPENDED' WHERE phone = $1`, [p3]);
  await pool.query(`INSERT INTO account_lifecycle_events (user_id, action, from_status, to_status, window_ends_at) VALUES ($1, 'DEACTIVATED', 'ACTIVE', 'DEACTIVATED', NOW() + INTERVAL '10 days')`, [await uid(p3)]);
  await call('POST', '/api/account/reactivate/request', { phone: p3 });
  const s3 = await call('POST', '/api/account/reactivate', { phone: p3, code: '1234' });
  ok('S1 a suspended account gets no reactivation code and stays suspended', (await codesFor(p3, 'account_reactivate')) === 0 && s3.status === 401 && (await status(p3)) === 'SUSPENDED', `status ${s3.status}`);

  // ---------- deletion ----------
  const p4 = rnd('86'); const b4 = await signup(p4, 'Lifecycle Four'); const t4 = b4.data.token;
  const lif = await call('GET', '/api/account/lifecycle', null, t4);
  ok('X1 the account sees what would block a final deletion before deleting', lif.status === 200 && lif.data.deletion && Array.isArray(lif.data.deletion.items), JSON.stringify(lif.data.deletion || {}).slice(0, 120));
  ok('X1b final deletion stays blocked while retention classes are unapproved (no periods invented)', lif.data.deletion.final_deletion_blocked === true && lif.data.deletion.retention && lif.data.deletion.retention.unapproved.length === lif.data.deletion.retention.classes && lif.data.deletion.retention.classes >= 10, JSON.stringify(lif.data.deletion.retention || {}));
  const c4 = await closeCode(p4, t4);
  ok('X2 deletion needs an explicit confirmation (400)', (await call('POST', '/api/account/delete', { code: c4 }, t4)).status === 400 && (await status(p4)) === 'ACTIVE');
  const del = await call('POST', '/api/account/delete', { code: c4, confirm: 'DELETE' }, t4);
  ok('X3 deletion requested: DELETION_PENDING, 30-day cancellation window, obligations recorded', del.status === 200 && del.data.account_status === 'DELETION_PENDING' && del.data.window_days === 30 && !!del.data.deletion, `status ${del.status}`);
  ok('X4 sessions revoked after a deletion request', (await call('GET', '/api/onboarding/state', null, t4)).status === 401);
  ok('X5 no account data is erased by the request (user row and profile stay)', !!(await pool.query(`SELECT id FROM users WHERE phone = $1`, [p4])).rows[0]);
  const bR = logRows(p4).length; await call('POST', '/api/account/reactivate/request', { phone: p4 }); const rc4 = await newCode(p4, bR);
  const cancel = await call('POST', '/api/account/reactivate', { phone: p4, code: rc4 });
  ok('X6 verified cancellation during the window restores the account', cancel.status === 200 && cancel.data.action === 'deletion_cancelled' && (await status(p4)) === 'ACTIVE', `status ${cancel.status}`);

  // ---------- an HPay balance blocks final deletion ----------
  const p5 = rnd('87'); const b5 = await signup(p5, 'Lifecycle Five');
  const idu = (await pool.query(`SELECT identity_uuid FROM users WHERE phone = $1`, [p5])).rows[0].identity_uuid;
  if (idu) {
    await pool.query(`INSERT INTO howdi_hpay_wallets_v164a (user_id, currency, available_balance, held_balance, status) VALUES ($1, 'INR', 150, 0, 'ACTIVE')`, [idu]);
    const lf = await call('GET', '/api/account/lifecycle', null, b5.data.token);
    ok('H1 an HPay balance is reported and blocks final deletion (never forfeited)', lf.data.deletion.final_deletion_blocked === true && lf.data.deletion.items.some((i) => i.kind === 'hpay_balance'), JSON.stringify(lf.data.deletion));
    await pool.query(`DELETE FROM howdi_hpay_wallets_v164a WHERE user_id = $1`, [idu]); // remove the synthetic test row
  } else ok('H1 HPay balance check (SKIPPED: this test account has no identity id to own a wallet)', true, 'skipped');
  await pool.end();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
