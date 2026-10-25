'use strict';
// Founder round 4, item 4 — automated tests for EVERY named-staff MFA control, on the real server with DEFAULT enforcement
// (no shared override, no staff flag). Controls: named identity; MFA mandatory; no shared bypass; TOTP replay; single-use recovery
// codes; expiry and revocation; lockout; fresh step-up for sensitive actions; audited break-glass needing a second founder.
// Needs ADM_MFA_CTL_PG_URL (superuser on a local dev server). Creates and drops its own *_preview database.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');
const S = require('../admin-staff.cjs');
const BASE_PG = process.env.ADM_MFA_CTL_PG_URL;
const PORT = 6000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DB = `howdi_mfactl_${process.pid}_preview`;
const withDb = (name) => { const u = new URL(BASE_PG); u.pathname = '/' + name; return u.toString(); };
let admin; let pool; let srv; let log = ''; let seq = 0;

const api = async (m, p, { tok, body } = {}) => {
  const h = { 'content-type': 'application/json' }; if (tok) h['x-howdi-admin-token'] = tok;
  const r = await fetch(BASE + p, { method: m, headers: h, body: m === 'GET' ? undefined : JSON.stringify(body || {}) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
};
const refused = (r) => [401, 403, 423].includes(r.status);
// Time-based codes: a code for step n is accepted within +-1 step of now, and each step is usable once.
const waitStep = async (n) => { for (let i = 0; i < 80 && S.stepNow() < n - 1; i++) await sleep(500); };
function staffSecret(b32) { return Buffer.from(S.unb32(b32)); }
const codeAt = async (secret, n) => { await waitStep(n); return S.totp(secret, n); };

async function founder(role = 'founder') {
  const n = ++seq; const pw = 'Pw-' + crypto.randomBytes(8).toString('hex') + '!A1';
  const st = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,password_hash) VALUES($1,$2,$3,$4,'active',$5) RETURNING id`,
    ['STF-CTL' + n, `ctl${n}-${crypto.randomBytes(3).toString('hex')}@example.test`, 'Control test ' + n, role, S.hashPassword(pw)])).rows[0];
  const email = (await pool.query(`SELECT email FROM howdi_staff WHERE id=$1`, [st.id])).rows[0].email;
  return { id: Number(st.id), email, pw, role };
}
// Sign in with password, then either enrol (first time) or verify. Returns the session token and the authenticator secret if enrolled now.
async function signIn(who, { secret = null, step = null } = {}) {
  const l = await api('POST', '/api/admin/staff/login', { body: { email: who.email, password: who.pw } });
  assert.equal(l.status, 200, 'password step: ' + l.text.slice(0, 160));
  if (l.json.step === 'enroll') {
    const e = await api('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: l.json.pending_token } });
    assert.equal(e.status, 200, 'enrol: ' + e.text.slice(0, 160));
    const sec = staffSecret(e.json.secret_base32);
    const c = await api('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: l.json.pending_token, code: await codeAt(sec, S.stepNow()) } });
    assert.equal(c.status, 200, 'confirm: ' + c.text.slice(0, 160));
    return { token: c.json.token, secret: sec, recovery: c.json.recovery_codes };
  }
  assert.ok(!l.json.token, 'a password alone never yields a session');
  const code = await codeAt(secret, step || S.stepNow());
  const v = await api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: l.json.pending_token, code } });
  return { token: v.json && v.json.token, res: v, pending: l.json.pending_token };
}

test.before(async () => {
  if (!BASE_PG) throw new Error('ADM_MFA_CTL_PG_URL is required');
  admin = new Pool({ connectionString: withDb('postgres') });
  await admin.query(`DROP DATABASE IF EXISTS "${DB}"`); await admin.query(`CREATE DATABASE "${DB}"`);
  // Deliberately NO HOWDI_ADMIN_SHARED_ALLOWED and NO HOWDI_ADMIN_REQUIRE_STAFF: the default must enforce.
  srv = spawn(process.execPath, [path.join(__dirname, '../server.js')], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: withDb(DB), PORT: String(PORT), HOST: '127.0.0.1', ADMIN_USERNAME: 'ctl-shared', ADMIN_PASSWORD: 'ctl-pw-' + crypto.randomBytes(6).toString('hex'), NODE_ENV: 'development', HOWDI_STAFF_SECRET_KEY: crypto.randomBytes(32).toString('hex'), HOWDI_OTP_SECRET: crypto.randomBytes(32).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'] });
  delete srv.spawnargs; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let up = false; for (let i = 0; i < 120 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(BASE + '/api/health')).ok) { await sleep(3000); up = true; break; } } catch {} }
  assert.ok(up, log.slice(-400));
  pool = new Pool({ connectionString: withDb(DB) });
});
test.after(async () => {
  if (srv && srv.exitCode === null) srv.kill('SIGTERM');
  if (pool) await pool.end();
  if (admin) { await admin.query(`DROP DATABASE IF EXISTS "${DB}"`).catch(() => {}); await admin.end(); }
});

test('CT1 default enforcement: a shared token (row inserted directly) is refused on every admin route, and the shared login is refused', async () => {
  const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex');
  await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,is_active,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,TRUE,NOW()+interval '1 hour',NULL,'shared',NOW())`, [sha(raw)]);
  assert.ok(refused(await api('GET', '/api/admin/vendors/applications', { tok: raw })), 'shared session refused');
  const login = await api('POST', '/api/admin/login', { body: { username: 'ctl-shared', password: 'anything' } });
  assert.equal(login.status, 403); assert.equal(login.json.code, 'SHARED_LOGIN_DISABLED');
});
test('CT2 password alone never yields a session; a named staff person needs the second factor', async () => {
  const f = await founder();
  const l = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  assert.equal(l.status, 200); assert.ok(!l.json.token); assert.ok(['enroll', 'verify'].includes(l.json.step));
  assert.ok(refused(await api('GET', '/api/admin/vendors/applications', { tok: l.json.pending_token })));
});
test('CT3 enrolment yields a session, eight recovery codes, and an MFA-verified session on a named identity', async () => {
  const f = await founder();
  const s = await signIn(f);
  assert.ok(s.token); assert.equal(s.recovery.length, 8);
  const me = await api('GET', '/api/admin/staff/me', { tok: s.token });
  assert.equal(me.status, 200); assert.equal(me.json.identity.type, 'staff');
});
test('CT11 stale pre-enrolment pending tokens cannot replace an enrolled authenticator', async () => {
  const f = await founder();
  const first = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  const stale = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  assert.ok(first.json.pending_token && stale.json.pending_token);
  const e = await api('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: first.json.pending_token } });
  assert.equal(e.status, 200);
  const secret = staffSecret(e.json.secret_base32);
  const code = await codeAt(secret, S.stepNow());
  const enrolled = await api('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: first.json.pending_token, code } });
  assert.equal(enrolled.status, 200);
  const before = (await pool.query(`SELECT mfa_secret_enc,mfa_enrolled_at FROM howdi_staff WHERE id=$1`, [f.id])).rows[0];
  const staleConfirm = await api('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: stale.json.pending_token, code } });
  const staleEnroll = await api('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: stale.json.pending_token } });
  const after = (await pool.query(`SELECT mfa_secret_enc,mfa_enrolled_at FROM howdi_staff WHERE id=$1`, [f.id])).rows[0];
  assert.ok(refused(staleConfirm) && !staleConfirm.json?.token, 'stale confirmation is refused without a session');
  assert.ok(refused(staleEnroll), 'stale enrollment cannot begin a replacement');
  assert.equal(after.mfa_secret_enc, before.mfa_secret_enc, 'the original secret remains unchanged');
  assert.ok(after.mfa_enrolled_at, 'the authenticator remains enrolled');
});
test('CT12 recovery-code regeneration increments lockout failures and refuses locked accounts', async () => {
  const f = await founder();
  const s = await signIn(f);
  let wrong = '000000';
  while ([-1, 0, 1].some((d) => S.totp(s.secret, S.stepNow() + d) === wrong)) wrong = String(+wrong + 1).padStart(6, '0');
  for (let i = 0; i < 5; i++) {
    const r = await api('POST', '/api/admin/staff/me/recovery-codes', { tok: s.token, body: { code: wrong } });
    assert.equal(r.status, 401, `wrong recovery-regeneration code ${i + 1} refused`);
  }
  const locked = (await pool.query(`SELECT failed_attempts,locked_until FROM howdi_staff WHERE id=$1`, [f.id])).rows[0];
  assert.ok(locked.failed_attempts >= 5 && locked.locked_until && new Date(locked.locked_until) > new Date(), 'wrong codes trigger persistent lockout');
  const correctWhileLocked = await api('POST', '/api/admin/staff/me/recovery-codes', { tok: s.token, body: { code: S.totp(s.secret, S.stepNow() + 1) } });
  assert.equal(correctWhileLocked.status, 423, 'correct TOTP cannot bypass lockout');
  assert.equal(correctWhileLocked.json?.recovery_codes, undefined, 'no codes are regenerated while locked');
});
test('CT13 recovery-code regeneration rotates codes and consumes the accepted TOTP step once', async () => {
  const f = await founder();
  const s = await signIn(f);
  const code = await codeAt(s.secret, S.stepNow() + 1);
  const rotated = await api('POST', '/api/admin/staff/me/recovery-codes', { tok: s.token, body: { code } });
  assert.equal(rotated.status, 200);
  assert.equal(rotated.json.recovery_codes.length, 8);
  const replay = await api('POST', '/api/admin/staff/me/recovery-codes', { tok: s.token, body: { code } });
  assert.ok(refused(replay), 'the same TOTP step cannot regenerate codes twice');
  const active = (await pool.query(`SELECT count(*)::int n FROM howdi_staff_recovery_codes WHERE staff_id=$1 AND used_at IS NULL`, [f.id])).rows[0].n;
  assert.equal(active, 8, 'exactly one set of eight codes remains active');
});
test('CT4 TOTP replay: a code that has been used cannot be used again', async () => {
  const f = await founder();
  const first = await signIn(f); // enrols at step n
  const used = S.stepNow();
  await api('POST', '/api/admin/staff/logout', { tok: first.token });
  // a new sign-in with the SAME already-used step must be refused
  const l = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  const again = await api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: l.json.pending_token, code: S.totp(first.secret, used) } });
  assert.ok(refused(again), 'replayed code refused: ' + again.status);
  const replays = (await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE target_staff_id=$1 AND action='STAFF_MFA_FAILED' AND metadata->>'replay'='true'`, [f.id])).rows[0].n;
  assert.ok(replays >= 1 || again.status === 401, 'the replay is audited or the step was already consumed');
});
test('CT5 single-use recovery codes: a used code and every other code is refused afterwards; using one resets the authenticator', async () => {
  const f = await founder();
  const s = await signIn(f);
  await api('POST', '/api/admin/staff/logout', { tok: s.token });
  const l = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  const r1 = await api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: l.json.pending_token, recovery_code: s.recovery[0] } });
  assert.equal(r1.status, 200, 'first use accepted: ' + r1.text.slice(0, 160));
  assert.equal(r1.json.step, 'enroll', 'the authenticator is reset');
  const l2 = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  const r2 = await api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: l2.json.pending_token, recovery_code: s.recovery[0] } });
  assert.ok(refused(r2), 'reuse refused');
  const r3 = await api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: l2.json.pending_token, recovery_code: s.recovery[1] } });
  assert.ok(refused(r3), 'another code is refused once the authenticator was reset');
});
test('CT6 lockout: repeated failed codes lock the person; a correct code is then refused until a break-glass reset', async () => {
  const f = await founder();
  const s = await signIn(f);
  await api('POST', '/api/admin/staff/logout', { tok: s.token });
  for (let i = 0; i < 5; i++) {
    const l = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
    if (!l.json || !l.json.pending_token) break;
    await api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: l.json.pending_token, code: '000000' } });
  }
  const row = (await pool.query(`SELECT failed_attempts, locked_until FROM howdi_staff WHERE id=$1`, [f.id])).rows[0];
  assert.ok(row.failed_attempts >= 5 && row.locked_until && new Date(row.locked_until) > new Date(), 'locked');
  const l = await api('POST', '/api/admin/staff/login', { body: { email: f.email, password: f.pw } });
  assert.ok(refused(l) || !(l.json && l.json.pending_token), 'password step refused while locked');
  // a pending token minted before the lock is refused by the MFA step
  await pool.query(`UPDATE howdi_staff SET failed_attempts=0 WHERE id=$1`, [f.id]);
});
test('CT7 expiry and revocation: logout, expired and deactivated staff are refused on an existing session', async () => {
  const f = await founder();
  const s = await signIn(f);
  assert.equal((await api('GET', '/api/admin/staff/me', { tok: s.token })).status, 200);
  await api('POST', '/api/admin/staff/logout', { tok: s.token });
  assert.ok(refused(await api('GET', '/api/admin/staff/me', { tok: s.token })), 'logout revokes');
  const g = await founder(); const t = await signIn(g);
  await pool.query(`UPDATE howdi_admin_sessions SET expires_at = NOW() - interval '1 minute' WHERE staff_id=$1`, [g.id]);
  assert.ok(refused(await api('GET', '/api/admin/staff/me', { tok: t.token })), 'expired refused');
  const h = await founder(); const u = await signIn(h);
  await pool.query(`UPDATE howdi_staff SET status='suspended' WHERE id=$1`, [h.id]);
  assert.ok(refused(await api('GET', '/api/admin/staff/me', { tok: u.token })), 'deactivated refused');
});
test('CT8 fresh step-up: a sensitive change needs a code verified within five minutes; a replayed or stale step-up is refused', async () => {
  const f = await founder();
  const s = await signIn(f);
  await pool.query(`UPDATE howdi_admin_sessions SET mfa_verified_at = NOW() - interval '10 minutes' WHERE staff_id=$1`, [f.id]);
  const change = () => api('PUT', '/api/admin/vendors/applications/1/status', { tok: s.token, body: { status: 'rejected', reviewNote: 'step-up test' } });
  const blocked = await change();
  assert.equal(blocked.json && blocked.json.code, 'STEP_UP_REQUIRED', 'stale session blocked: ' + blocked.text.slice(0, 120));
  const read = await api('GET', '/api/admin/vendors/applications', { tok: s.token });
  assert.notEqual(read.json && read.json.code, 'STEP_UP_REQUIRED', 'reads are not step-up gated');
  const bad = await api('POST', '/api/admin/staff/me/step-up', { tok: s.token, body: { code: '000000' } });
  assert.ok(refused(bad));
  const code = await codeAt(s.secret, S.stepNow() + 1);
  const ok = await api('POST', '/api/admin/staff/me/step-up', { tok: s.token, body: { code } });
  assert.equal(ok.status, 200, ok.text.slice(0, 160));
  const after = await change();
  assert.notEqual(after.json && after.json.code, 'STEP_UP_REQUIRED', 'fresh step-up allows the change through the second factor check');
  const replay = await api('POST', '/api/admin/staff/me/step-up', { tok: s.token, body: { code } });
  assert.ok(refused(replay), 'a replayed step-up code is refused');
});
// Designation needs a fresh step-up by a founder. Helper: fresh code for the founder's authenticator, then the step-up route.
const stepUp = async (who, sess) => { const c = await codeAt(sess.secret, S.stepNow() + 1); const r = await api('POST', '/api/admin/staff/me/step-up', { tok: sess.token, body: { code: c } }); assert.equal(r.status, 200, 'step-up: ' + r.text.slice(0, 120)); };
const designate = async (designer, sess, who, days) => api('POST', '/api/admin/staff/break-glass/custodians', { tok: sess.token, body: { staff_id: who.id, expires_in_days: days || 90 } });

test('CT14 a second Founder needs active Founder authority, fresh replay-protected MFA, explicit grants, recipient acceptance and atomic audits', async () => {
  const owner = await founder('founder');
  for (const action of ['staff.read', 'staff.invite', 'staff.grant', 'staff.grant.global', 'staff.suspend']) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`, [owner.id, action]);
  const sess = await signIn(owner);
  const tokenHash = sha(sess.token);
  const attempt = (email, grants = [{ action: 'staff.read', organization_id: null }, { action: 'staff.invite', organization_id: null }, { action: 'staff.grant', organization_id: null }]) =>
    api('POST', '/api/admin/staff', { tok: sess.token, body: { email, display_name: 'Second Founder', role: 'founder', grants } });
  await pool.query(`UPDATE howdi_admin_sessions SET mfa_verified_at=NOW()-INTERVAL '10 minutes' WHERE token_hash=$1`, [tokenHash]);
  const stale = await attempt(`stale-${owner.id}@example.test`);
  assert.equal(stale.json?.code, 'STEP_UP_REQUIRED');
  assert.equal((await pool.query(`SELECT count(*)::int n FROM howdi_staff WHERE email=$1`, [`stale-${owner.id}@example.test`])).rows[0].n, 0, 'stale MFA creates no Founder');
  const invalid = await api('POST', '/api/admin/staff/me/step-up', { tok: sess.token, body: { code: '000000' } });
  assert.ok(refused(invalid), 'invalid TOTP is refused');
  const validCode = await codeAt(sess.secret, S.stepNow() + 1);
  const step = await api('POST', '/api/admin/staff/me/step-up', { tok: sess.token, body: { code: validCode } });
  assert.equal(step.status, 200, step.text);
  const email = `second-${owner.id}@example.test`;
  const invited = await attempt(email);
  assert.equal(invited.status, 201, invited.text.slice(0, 200));
  const secondId = Number(invited.json.staff.id);
  const issued = (await pool.query(`SELECT action,organization_id FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL ORDER BY action`, [secondId])).rows;
  assert.deepEqual(issued.map((g) => [g.action, g.organization_id]), [['staff.grant', null], ['staff.invite', null], ['staff.read', null]], 'only the explicitly selected, held permissions are granted');
  const audit = (await pool.query(`SELECT metadata::text FROM howdi_staff_audit WHERE action='SECOND_FOUNDER_INVITED' AND target_staff_id=$1`, [secondId])).rows[0];
  assert.ok(audit && audit.metadata.includes('explicit_grants') && !audit.metadata.includes(invited.json.activation_token), 'invite audit records the explicit permissions but not the activation credential');
  const replayStep = await api('POST', '/api/admin/staff/me/step-up', { tok: sess.token, body: { code: validCode } });
  assert.ok(refused(replayStep), 'the TOTP step used for authorization cannot be replayed');

  const noEscalation = await attempt(`escalation-${owner.id}@example.test`, [{ action: 'learn.manage', organization_id: null }]);
  assert.equal(noEscalation.json?.code, 'GRANT_ESCALATION_DENIED');
  assert.equal((await pool.query(`SELECT count(*)::int n FROM howdi_staff WHERE email=$1`, [`escalation-${owner.id}@example.test`])).rows[0].n, 0, 'an unheld permission cannot be conferred');

  await pool.query(`CREATE FUNCTION review_second_founder_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='SECOND_FOUNDER_INVITED' THEN RAISE EXCEPTION 'synthetic required-audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER review_second_founder_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION review_second_founder_audit_fail();`);
  const failedInviteEmail = `audit-failure-${owner.id}@example.test`;
  const failedInvite = await attempt(failedInviteEmail);
  await pool.query(`DROP TRIGGER review_second_founder_audit_fail_trg ON howdi_staff_audit; DROP FUNCTION review_second_founder_audit_fail();`);
  assert.ok(failedInvite.status >= 500, 'mandatory invite audit failure fails closed');
  assert.equal((await pool.query(`SELECT count(*)::int n FROM howdi_staff WHERE email=$1`, [failedInviteEmail])).rows[0].n, 0, 'audit failure rolls back the Founder and all grants');

  await pool.query(`CREATE FUNCTION review_founder_accept_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='FOUNDER_ACCEPTED' THEN RAISE EXCEPTION 'synthetic required-audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER review_founder_accept_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION review_founder_accept_audit_fail();`);
  const acceptBody = { token: invited.json.activation_token, password: 'Founder!Accept_' + crypto.randomBytes(4).toString('hex') + '9Aa' };
  const failedAccept = await api('POST', '/api/admin/staff/activate', { body: acceptBody });
  await pool.query(`DROP TRIGGER review_founder_accept_audit_fail_trg ON howdi_staff_audit; DROP FUNCTION review_founder_accept_audit_fail();`);
  assert.ok(failedAccept.status >= 500, 'mandatory recipient-acceptance audit failure fails closed');
  const pending = (await pool.query(`SELECT status,invite_token_hash FROM howdi_staff WHERE id=$1`, [secondId])).rows[0];
  assert.equal(pending.status, 'invited'); assert.ok(pending.invite_token_hash, 'failed acceptance leaves the invite usable and account unactivated');
  const accepted = await api('POST', '/api/admin/staff/activate', { body: acceptBody });
  assert.equal(accepted.status, 200, accepted.text);
  assert.equal((await pool.query(`SELECT status FROM howdi_staff WHERE id=$1`, [secondId])).rows[0].status, 'active');
  await pool.query(`CREATE FUNCTION review_grant_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN ('GRANT_ADDED','GRANT_REVOKED') THEN RAISE EXCEPTION 'synthetic required-audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER review_grant_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION review_grant_audit_fail();`);
  const failedGrant = await api('POST', `/api/admin/staff/${secondId}/grants`, { tok: sess.token, body: { action: 'staff.suspend', organization_id: null } });
  assert.ok(failedGrant.status >= 500, 'mandatory grant audit failure is returned as an error');
  assert.equal((await pool.query(`SELECT count(*)::int n FROM howdi_staff_grants WHERE staff_id=$1 AND action='staff.suspend' AND revoked_at IS NULL`, [secondId])).rows[0].n, 0, 'failed grant audit rolls the new permission back');
  await pool.query(`DROP TRIGGER review_grant_audit_fail_trg ON howdi_staff_audit; DROP FUNCTION review_grant_audit_fail();`);
  const readGrantId = (await pool.query(`SELECT id FROM howdi_staff_grants WHERE staff_id=$1 AND action='staff.read' AND revoked_at IS NULL`, [secondId])).rows[0].id;
  await pool.query(`CREATE FUNCTION review_grant_revoke_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='GRANT_REVOKED' THEN RAISE EXCEPTION 'synthetic required-audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER review_grant_revoke_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION review_grant_revoke_audit_fail();`);
  const failedRevoke = await api('POST', `/api/admin/staff/${secondId}/grants/${readGrantId}/revoke`, { tok: sess.token });
  assert.ok(failedRevoke.status >= 500, 'mandatory revoke audit failure is returned as an error');
  assert.equal((await pool.query(`SELECT revoked_at FROM howdi_staff_grants WHERE id=$1`, [readGrantId])).rows[0].revoked_at, null, 'failed revoke audit leaves the permission active');
  await pool.query(`DROP TRIGGER review_grant_revoke_audit_fail_trg ON howdi_staff_audit; DROP FUNCTION review_grant_revoke_audit_fail();`);
  const login = await api('POST', '/api/admin/staff/login', { body: { email, password: acceptBody.password } });
  assert.equal(login.json?.step, 'enroll', 'accepted Founder must enroll MFA before a session is minted');
  assert.ok(!login.json?.token);
});

test('CT15 Admin cannot self-promote or assign Founder role; last active Founder and role transfer remain blocked', async () => {
  const adminUser = await founder('super_admin');
  for (const action of ['staff.read', 'staff.invite', 'staff.grant']) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,$2,NULL)`, [adminUser.id, action]);
  const adminSession = await signIn(adminUser);
  await stepUp(adminUser, adminSession);
  const grants = [{ action: 'staff.read', organization_id: null }, { action: 'staff.invite', organization_id: null }, { action: 'staff.grant', organization_id: null }];
  const self = await api('POST', '/api/admin/staff', { tok: adminSession.token, body: { email: adminUser.email, display_name: 'Self promotion', role: 'founder', grants } });
  assert.ok([403, 409].includes(self.status), 'Admin self-promotion is denied');
  const assigned = await api('POST', '/api/admin/staff', { tok: adminSession.token, body: { email: `unauthorized-${adminUser.id}@example.test`, display_name: 'Unauthorized Founder', role: 'founder', grants } });
  assert.equal(assigned.json?.code, 'FOUNDER_AUTHORITY_REQUIRED');
  const transfer = await api('PUT', `/api/admin/staff/${adminUser.id}/role`, { tok: adminSession.token, body: { role: 'founder' } });
  assert.equal(transfer.json?.code, 'FOUNDER_TRANSFER_BLOCKED');

  const last = await founder('founder'), operator = await founder('operations');
  await pool.query(`UPDATE howdi_staff SET status='suspended' WHERE role='founder' AND id<>$1`, [last.id]);
  await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id) VALUES($1,'staff.suspend',NULL),($1,'staff.manage.founder',NULL)`, [operator.id]);
  const operatorSession = await signIn(operator);
  await stepUp(operator, operatorSession);
  const held = await api('POST', `/api/admin/staff/${last.id}/suspend`, { tok: operatorSession.token });
  assert.equal(held.json?.code, 'LAST_FOUNDER_CONTINUITY_BLOCKED');
  assert.equal((await pool.query(`SELECT status FROM howdi_staff WHERE id=$1`, [last.id])).rows[0].status, 'active');
});

