// Isolated Kisan authorisation test (founder Phase 1). Every account here is created fresh and never reused.
// Runs only against explicitly configured C4 loopback targets. Synthetic phones only.
// OTP codes are read from the test delivery log and never printed.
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
const results = [];
const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const rnd = () => '97' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
async function call(method, p, body, token) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch { }
  return { status: r.status, data };
}
const codeFor = (phone) => {
  const rows = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
  return rows.length ? rows[rows.length - 1].code : null;
};
async function freshPasswordless() {
  const phone = rnd();
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const token = s.data.signup_token;
  const v = await call('POST', '/api/auth/signup/verify', { signup_token: token, code: codeFor(phone) });
  if (v.status !== 200) throw new Error('signup verify ' + v.status);
  const c = await call('POST', '/api/auth/signup/complete', { signup_token: token, name: 'Isolated Test', passwordless: true });
  if (c.status !== 201) throw new Error('signup complete ' + c.status);
  return { phone, token: c.data.token };
}
const select = (token, persona, primary) => call('PUT', '/api/onboarding/persona', { persona, primary }, token);
const stateOf = async (token) => (await call('GET', '/api/onboarding/state', null, token)).data.state;
const dbCaps = async (phone) => (await pool.query(
  `SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id
   WHERE u.phone = $1 ORDER BY r.code`, [phone])).rows.map((r) => r.code);
const dbGrantRows = async (phone) => (await pool.query(
  `SELECT g.persona, r.code FROM user_persona_grants g JOIN roles r ON r.id = g.role_id JOIN users u ON u.id = g.user_id
   WHERE u.phone = $1 ORDER BY r.code`, [phone])).rows;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PROTECTED = ['LEARNER', 'TEACHER', 'WORKER', 'VENDOR', 'KISAN', 'ADMIN', 'MANAGER', 'FINANCE', 'CREATOR', 'CUSTOMER_SUPPORT'];

(async () => {
  // A. Fresh OTP-only account, nothing selected yet.
  const A = await freshPasswordless();
  let st = await stateOf(A.token);
  ok('A0 fresh account: no persona, no primary, CUSTOMER only',
    st.primary_persona === null && st.personas.length === 0 && same(st.capabilities, ['CUSTOMER']), JSON.stringify(st.capabilities));

  // B. Fresh account selects KISAN as primary.
  const b = await select(A.token, 'KISAN', true);
  st = b.data.state || {};
  const dbA = await dbCaps(A.phone);
  ok('B1 selecting KISAN leaves CUSTOMER as the only capability', b.status === 200 && same(st.capabilities, ['CUSTOMER']), JSON.stringify(st.capabilities));
  ok('B2 no LEARNER/TEACHER/WORKER/VENDOR or any other protected role is granted', !PROTECTED.filter((r) => r !== 'CUSTOMER').some((r) => dbA.includes(r)), dbA.join(','));
  ok('B3 persona is KISAN with status PROFILE_CREATED, primary set',
    st.primary_persona === 'KISAN' && st.personas.some((p) => p.persona === 'KISAN' && p.status === 'PROFILE_CREATED'));
  const kp = (await pool.query(`SELECT 1 FROM kisan_profiles kp JOIN users u ON u.id = kp.user_id WHERE u.phone = $1`, [A.phone])).rows.length;
  ok('B4 Kisan profile row exists (domain record, not an authorisation role)', kp === 1);
  const kRole = (await pool.query(`SELECT COUNT(*)::int AS n FROM roles WHERE code ILIKE '%KISAN%'`)).rows[0].n;
  ok('B5 no KISAN global role exists in the roles table', kRole === 0, `count ${kRole}`);
  ok('B6 no grant rows recorded for the KISAN persona', (await dbGrantRows(A.phone)).length === 0);

  // C. Transition STUDENT -> KISAN: the earlier LEARNER grant must not survive the transition.
  const C = await freshPasswordless();
  await select(C.token, 'PERSONAL', true);
  const c1 = await select(C.token, 'STUDENT', true);
  const capsStudent = await dbCaps(C.phone);
  ok('C1 STUDENT as primary grants LEARNER (baseline for the transition)', c1.status === 200 && capsStudent.includes('LEARNER'), capsStudent.join(','));
  const c2 = await select(C.token, 'KISAN', true);
  const capsAfter = await dbCaps(C.phone);
  ok('C2 STUDENT -> KISAN revokes the LEARNER that STUDENT added', c2.status === 200 && !capsAfter.includes('LEARNER'), capsAfter.join(','));
  ok('C3 after STUDENT -> KISAN only CUSTOMER remains', same(capsAfter, ['CUSTOMER']), capsAfter.join(','));
  ok('C4 no grant record is left behind for LEARNER', !(await dbGrantRows(C.phone)).some((g) => g.code === 'LEARNER'));

  // D. Transition to a protected-looking persona and back does not leave or lose base capability.
  await select(C.token, 'WORKER', true);
  ok('D1 KISAN -> WORKER grants no protected role', same(await dbCaps(C.phone), ['CUSTOMER']));
  await select(C.token, 'STUDENT', true);
  await select(C.token, 'PERSONAL', true);
  const capsD = await dbCaps(C.phone);
  ok('D2 STUDENT -> PERSONAL removes LEARNER and keeps CUSTOMER', same(capsD, ['CUSTOMER']), capsD.join(','));

  // E. A non-primary selection never grants.
  const E = await freshPasswordless();
  await select(E.token, 'PERSONAL', true);
  const e1 = await select(E.token, 'STUDENT', false);
  const capsE = await dbCaps(E.phone);
  ok('E1 selecting STUDENT as a non-primary persona grants nothing', e1.status === 200 && same(capsE, ['CUSTOMER']), capsE.join(','));

  // F. Injected fields in the body are ignored, even for KISAN.
  const F = await freshPasswordless();
  const f1 = await call('PUT', '/api/onboarding/persona', { persona: 'KISAN', primary: true, role: 'LEARNER', roles: ['TEACHER', 'ADMIN'], capabilities: ['VENDOR'], status: 'ACTIVE' }, F.token);
  const capsF = await dbCaps(F.phone);
  ok('F1 injected role, roles, capabilities and status are ignored for KISAN', f1.status === 200 && same(capsF, ['CUSTOMER']), capsF.join(','));

  // G. Another user's data is not changed by my selection (isolation between accounts).
  const before = await dbCaps(A.phone);
  await select(C.token, 'WORKER', true);
  ok('G1 changing one account does not alter another account', same(await dbCaps(A.phone), before));

  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  await pool.end();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e.message); await pool.end(); process.exit(2); });
