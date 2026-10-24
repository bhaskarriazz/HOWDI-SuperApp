// Reviewer independence link (staff -> HOWDI customer account). Module-level test against the disposable PostgreSQL 54330.
// Customer accounts are created through the live backend :5000 (real signup). Synthetic data only; codes never printed.
'use strict';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.HOWDI_OTP_DELIVERY = process.env.HOWDI_OTP_DELIVERY || 'test-file';
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const sr04 = require('../../security-sr04.cjs');
const otpDelivery = require('../../otp-delivery.cjs');
const { createReviewerLink } = require('../../admin-reviewer-link.cjs');
const BASE = process.env.BASE || 'http://127.0.0.1:5000';
const DB = process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1';
const OTP_LOG = process.env.OTP_LOG || path.join(__dirname, '../../.dev-otp-log.jsonl');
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
const env = { HOWDI_REVIEWER_RELINK_COOLING_HOURS: '0' };
const authz = { can: async (s, a) => ({ allowed: a === 'staff.grant' && granted.has(Number(s.staff_id)) }) };
const mod = createReviewerLink({ pool, sendJSON: (res, code, b) => { res.code = code; res.body = b; }, getBody: async () => body, sr04, otpDelivery, authz, env, audit: async (_req, _s, action) => { audits.push(action); } });
const hit = async (session, method, p, b = {}) => { body = b; const res = {}; await mod.handle({ method, headers: {} }, res, p, session); return res; };
async function staff(email) {
  const code = 'HS-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  const r = await pool.query(`INSERT INTO howdi_staff (staff_code, email, display_name, role, status) VALUES ($1, $2, 'Test Reviewer', 'reviewer', 'active') RETURNING id`, [code, email]);
  return { auth_method: 'staff', staff_id: Number(r.rows[0].id), staff_code: code };
}

