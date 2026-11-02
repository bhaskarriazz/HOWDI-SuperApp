// Reviewer identity binding (staff -> HOWDI customer account). Requires explicit C4 loopback targets.
// Customer accounts are created through the explicitly configured local backend. Synthetic data only; codes never printed.
// Model: manager-verified identity -> code to that phone's account -> pending -> independent approval -> active (7-day cooling on relink).
'use strict';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.HOWDI_OTP_DELIVERY = process.env.HOWDI_OTP_DELIVERY || 'test-file';
const fs = require('fs');
const path = require('path');
const runnerSafety = require('../c4-pg/runner-safety.cjs');
const C4 = runnerSafety.validateIdentityHttpRunner(process.env, path.resolve(__dirname, '..', '..'), { includeOrg: false });
const BASE = process.env.BASE;
const DB = C4.runnerUrl;
const OTP_LOG = process.env.OTP_LOG;
const { Pool } = require('pg');
const sr04 = require('../../security-sr04.cjs');
const otpDelivery = require('../../otp-delivery.cjs');
const { createReviewerLink } = require('../../admin-reviewer-link.cjs');
const pool = new Pool({ connectionString: DB });
const results = [];
const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + note : ''}`); };
const rnd = (p) => p + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logRows = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
async function newCode(phone, before, ms = 20000) { const until = Date.now() + ms; while (Date.now() < until) { const r = logRows(phone); if (r.length > before) return r[r.length - 1].code; await sleep(400); } return null; }
async function call(method, p, body) { const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let data = {}; try { data = await r.json(); } catch { } return { status: r.status, data }; }
async function signup(phone, name, email) {
  const s = await call('POST', '/api/auth/signup/start', { phone });
  const code = await newCode(phone, 0);
  await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code });
  await call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name, password: 'Vx7!qLm2#Tz9Ro' });
  if (email) await pool.query(`UPDATE users SET email = $2 WHERE phone = $1`, [phone, email]);
  return (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0].id;
}
const audits = [];
let body = {};
const granted = new Set(); // staff ids holding staff.grant in this test
const approvers = new Set(); // staff ids holding org.reviewer_identity.approve
const authz = { can: async (s, a) => ({ allowed: (a === 'staff.grant' && granted.has(Number(s.staff_id))) || (a === 'org.reviewer_identity.approve' && approvers.has(Number(s.staff_id))) }) };
const mod = createReviewerLink({ pool, sendJSON: (res, code, b) => { res.code = code; res.body = b; }, getBody: async () => body, sr04, otpDelivery, authz, audit: async (_req, _s, action) => { audits.push(action); } });
const hit = async (session, method, p, b = {}) => { body = b; const res = {}; await mod.handle({ method, headers: {} }, res, p, session); return res; };
async function staff(email) {
  const code = 'HS-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  const r = await pool.query(`INSERT INTO howdi_staff (staff_code, email, display_name, role, status) VALUES ($1, $2, 'Test Staff', 'reviewer', 'active') RETURNING id`, [code, email]);
  return { auth_method: 'staff', staff_id: Number(r.rows[0].id), staff_code: code };
}
const verifyId = (by, who, phone, method = 'document_check') => hit(by, 'POST', `/api/admin/reviewer/identities/${who.staff_code}`, { phone, legal_name: 'Asha Reviewer', method });
const state = async (s) => (await mod.reviewerIdentity(s)).status;

(async () => {
  await mod.ensureSchema();
  const tag = Math.random().toString(36).slice(2, 8);
  const emailA = `reviewer.${tag}@example.test`;
  const A = await staff(emailA); const B = await staff(`b.${tag}@example.test`); const N = await staff(`n.${tag}@example.test`);
  const C = await staff(`mgr.c.${tag}@example.test`); const D = await staff(`mgr.d.${tag}@example.test`);
  const E = await staff(`mgr.e.${tag}@example.test`); // staff.grant only, no approval permission
  granted.add(C.staff_id); granted.add(D.staff_id); granted.add(A.staff_id); granted.add(E.staff_id);
  approvers.add(C.staff_id); approvers.add(D.staff_id); approvers.add(A.staff_id); // C and A also hold approval: proves the verifier and self rules, not the permission
  const pA = rnd('61'); const custA = await signup(pA, 'Reviewer Own Account', null);
  const mailId = await signup(rnd('62'), 'Same Email Person', emailA);

  // --- 1. manager-verified identity
  const r1 = await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: pA });
  ok('M1 without a manager-verified identity a reviewer cannot start linking', r1.code === 409 && r1.body.code === 'IDENTITY_NOT_VERIFIED');
  ok('M2 nobody verifies their own identity, even with staff.grant', (await verifyId(A, A, pA)).code === 409);
  ok('M3 staff without staff.grant cannot verify identities (403)', (await verifyId(N, A, pA)).code === 403);
  ok('M3b a verification needs a phone, a legal name and a method', (await hit(C, 'POST', `/api/admin/reviewer/identities/${A.staff_code}`, { phone: pA, legal_name: 'Asha', method: 'guess' })).code === 400);
  ok('M4 a manager records the verified identity', (await verifyId(C, A, pA)).code === 200);
  // --- 2. the link must be to the verified phone's account
  const wrong = await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: rnd('63') });
  ok('M5 linking a different phone than the verified one is refused', wrong.code === 409 && wrong.body.code === 'NOT_VERIFIED_PHONE');
  const b0 = logRows(pA).length; await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: pA }); const code = await newCode(pA, b0);
  ok('M6 a code (purpose staff_link) goes to the verified phone', !!code);
  ok('M7 a wrong code does not link (401)', (await hit(A, 'POST', '/api/admin/reviewer/link/verify', { code: code.split('').map((d) => (Number(d) + 1) % 10).join('') })).code === 401);
  const v = await hit(A, 'POST', '/api/admin/reviewer/link/verify', { code });
  ok('M8 the right code records the link as pending approval (cannot decide yet)', v.code === 200 && v.body.link_status === 'pending_approval' && (await state(A)) === 'pending_approval');
  ok('M8b the pending account already counts as the reviewer\'s identity (conservative)', (await mod.reviewerIdentity(A)).userIds.includes(String(custA)));
  // --- 3. independent approval
  ok('M9 nobody approves their own link', (await hit(A, 'POST', `/api/admin/reviewer/links/${A.staff_code}/approve`)).code === 409);
  const byVerifier = await hit(C, 'POST', `/api/admin/reviewer/links/${A.staff_code}/approve`);
  ok('M10 the manager who verified the identity cannot also approve the link', byVerifier.code === 409 && byVerifier.body.code === 'NOT_INDEPENDENT');
  ok('M11 staff without staff.grant cannot approve (403)', (await hit(N, 'POST', `/api/admin/reviewer/links/${A.staff_code}/approve`)).code === 403);
  const noPerm = await hit(E, 'POST', `/api/admin/reviewer/links/${A.staff_code}/approve`);
  ok('M11b staff.grant alone is not enough: approval needs the reviewer-identity approval permission too (403)', noPerm.code === 403 && (await state(A)) === 'pending_approval');
  const ap = await hit(D, 'POST', `/api/admin/reviewer/links/${A.staff_code}/approve`);
  ok('M12 an independent staff member approves; a first link is effective at once', ap.code === 200 && ap.body.cooling_days === 0 && (await state(A)) === 'verified');
  const list = await hit(D, 'GET', '/api/admin/reviewer/links');
  const rowA = list.body.staff.find((x) => x.staff_code === A.staff_code);
  ok('M13 managers see identity and link state; phone numbers are masked', list.code === 200 && rowA.identity && /^••••••\d{4}$/.test(rowA.identity.phone) && rowA.link.status === 'active' && rowA.link.approved_by === D.staff_code && list.body.cooling_days === 7 && list.body.can_approve === true);
  ok('M14 the link list is for staff.grant holders only (403)', (await hit(N, 'GET', '/api/admin/reviewer/links')).code === 403);
  // --- 4. no self-change, fail closed on mismatch
  ok('M15 a reviewer cannot unlink themself, or start a second link', (await hit(A, 'DELETE', '/api/admin/reviewer/link')).code === 409 && (await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: pA })).code === 409);
  const pX = rnd('64'); const custX = await signup(pX, 'Other Phone Account', null);
  await verifyId(C, A, pX);
  ok('M16 when the verified identity no longer matches the linked account, decisions stop (identity_mismatch)', (await state(A)) === 'identity_mismatch');
  await verifyId(C, A, pA);
  ok('M17 restoring the verified identity restores independence', (await state(A)) === 'verified');
  ok('M18 any phone ever verified for the person counts as their identity (historical)', (await mod.reviewerIdentity(A)).userIds.includes(String(custX)));
  // --- 5. release, history, relink with cooling
  ok('M19 a release needs a recorded reason', (await hit(D, 'POST', `/api/admin/reviewer/links/${A.staff_code}/release`, { reason: 'x' })).code === 400);
  ok('M20 another authorised staff member releases the link', (await hit(D, 'POST', `/api/admin/reviewer/links/${A.staff_code}/release`, { reason: 'account_lost' })).code === 200 && (await state(A)) === 'unverified');
  const idGone = !(await pool.query(`SELECT 1 FROM howdi_staff_verified_identities WHERE staff_id = $1`, [A.staff_id])).rows[0];
  const idHist = (await pool.query(`SELECT count(*)::int n FROM howdi_staff_identity_events WHERE staff_id = $1`, [A.staff_id])).rows[0].n;
  const reReq = await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: pA });
  ok('M20b a release withdraws the verified identity (history kept): relinking needs a fresh verification', idGone && idHist >= 3 && reReq.code === 409 && reReq.body.code === 'IDENTITY_NOT_VERIFIED');
  let imm = 0;
  for (const q of [`UPDATE howdi_staff_customer_link_events SET reason = 'x' WHERE staff_id = ${A.staff_id}`, `DELETE FROM howdi_staff_customer_link_events WHERE staff_id = ${A.staff_id}`,
    `UPDATE howdi_staff_identity_events SET legal_name = 'x' WHERE staff_id = ${A.staff_id}`, `DELETE FROM howdi_staff_identity_events WHERE staff_id = ${A.staff_id}`]) { try { await pool.query(q); } catch { imm++; } }
  const evs = (await pool.query(`SELECT event FROM howdi_staff_customer_link_events WHERE staff_id = $1 ORDER BY id`, [A.staff_id])).rows.map((r) => r.event).join(',');
  ok('M21 link and identity history are append-only and complete', imm === 4 && evs === 'requested,approved,released', evs);
  await verifyId(C, B, pA); // a manager (wrongly) verifies B with A's phone
  const bb = logRows(pA).length; await hit(B, 'POST', '/api/admin/reviewer/link/request', { phone: pA });
  ok('M22 an account once linked to another staff member is never linked again', !(await newCode(pA, bb, 6000)));
  const p2 = rnd('65'); const cust2 = await signup(p2, 'Second Own Account', null);
  await verifyId(C, A, p2);
  const b2 = logRows(p2).length; await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: p2 }); const c2 = await newCode(p2, b2);
  await hit(A, 'POST', '/api/admin/reviewer/link/verify', { code: c2 });
  const ap2 = await hit(D, 'POST', `/api/admin/reviewer/links/${A.staff_code}/approve`);
  const eff = (await pool.query(`SELECT effective_at - approved_at AS d FROM howdi_staff_customer_links WHERE staff_id = $1`, [A.staff_id])).rows[0].d;
  ok('M23 a relink (fresh verification + fresh independent approval) counts only after seven calendar days; no override exists', ap2.code === 200 && ap2.body.cooling_days === 7 && (await state(A)) === 'cooling' && eff.days === 7, JSON.stringify(eff));
  const idsNow = (await mod.reviewerIdentity(A)).userIds;
  ok('M24 identities = current, every past account, every verified phone, the staff e-mail account', [custA, cust2, custX, mailId].map(String).every((x) => idsNow.includes(x)));
  const rejTarget = await staff(`r.${tag}@example.test`); const pR = rnd('66'); await signup(pR, 'Rejected Link', null); await verifyId(C, rejTarget, pR);
  const br = logRows(pR).length; await hit(rejTarget, 'POST', '/api/admin/reviewer/link/request', { phone: pR }); await hit(rejTarget, 'POST', '/api/admin/reviewer/link/verify', { code: await newCode(pR, br) });
  ok('M25 a pending link can be rejected with a reason; the person stays unable to decide', (await hit(D, 'POST', `/api/admin/reviewer/links/${rejTarget.staff_code}/reject`, { reason: 'linked_in_error' })).code === 200 && (await state(rejTarget)) === 'unverified');
  // --- 6. fail closed
  let t1 = false; try { await mod.reviewerIdentity({ auth_method: 'shared', username: 'admin' }); } catch { t1 = true; }
  await pool.query(`UPDATE howdi_staff SET status = 'suspended' WHERE id = $1`, [B.staff_id]);
  let t2 = false; try { await mod.reviewerIdentity(B); } catch { t2 = true; }
  ok('M26 no staff session or an inactive staff member has no identity (fail closed)', t1 && t2 && (await hit({ auth_method: 'shared' }, 'GET', '/api/admin/reviewer/link')).code === 403);
  ok('M27 actions are audited', ['REVIEWER_IDENTITY_VERIFIED', 'REVIEWER_IDENTITY_VERIFY_DENIED', 'REVIEWER_LINK_REQUESTED', 'REVIEWER_LINK_FAILED', 'REVIEWER_LINK_VERIFIED', 'REVIEWER_LINK_APPROVED', 'REVIEWER_LINK_APPROVE_DENIED', 'REVIEWER_LINK_REJECTED', 'REVIEWER_LINK_RELEASED', 'REVIEWER_LINK_RELEASE_DENIED'].every((a) => audits.includes(a)), [...new Set(audits)].join(','));
  await pool.end();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(1); });
