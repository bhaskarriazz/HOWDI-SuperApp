// Onboarding persona + passwordless account tests. Requires explicit C4 local HTTP and PostgreSQL targets;
// Synthetic phone numbers only. OTP codes are read from the isolated test delivery log and never printed.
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
const rnd = () => '98' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
async function call(method, p, body, token) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch { }
  return { status: r.status, data };
}
const codeFor = (phone) => {
  const rows = fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
  return rows.length ? rows[rows.length - 1].code : null;
};
async function passwordlessSignup(phone, name) {
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const token = s.data.signup_token;
  const v = await call('POST', '/api/auth/signup/verify', { signup_token: token, code: codeFor(phone) });
  if (v.status !== 200) return { error: 'verify ' + v.status };
  return call('POST', '/api/auth/signup/complete', { signup_token: token, name, passwordless: true });
}
const countCodes = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.phone === phone).length;
async function otpLogin(phone, maxWaitMs = 200000) {
  // The server issues a new code only after the resend window closes (silent during the window). Poll, never reuse a code.
  const before = countCodes(phone);
  const until = Date.now() + maxWaitMs;
  while (Date.now() < until) {
    await call('POST', '/api/auth/otp/request', { phone });
    await new Promise((r) => setTimeout(r, 4000));
    if (countCodes(phone) > before) return call('POST', '/api/auth/otp/verify', { phone, code: codeFor(phone) });
  }
  return { status: 429, data: {} };
}
const capsOf = async (token) => (await call('GET', '/api/onboarding/state', null, token)).data.state?.capabilities || [];

