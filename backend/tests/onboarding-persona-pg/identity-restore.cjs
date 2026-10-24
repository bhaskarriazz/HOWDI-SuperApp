// Shared identity foundation: cross-device restore and session lifecycle (founder batch 24 Oct 2026, steps 32 and 36).
// Live backend :5000 (legacy db + organisation db). Real signup, real sessions on two "devices", logout / login, expiry.
// Backend is authoritative: nothing is kept client-side; every read below is a fresh request with a session token only.
'use strict';
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const BASE = process.env.BASE || 'http://127.0.0.1:5000';
const DB = process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1';
const ORG = process.env.ORG_DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/org_app_disposable_preview';
const OTP_LOG = process.env.OTP_LOG || path.join(__dirname, '../../.dev-otp-log.jsonl');
const pool = new Pool({ connectionString: DB }); const org = new Pool({ connectionString: ORG });
const PW = 'Vx7!qLm2#Tz9Ro';
const results = [];
const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + String(note).slice(0, 220) : ''}`); };
const rnd = (p) => p + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token, extra = {}) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  let data = {}; try { data = await r.json(); } catch { } return { status: r.status, data };
}
const logRows = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
async function newCode(phone, before, ms = 20000) { const until = Date.now() + ms; while (Date.now() < until) { const r = logRows(phone); if (r.length > before) return r[r.length - 1].code; await sleep(400); } return null; }
async function signup(phone, name) {
  const s = await call('POST', '/api/auth/signup/start', { phone }); const code = await newCode(phone, 0);
  await call('POST', '/api/auth/signup/verify', { signup_token: s.data.signup_token, code });
  const c = await call('POST', '/api/auth/signup/complete', { signup_token: s.data.signup_token, name, password: PW });
  const id = (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0].id; return { phone, token: c.data.token, id };
}
const login = async (phone) => (await call('POST', '/api/auth/login', { phone, password: PW })).data.token;
async function handle(u, h) { await pool.query(`INSERT INTO howdi_connect_profiles (user_id, public_username, discoverable, headline, updated_at) VALUES ($1, $2, TRUE, '', NOW()) ON CONFLICT (user_id) DO UPDATE SET public_username = EXCLUDED.public_username`, [u.id, h]); }

(async () => {
  const tag = Math.random().toString(36).slice(2, 7);
  const A = await signup(rnd('91'), 'Restore Owner'); const B = await signup(rnd('92'), 'Restore Employee');
  await handle(A, `own_${tag}`); await handle(B, `emp_${tag}`);
  // personas on A (same identity) and a Kisan profile
  await call('POST', '/api/me/identity/personas', { persona: 'KISAN' }, A.token);
  await call('POST', '/api/me/identity/personas', { persona: 'TEACHER' }, A.token);
  await call('PUT', '/api/kisan/profile', { language_code: 'te', location_text: 'Warangal' }, A.token);
  // an active organisation owned by A, seeded directly in the org db (the review flow is covered by org-pg 26/27/30)
  const code = 'ORG-' + Array.from({ length: 6 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[Math.floor(Math.random() * 32)]).join('');
  const t = (await org.query(`INSERT INTO howdi_org.howdi_org_tenants (public_code, kind, display_name, status, created_by_user_id) VALUES ($1, 'company', 'Restore Co (example)', 'active', $2) RETURNING id`, [code, A.id])).rows[0];
  const owner = (await org.query(`SELECT id FROM howdi_org.howdi_org_role_bundles WHERE tenant_kind = 'company' AND code = 'owner'`)).rows[0];
  await org.query(`INSERT INTO howdi_org.howdi_org_memberships (tenant_id, user_id, bundle_id, status, invited_by_user_id) VALUES ($1, $2, $3, 'active', $2)`, [t.id, A.id, owner.id]);
  // A invites B as an employee by handle (real API), B accepts on "device 1"
  const inv = await call('POST', '/api/v8/org/people/invitations', { kind: 'employee', handle: `@emp_${tag}`, designation: 'Analyst', employee_code: 'R-1' }, A.token, { 'x-howdi-space': code });
  ok('setup: owner invites an employee by handle (existing identity linked)', inv.status === 201 && inv.data.item.linked_identity === true, JSON.stringify(inv.data).slice(0, 160));
  const acc = await call('POST', '/api/v8/org/invites/respond', { invitation: inv.data.item.invitation, accept: true }, B.token);
  ok('setup: employee accepts', acc.status === 200 && acc.data.status === 'accepted');
  const set = await call('POST', '/api/v8/org/contexts', { organisation: code }, B.token);
  ok('setup: employee switches context to the organisation', set.status === 200 && set.data.active.organisation === code);

  // ---- new device: a second real session, nothing shared with the first ----
  const B2 = await login(B.phone);
  const ctx2 = await call('GET', '/api/v8/org/contexts', null, B2);
  ok('R1 new device: organisation membership restored from the server', ctx2.status === 200 && ctx2.data.contexts.some((c) => c.code === code && c.role === 'employee'));
  ok('R2 new device: active context restored (chosen on device 1)', ctx2.data.active.organisation === code);
  const emps = await call('GET', '/api/v8/org/people/employees', null, A.token, { 'x-howdi-space': code });
  ok('R3 employee membership record restored (owner view)', emps.status === 200 && emps.data.rows.some((e) => e.employee_code === 'R-1' && e.status === 'active'));
  const idA2 = await call('GET', '/api/me/identity', null, await login(A.phone));
  ok('R4 new device: personas restored (KISAN, TEACHER) and Kisan profile present', idA2.data.personas.map((p) => p.persona).sort().join() === 'KISAN,TEACHER' && idA2.data.profiles.kisan, JSON.stringify(idA2.data.personas));
  ok('R5 new device: organisation membership on the identity view (owner)', idA2.data.memberships.some((m) => m.organisation === code && m.role === 'owner'));
  const kisan = await call('GET', '/api/kisan/profile', null, await login(A.phone));
  ok('R6 Kisan profile restored on a fresh session', kisan.status === 200 && JSON.stringify(kisan.data).includes('Warangal'));

  // ---- logout / login: the old token dies, the new one restores everything ----
  const B1 = B.token;
  await call('POST', '/api/auth/logout', null, B1);
  ok('R7 after logout the old session is refused (auth expired state)', (await call('GET', '/api/v8/org/contexts', null, B1)).status === 401);
  const B3 = await login(B.phone);
  const ctx3 = await call('GET', '/api/v8/org/contexts', null, B3);
  ok('R8 login again: membership and active context restored', ctx3.status === 200 && ctx3.data.active.organisation === code);
  // the stored context works without a header on the new session (header still wins when present)
  const noHdr = await call('GET', '/api/v8/org/members', null, B3);
  ok('R9 a request without X-HOWDI-Space resolves the stored context (the employee role then gets the normal permission answer, not SPACE_REQUIRED)', noHdr.status === 403 && noHdr.data.code === 'NOT_ALLOWED' || noHdr.status === 200, JSON.stringify(noHdr.data).slice(0, 120));
  const ownerNoHdr = await call('POST', '/api/v8/org/contexts', { organisation: code }, A.token).then(() => call('GET', '/api/v8/org/members', null, A.token));
  ok('R9b the owner, with the stored context and no header, reads the member list', ownerNoHdr.status === 200 && ownerNoHdr.data.members.length >= 2, JSON.stringify(ownerNoHdr.data).slice(0, 120));

  // ---- session expiry: the server revokes; the device cannot continue ----
  await call('POST', '/api/auth/logout-all-devices', null, B3);
  ok('R10 logout everywhere revokes every session of the account', (await call('GET', '/api/v8/org/contexts', null, B2)).status === 401 && (await call('GET', '/api/v8/org/contexts', null, B3)).status === 401);

  // ---- membership suspension vs account; offboarding; identity survives ----
  const B4 = await login(B.phone);
  const susp = await call('POST', '/api/v8/org/members/status', { handle: `@emp_${tag}`, role: 'employee', to: 'suspended' }, A.token, { 'x-howdi-space': code });
  ok('R11 membership suspended by the organisation', susp.status === 200);
  const ctx4 = await call('GET', '/api/v8/org/contexts', null, B4);
  ok('R12 suspended membership: identity and session fine, the organisation is no longer an available context', ctx4.status === 200 && !ctx4.data.contexts.some((c) => c.code === code) && ctx4.data.active.organisation === null);
  await call('POST', '/api/v8/org/members/status', { handle: `@emp_${tag}`, role: 'employee', to: 'active' }, A.token, { 'x-howdi-space': code });
  const end = await call('POST', '/api/v8/org/members/status', { handle: `@emp_${tag}`, role: 'employee', to: 'ended' }, A.token, { 'x-howdi-space': code });
  ok('R13 offboarding ends the membership', end.status === 200);
  const empsAfter = await call('GET', '/api/v8/org/people/employees', null, A.token, { 'x-howdi-space': code });
  ok('R14 the employee record is ended, the person\'s HOWDI identity still signs in', empsAfter.data.rows.some((e) => e.employee_code === 'R-1' && e.status === 'ended') && (await call('GET', '/api/me/identity', null, B4)).status === 200);
  ok('R15 audit: invitation, membership and offboarding events exist for the organisation', (await org.query(`SELECT count(*)::int n FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 AND action IN ('invitation.created','invitation.accepted','membership.created','membership.status_changed','membership.offboarded')`, [t.id])).rows[0].n >= 5);
  ok('R16 identity audit recorded the persona additions', (await pool.query(`SELECT count(*)::int n FROM identity_audit WHERE user_id = $1 AND action = 'PERSONA_ADDED'`, [A.id])).rows[0].n === 2);
  await pool.end(); await org.end();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(1); });