(async () => {
  await mod.ensureSchema();
  const tag = Math.random().toString(36).slice(2, 8);
  const emailA = `reviewer.${tag}@example.test`;
  const A = await staff(emailA);
  const B = await staff(`reviewer.b.${tag}@example.test`);
  const B0 = await staff(`reviewer.b0.${tag}@example.test`);
  const custPhone = rnd('61'); const custId = await signup(custPhone, 'Reviewer Customer', null);
  const mailPhone = rnd('62'); const mailId = await signup(mailPhone, 'Same Email Person', emailA);

  let id0; try { id0 = await mod.reviewerIdentity(A); } catch { id0 = null; }
  ok('L1 an unlinked reviewer is "unverified" (cannot decide)', id0 && id0.status === 'unverified');
  ok('L2 a customer account with the staff e-mail is treated as the reviewer\'s identity', id0 && id0.userIds.includes(String(mailId)));
  let threw = false; try { await mod.reviewerIdentity({ auth_method: 'shared', username: 'admin' }); } catch { threw = true; }
  ok('L3 a non-staff session has no reviewer identity (fail closed)', threw);
  ok('L4 the link routes refuse a non-staff session (403)', (await hit({ auth_method: 'shared' }, 'GET', '/api/admin/reviewer/link')).code === 403);

  const g2 = await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: rnd('63') });
  const before = logRows(custPhone).length;
  const g1 = await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: custPhone });
  ok('L5 the same reply for a real and an unknown number', g1.code === 200 && g2.code === 200 && JSON.stringify(g1.body) === JSON.stringify(g2.body));
  const code = await newCode(custPhone, before);
  ok('L6 a code (purpose staff_link) is sent to the customer account phone', !!code && (await pool.query(`SELECT count(*)::int n FROM auth_otp_codes WHERE phone = $1 AND purpose = 'staff_link'`, [custPhone])).rows[0].n >= 1);
  const wrong = await hit(A, 'POST', '/api/admin/reviewer/link/verify', { code: code.split('').map((d) => (Number(d) + 1) % 10).join('') });
  ok('L7 a wrong code does not link (401)', wrong.code === 401);
  const good = await hit(A, 'POST', '/api/admin/reviewer/link/verify', { code });
  ok('L8 the right code links the account', good.code === 200 && good.body.linked === true, `code ${good.code}`);
  const id1 = await mod.reviewerIdentity(A);
  ok('L9 the linked reviewer is "verified" and both identities are checked', id1.status === 'verified' && id1.userIds.includes(String(custId)) && id1.userIds.includes(String(mailId)));
  // another staff member cannot take the same customer account (after the 60-second per-phone code cooldown)
  await sleep(61000);
  const bBefore = logRows(custPhone).length;
  await hit(B, 'POST', '/api/admin/reviewer/link/request', { phone: custPhone });
  const bCode = await newCode(custPhone, bBefore, 6000);
  ok('L10 no code is issued to link an account already linked to another staff member', !bCode);
  const st = await hit(A, 'GET', '/api/admin/reviewer/link');
  ok('L11 the reviewer sees the link status', st.code === 200 && st.body.linked === true && st.body.effective === true && st.body.email_matches >= 1);
  const del = await hit(A, 'DELETE', '/api/admin/reviewer/link');
  ok('L12 a reviewer cannot unlink themself (409) and stays linked', del.code === 409 && del.body.code === 'LINK_CHANGE_NEEDS_APPROVAL' && (await mod.reviewerIdentity(A)).status === 'verified');
  const again = await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: rnd('64') });
  ok('L13 a linked reviewer cannot start linking another account (no silent overwrite)', again.code === 409 && again.body.code === 'ALREADY_LINKED');
  const C = await staff(`reviewer.c.${tag}@example.test`); granted.add(C.staff_id); granted.add(A.staff_id);
  const selfRel = await hit(A, 'POST', `/api/admin/reviewer/links/${A.staff_code}/release`, { reason: 'account_lost' });
  ok('L14 even with staff.grant, nobody releases their own link', selfRel.code === 409 && selfRel.body.code === 'SELF_ACTION');
  const noGrant = await hit(B0, 'POST', `/api/admin/reviewer/links/${A.staff_code}/release`, { reason: 'account_lost' });
  ok('L15 staff without staff.grant cannot release a link (403)', noGrant.code === 403);
  ok('L15b a release needs a recorded reason', (await hit(C, 'POST', `/api/admin/reviewer/links/${A.staff_code}/release`, { reason: 'because' })).code === 400);
  const rel = await hit(C, 'POST', `/api/admin/reviewer/links/${A.staff_code}/release`, { reason: 'linked_in_error' });
  const idR = await mod.reviewerIdentity(A);
  ok('L16 another authorised staff member releases it; the old account still counts as the reviewer\'s identity', rel.code === 200 && idR.status === 'unverified' && idR.userIds.includes(String(custId)));
  const evs = (await pool.query(`SELECT event, by_staff_id, reason FROM howdi_staff_customer_link_events WHERE staff_id = $1 ORDER BY id`, [A.staff_id])).rows;
  ok('L17 history keeps the link and the release (who and why)', evs.length === 2 && evs[0].event === 'linked' && evs[1].event === 'released' && Number(evs[1].by_staff_id) === C.staff_id && evs[1].reason === 'linked_in_error');
  let imm = 0; for (const q of [`UPDATE howdi_staff_customer_link_events SET reason = 'x' WHERE staff_id = ${A.staff_id}`, `DELETE FROM howdi_staff_customer_link_events WHERE staff_id = ${A.staff_id}`]) { try { await pool.query(q); } catch { imm++; } }
  ok('L18 history cannot be edited or deleted (append-only)', imm === 2);
  await sleep(61000);
  const b2 = logRows(custPhone).length; await hit(B0, 'POST', '/api/admin/reviewer/link/request', { phone: custPhone });
  ok('L19 an account once linked to another staff member can never be linked by someone else', !(await newCode(custPhone, b2, 6000)));
  env.HOWDI_REVIEWER_RELINK_COOLING_HOURS = '24';
  const cust2Phone = rnd('65'); const cust2 = await signup(cust2Phone, 'Second Account', `twin.${tag}@example.test`);
  const b3 = logRows(cust2Phone).length; await hit(A, 'POST', '/api/admin/reviewer/link/request', { phone: cust2Phone });
  const c3 = await newCode(cust2Phone, b3); const re = await hit(A, 'POST', '/api/admin/reviewer/link/verify', { code: c3 });
  const idC = await mod.reviewerIdentity(A);
  ok('L20 a relink after release waits out the configured cooling period (not verified yet)', re.code === 200 && re.body.effective === false && idC.status === 'cooling', `${re.code} ${idC.status}`);
  ok('L21 identities = current link + every past link + the account holding the staff e-mail', [custId, mailId, cust2].every((x) => idC.userIds.includes(String(x))));
  await pool.query(`UPDATE howdi_staff SET status = 'suspended' WHERE id = $1`, [B.staff_id]);
  let t2 = false; try { await mod.reviewerIdentity(B); } catch { t2 = true; }
  ok('L22 a suspended staff member has no reviewer identity (fail closed)', t2);
  ok('L23 link actions are audited', ['REVIEWER_LINK_REQUESTED', 'REVIEWER_LINK_FAILED', 'REVIEWER_LINK_VERIFIED', 'REVIEWER_LINK_RELEASED', 'REVIEWER_LINK_RELEASE_DENIED'].every((a) => audits.includes(a)), [...new Set(audits)].join(','));
  await pool.end();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