(async () => {
  // ---- Passwordless (Kisan OTP-only) account ----
  const phone = rnd();
  const made = await passwordlessSignup(phone, 'Kisan Test One');
  ok('T1 passwordless signup creates an account (201) with a session', made.status === 201 && !!made.data.token, `status ${made.status}`);
  const token1 = made.data.token;
  const row = (await pool.query(`SELECT password_hash, password_enabled FROM users WHERE phone = $1`, [phone])).rows[0];
  ok('T2 no hidden password credential: password_hash IS NULL and password_enabled = false', row && row.password_hash === null && row.password_enabled === false);
  const pwLogin = await call('POST', '/api/auth/login', { phone, password: 'Anything-1!Aa' });
  ok('T3 password login is rejected for a passwordless account', pwLogin.status !== 200, `status ${pwLogin.status}`);
  const otp = await otpLogin(phone);
  ok('T4 phone OTP login still works for the passwordless account', otp.status === 200 && !!otp.data.token, `status ${otp.status}`);
  const token2 = otp.data.token;

  // ---- Persona selection vs authorisation ----
  const base = await capsOf(token2);
  ok('T5 signup grants only CUSTOMER (no WORKER/VENDOR/TEACHER/KISAN/ADMIN)', base.length === 1 && base[0] === 'CUSTOMER', JSON.stringify(base));
  const unauth = await call('PUT', '/api/onboarding/persona', { persona: 'WORKER' });
  ok('T6 persona write without a session is refused (401)', unauth.status === 401, `status ${unauth.status}`);
  for (const persona of ['WORKER', 'SELLER', 'TEACHER']) {
    const r = await call('PUT', '/api/onboarding/persona', { persona }, token2);
    const caps = await capsOf(token2);
    const app = r.data.state?.personas?.find((p) => p.persona === persona);
    ok(`T7 ${persona} selection saves persona as pending and grants NO protected capability`,
      r.status === 200 && app?.status === 'PENDING_VERIFICATION' && caps.length === 1 && caps[0] === 'CUSTOMER', `status ${r.status}, caps ${caps.join(',')}`);
  }
  const esc = await call('PUT', '/api/onboarding/persona', { persona: 'PERSONAL', role: 'ADMIN', capabilities: ['ADMIN', 'VENDOR'], status: 'ACTIVE', user_id: 1 }, token2);
  const capsAfterInjection = await capsOf(token2);
  ok('T8 injected role/capability/status fields in the body are ignored', esc.status === 200 && !capsAfterInjection.includes('ADMIN') && !capsAfterInjection.includes('VENDOR'), capsAfterInjection.join(','));
  const bad = await call('PUT', '/api/onboarding/persona', { persona: 'ADMIN' }, token2);
  ok('T9 unknown or privileged persona name is rejected (400)', bad.status === 400, `status ${bad.status}`);
  const st = await call('PUT', '/api/onboarding/persona', { persona: 'STUDENT', primary: true }, token2);
  const capsStudent = await capsOf(token2);
  ok('T10 Student (verification-free) as primary grants LEARNER only', st.status === 200 && capsStudent.includes('LEARNER') && !capsStudent.includes('TEACHER'), capsStudent.join(','));
  const kis = await call('PUT', '/api/onboarding/persona', { persona: 'KISAN', primary: true }, token2);
  const capsKisan = await capsOf(token2);
  const kp = (await pool.query(`SELECT 1 FROM kisan_profiles kp JOIN users u ON u.id = kp.user_id WHERE u.phone = $1`, [phone])).rows.length;
  ok('T11 Kisan as primary: profile created, transition revokes the Student LEARNER, only CUSTOMER remains',
    kis.status === 200 && kp === 1 && capsKisan.length === 1 && capsKisan[0] === 'CUSTOMER', `caps ${capsKisan.join(',')}`);
  const org = await call('PUT', '/api/onboarding/persona', { persona: 'ORGANISATION' }, token2);
  ok('T12 Organisation persona is a draft only (no membership, no role)', org.status === 200 && org.data.state.personas.find((p) => p.persona === 'ORGANISATION')?.status === 'DRAFT');

  const phoneB = rnd();
  const accountB = await passwordlessSignup(phoneB, 'Isolation Test B');
  const tokenB = accountB.data?.token;
  const userB = (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phoneB])).rows[0];
  const bBefore = await call('GET', '/api/onboarding/state', null, tokenB);
  const forgedAdd = await call('POST', '/api/me/identity/personas', { persona: 'TEACHER', userId: userB.id }, token2);
  const forgedPrimary = await call('PUT', '/api/onboarding/persona', { persona: 'STUDENT', primary: true, userId: userB.id, role: 'ADMIN', capabilities: ['ADMIN'] }, token2);
  const aAfter = await call('GET', '/api/onboarding/state', null, token2);
  const bAfter = await call('GET', '/api/onboarding/state', null, tokenB);
  ok('T12e forged account selectors cannot write identity/personas to account B', forgedAdd.status === 200 && forgedPrimary.status === 200 &&
    aAfter.data.state.personas.some((p) => p.persona === 'TEACHER') && aAfter.data.state.primary_persona === 'STUDENT' &&
    !bAfter.data.state.personas.some((p) => p.persona === 'TEACHER' || p.persona === 'STUDENT') && bAfter.data.state.primary_persona === bBefore.data.state.primary_persona);
  ok('T12f account A persona selection cannot grant privileged capabilities to either account',
    aAfter.data.state.capabilities.includes('LEARNER') && !aAfter.data.state.capabilities.some((c) => ['ADMIN', 'TEACHER', 'VENDOR'].includes(c)) &&
    JSON.stringify(bAfter.data.state.capabilities) === JSON.stringify(bBefore.data.state.capabilities));

  // Competing first-persona changes must serialize on the account row. The final
  // primary persona and persona-managed capability must describe the same winner.
  let raceViolations = 0;
  for (let round = 0; round < 25; round += 1) {
    const raceResponses = await Promise.all([
      call('PUT', '/api/onboarding/persona', { persona: 'STUDENT', primary: true }, token2),
      call('PUT', '/api/onboarding/persona', { persona: 'KISAN', primary: true }, token2),
    ]);
    if (raceResponses.some((r) => r.status !== 200)) raceViolations += 1;
    const finalState = (await call('GET', '/api/onboarding/state', null, token2)).data.state;
    const learner = finalState.capabilities.includes('LEARNER');
    if (!['STUDENT', 'KISAN'].includes(finalState.primary_persona) || ((finalState.primary_persona === 'STUDENT') !== learner)) raceViolations += 1;
  }
  ok('T12d concurrent primary-persona changes preserve capability consistency (25 rounds)', raceViolations === 0, `violations ${raceViolations}`);

  // ---- Persona changes require an audit record in the same transaction ----
  const identityUser = (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0];
  const beforeAuditFailure = await pool.query(`SELECT primary_persona FROM user_onboarding WHERE user_id = $1`, [identityUser.id]);
  await pool.query(`CREATE FUNCTION onboarding_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.action IN ('PRIMARY_PERSONA_SET','PERSONA_SELECTED','PERSONA_ADDED') THEN RAISE EXCEPTION 'synthetic mandatory onboarding audit failure'; END IF;
    RETURN NEW; END $$;
    CREATE TRIGGER onboarding_audit_fail_trg BEFORE INSERT ON identity_audit FOR EACH ROW EXECUTE FUNCTION onboarding_audit_fail();`);
  const failedPrimary = await call('PUT', '/api/onboarding/persona', { persona: 'CREATOR', primary: true }, token2);
  const failedAdditional = await call('POST', '/api/me/identity/personas', { persona: 'GUARDIAN' }, token2);
  await pool.query(`DROP TRIGGER onboarding_audit_fail_trg ON identity_audit; DROP FUNCTION onboarding_audit_fail();`);
  const afterAuditFailure = await pool.query(`SELECT primary_persona FROM user_onboarding WHERE user_id = $1`, [identityUser.id]);
  const rolledBackPersonas = (await pool.query(`SELECT persona FROM user_personas WHERE user_id = $1 AND persona IN ('CREATOR','GUARDIAN')`, [identityUser.id])).rows;
  ok('T12a mandatory audit failure refuses both primary and additional persona changes', failedPrimary.status >= 500 && failedAdditional.status >= 500, `statuses ${failedPrimary.status}/${failedAdditional.status}`);
  ok('T12b mandatory audit failure rolls back persona, primary context and capability changes', rolledBackPersonas.length === 0 && afterAuditFailure.rows[0].primary_persona === beforeAuditFailure.rows[0].primary_persona);
  const creatorAfterAuditRestored = await call('PUT', '/api/onboarding/persona', { persona: 'CREATOR' }, token2);
  ok('T12c persona selection succeeds after mandatory audit persistence is restored', creatorAfterAuditRestored.status === 200 && creatorAfterAuditRestored.data.state.personas.some((p) => p.persona === 'CREATOR'));

  // ---- Cross-device and logout/login restoration ----
  const s1 = (await call('GET', '/api/onboarding/state', null, token2)).data.state;
  const s2 = (await call('GET', '/api/onboarding/state', null, token1)).data.state;
  ok('T13 cross-device: the signup device session sees the same persona state as the OTP-login session', JSON.stringify(s1) === JSON.stringify(s2));
  await call('POST', '/api/auth/logout-all-devices', null, token2);
  const gone = await call('GET', '/api/onboarding/state', null, token2);
  ok('T14 logout-all-devices revokes the old session (401)', gone.status === 401, `status ${gone.status}`);
  const back = await otpLogin(phone);
  const s3 = (await call('GET', '/api/onboarding/state', null, back.data.token)).data.state;
  ok('T15 logout/login restores the persona state', JSON.stringify(s3) === JSON.stringify(s1));

  // ---- Password accounts are unchanged (regression) ----
  const pphone = rnd();
  const s = await call('POST', '/api/auth/signup/start', { phone: pphone });
  await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code: codeFor(pphone) });
  const pc = await call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name: 'Password User', password: PW });
  ok('T16 password signup still requires and stores a password', pc.status === 201);
  const pl = await call('POST', '/api/auth/login', { phone: pphone, password: PW });
  ok('T17 password login still works for password accounts', pl.status === 200 && !!pl.data.token, `status ${pl.status}`);
  const prow = (await pool.query(`SELECT password_hash IS NOT NULL AS has, password_enabled FROM users WHERE phone = $1`, [pphone])).rows[0];
  ok('T18 password accounts keep password_enabled = true', prow?.has === true && prow.password_enabled === true);

  // ---- Passwordless account cannot silently acquire a password ----
  const cp = await call('POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'Another-2#Bb8Qq' }, back.data.token);
  ok('T19 change-password on a passwordless account is refused (no hidden credential)', cp.status !== 200, `status ${cp.status}`);

  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  await pool.end();
  process.exit(fails ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e.message); await pool.end(); process.exit(2); });