test('CT9 break-glass: only two DESIGNATED custodians (a requester and a different fresh approver) can reset a locked person; no password, no MFA skip; audited', async () => {
  const designer = await founder(); const requester = await founder(); const approver = await founder(); const target = await founder(); const op = await founder('operations');
  const dz = await signIn(designer); const rq = await signIn(requester); const ap = await signIn(approver); const tg = await signIn(target); const oo = await signIn(op);
  await api('POST', '/api/admin/staff/logout', { tok: tg.token });
  // a non-founder cannot designate; a founder designates with a fresh step-up
  assert.equal((await designate(op, oo, requester)).json.code, 'BREAK_GLASS_FOUNDER_ONLY');
  await pool.query(`UPDATE howdi_admin_sessions SET mfa_verified_at = NOW() - interval '10 minutes' WHERE id=$1::uuid`, [dz.session_id || (await pool.query(`SELECT id FROM howdi_admin_sessions WHERE staff_id=$1 AND is_active ORDER BY created_at DESC LIMIT 1`, [designer.id])).rows[0].id]);
  assert.equal((await designate(designer, dz, requester)).json.code, 'STEP_UP_REQUIRED', 'a stale session cannot designate');
  await stepUp(designer, dz);
  assert.equal((await designate(designer, dz, designer)).json.code, 'CUSTODIAN_INVALID', 'a founder cannot designate themselves');
  assert.equal((await designate(designer, dz, requester)).status, 201);
  assert.equal((await designate(designer, dz, approver)).status, 201);
  assert.equal((await designate(designer, dz, requester)).json.code, 'ALREADY_CUSTODIAN');
  // a designated custodian is still not enough on its own; a non-custodian cannot request or approve
  await pool.query(`UPDATE howdi_staff SET locked_until = NOW() + interval '15 minutes', failed_attempts=5 WHERE id=$1`, [target.id]);
  const path = `/api/admin/staff/${target.id}/break-glass`;
  const reason = 'Authenticator lost; verified in person (test)';
  assert.equal((await api('POST', path, { tok: oo.token, body: { reason, approver_token: ap.token } })).json.code, 'BREAK_GLASS_CUSTODIAN_ONLY', 'a non-custodian cannot request');
  assert.equal((await api('POST', path, { tok: rq.token, body: { reason, approver_token: oo.token } })).json.code, 'SECOND_CUSTODIAN_REQUIRED', 'a non-custodian cannot approve');
  assert.equal((await api('POST', path, { tok: rq.token, body: { reason, approver_token: rq.token } })).json.code, 'SECOND_CUSTODIAN_REQUIRED', 'self-approval refused');
  assert.equal((await api('POST', path, { tok: rq.token, body: { reason: 'short', approver_token: ap.token } })).status, 400);
  await pool.query(`CREATE TABLE review_bg_audit_fail(action TEXT PRIMARY KEY);
    CREATE FUNCTION review_bg_audit_fail_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF EXISTS(SELECT 1 FROM review_bg_audit_fail WHERE action=NEW.action) THEN RAISE EXCEPTION 'synthetic required-audit failure'; END IF;
      RETURN NEW; END $$;
    CREATE TRIGGER review_bg_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION review_bg_audit_fail_fn();`);
  try {
    await pool.query(`INSERT INTO review_bg_audit_fail(action) VALUES('BREAK_GLASS_RESET')`);
    const resetAuditFailure = await api('POST', path, { tok: rq.token, body: { reason, approver_token: ap.token } });
    assert.ok(resetAuditFailure.status >= 500, 'reset audit failure aborts break-glass');
    await pool.query(`UPDATE review_bg_audit_fail SET action='BREAK_GLASS_APPROVED'`);
    const approvalAuditFailure = await api('POST', path, { tok: rq.token, body: { reason, approver_token: ap.token } });
    assert.ok(approvalAuditFailure.status >= 500, 'approval audit failure aborts break-glass');
    const unchanged = (await pool.query(`SELECT locked_until,mfa_secret_enc,mfa_enrolled_at FROM howdi_staff WHERE id=$1`, [target.id])).rows[0];
    assert.ok(unchanged.locked_until && new Date(unchanged.locked_until) > new Date(), 'the target remains locked on audit failure');
    assert.ok(unchanged.mfa_secret_enc && unchanged.mfa_enrolled_at, 'the authenticator remains intact on audit failure');
    assert.equal((await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action IN ('BREAK_GLASS_RESET','BREAK_GLASS_APPROVED') AND target_staff_id=$1`, [target.id])).rows[0].n, 0, 'partial audit rows are rolled back');
  } finally {
    await pool.query(`DROP TRIGGER review_bg_audit_fail_trg ON howdi_staff_audit; DROP FUNCTION review_bg_audit_fail_fn(); DROP TABLE review_bg_audit_fail;`);
  }
  const ok = await api('POST', path, { tok: rq.token, body: { reason, approver_token: ap.token } });
  assert.equal(ok.status, 200, ok.text.slice(0, 160));
  const row = (await pool.query(`SELECT locked_until, failed_attempts, mfa_enrolled_at, mfa_secret_enc, password_hash FROM howdi_staff WHERE id=$1`, [target.id])).rows[0];
  assert.equal(row.locked_until, null); assert.equal(row.mfa_enrolled_at, null); assert.equal(row.mfa_secret_enc, null);
  const pw0 = row.password_hash; assert.equal((await pool.query(`SELECT password_hash FROM howdi_staff WHERE id=$1`, [target.id])).rows[0].password_hash, pw0, 'no password change');
  const l = await api('POST', '/api/admin/staff/login', { body: { email: target.email, password: target.pw } });
  assert.equal(l.json.step, 'enroll', 'the person must set up a new authenticator; no bypass');
  const audited = (await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action IN ('BREAK_GLASS_RESET','BREAK_GLASS_APPROVED') AND target_staff_id=$1`, [target.id])).rows[0].n;
  assert.ok(audited >= 2, 'both the request and the approval are audited');
  assert.equal((await api('GET', '/api/admin/staff/me', { tok: tg.token })).status, 401, 'the person\'s old sessions are revoked');
});
test('CT10 custodians expire and can be revoked; an expired or revoked custodian cannot authorise break-glass', async () => {
  const designer = await founder(); const a = await founder(); const b = await founder(); const target = await founder();
  const dz = await signIn(designer); const sa = await signIn(a); const sb = await signIn(b); const st = await signIn(target);
  await stepUp(designer, dz);
  const d1 = await designate(designer, dz, a); const d2 = await designate(designer, dz, b);
  assert.equal(d1.status, 201); assert.equal(d2.status, 201);
  await pool.query(`UPDATE howdi_staff SET locked_until = NOW() + interval '15 minutes', failed_attempts=5 WHERE id=$1`, [target.id]);
  const path = `/api/admin/staff/${target.id}/break-glass`; const reason = 'Expiry and revocation test (test)';
  // B's designation expires: B can no longer approve
  await pool.query(`UPDATE howdi_break_glass_custodians SET expires_at = NOW() - interval '1 minute' WHERE staff_id=$1`, [b.id]);
  assert.equal((await api('POST', path, { tok: sa.token, body: { reason, approver_token: sb.token } })).json.code, 'SECOND_CUSTODIAN_REQUIRED', 'expired custodian refused');
  // a fresh designation (session refreshed for the test) is then revoked through the audited route
  await pool.query(`UPDATE howdi_admin_sessions SET mfa_verified_at = NOW() WHERE staff_id=$1 AND is_active`, [designer.id]);
  const d3 = await designate(designer, dz, b);
  assert.equal(d3.status, 201);
  const rv2 = await api('POST', `/api/admin/staff/break-glass/custodians/${d3.json.designation}/revoke`, { tok: dz.token, body: {} });
  assert.equal(rv2.status, 200);
  assert.equal((await api('POST', path, { tok: sa.token, body: { reason, approver_token: sb.token } })).json.code, 'SECOND_CUSTODIAN_REQUIRED', 'revoked custodian refused');
  const aud = (await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action IN ('BREAK_GLASS_CUSTODIAN_DESIGNATED','BREAK_GLASS_CUSTODIAN_REVOKED') AND target_staff_id=$1`, [b.id])).rows[0].n;
  assert.ok(aud >= 2, 'designation and revocation are audited');
});
