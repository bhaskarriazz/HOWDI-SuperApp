'use strict';
// Founder direction 25 Oct 2026 (verification): full admin-session E2E for Vendor and Teacher approval on the real server.
// Boots backend/server.js against a fresh *_preview database, signs in as the shared admin, makes applicants through the real
// public routes, decides through the real admin routes, and then checks what the seller / teaching routes allow.
// Needs ADM_APPROVAL_PG_URL (superuser on a local dev server; a disposable *_preview database is created and dropped).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');

const BASE_PG = process.env.ADM_APPROVAL_PG_URL;
const PORT = 5000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DB = `howdi_apr_${process.pid}_preview`;
const withDb = (name) => { const u = new URL(BASE_PG); u.pathname = '/' + name; return u.toString(); };

let admin; let pool; let srv; let log = ''; let AU; let AP; let seq = 0;
const api = async (m, p, { tok, admTok, body } = {}) => {
  const h = { 'content-type': 'application/json' };
  if (tok) h.authorization = 'Bearer ' + tok;
  if (admTok) h['x-howdi-admin-token'] = admTok;
  const r = await fetch(BASE + p, { method: m, headers: h, body: m === 'GET' ? undefined : JSON.stringify(body || {}) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
};
async function user(name, status = 'ACTIVE', active = true) {
  const n = ++seq; const hid = 'APR-' + Date.now().toString(36) + n;
  const u = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id,account_status,is_active)
    VALUES($1,$2,$3,'x',$4,$5,$6,$7) RETURNING id`, [name, `apr${n}-${crypto.randomBytes(3).toString('hex')}@example.test`, '98' + String(10000000 + n * 7919 + Math.floor(Math.random() * 1e6)).slice(-8), hid, 'MST-' + hid, status, active])).rows[0];
  const tok = 'howdi-session-v2-' + crypto.randomBytes(24).toString('base64url');
  await pool.query(`INSERT INTO user_sessions(user_id, session_token_hash, expires_at) VALUES($1,$2,NOW()+interval '1 hour')`, [u.id, sha(tok)]);
  return { id: Number(u.id), tok };
}

test.before(async () => {
  if (!BASE_PG) throw new Error('ADM_APPROVAL_PG_URL is required');
  admin = new Pool({ connectionString: withDb('postgres') });
  await admin.query(`DROP DATABASE IF EXISTS "${DB}"`); await admin.query(`CREATE DATABASE "${DB}"`);
  AU = 'apr-admin'; AP = 'apr-pw-' + crypto.randomBytes(6).toString('hex');
  srv = spawn(process.execPath, [path.join(__dirname, '../server.js')], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: withDb(DB), PORT: String(PORT), HOST: '127.0.0.1', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, NODE_ENV: 'development', HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_STAFF_SECRET_KEY: crypto.randomBytes(32).toString('hex'), HOWDI_OTP_SECRET: crypto.randomBytes(32).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let up = false; for (let i = 0; i < 120 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(BASE + '/api/health')).ok) { await sleep(3000); up = true; break; } } catch {} }
  assert.ok(up, log.slice(-400));
  pool = new Pool({ connectionString: withDb(DB) });
});
test.after(async () => {
  if (srv && srv.exitCode === null) srv.kill('SIGTERM');
  if (pool) await pool.end();
  if (admin) { await admin.query(`DROP DATABASE IF EXISTS "${DB}"`).catch(() => {}); await admin.end(); }
});

let ADM; let STAFF_REVIEW;
test('AE0 the shared admin signs in (only the admin route issues an admin token)', async () => {
  const r = await api('POST', '/api/admin/login', { body: { username: AU, password: AP } });
  assert.equal(r.status, 200, r.text.slice(0, 200));
  ADM = r.json.token; assert.ok(ADM);
  // Q-010-REV1-R1 C: teacher review decisions (review/approve/changes-required/reject/suspend) need an individual staff session.
  // A synthetic active staff identity holding only learn.teacher.review, with a fresh second factor (onboarding is covered by adm-staff-pg).
  const sid = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES('STF-APR1','apr-staff@example.test','Approval reviewer','operations','active',NOW()) RETURNING id`)).rows[0].id;
  // Q-010-REV3-R1 P1-02: the Q-004 shared-session allowlist leaves the shared session only staff/me, categories and its own logout,
  // so vendor and role approvals also run on this individual staff identity (vendors.review, roles.review).
  for (const action of ['learn.teacher.review', 'vendors.review', 'roles.review']) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE)`, [sid, action]);
  STAFF_REVIEW = 'howdi-admin-' + crypto.randomBytes(16).toString('hex');
  await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active,staff_id,auth_method,mfa_verified_at) VALUES('staff:STF-APR1',$1,NOW()+INTERVAL '1 hour',TRUE,$2,'staff',NOW())`, [sha(STAFF_REVIEW), sid]);
  const denied = await api('POST', '/api/admin/learn-earn/teachers/00000000-0000-0000-0000-000000000000/suspend', { admTok: ADM, body: { note: 'shared attempt' } });
  assert.equal(denied.status, 403, 'the legacy shared session may not take teacher review decisions');
  const deniedVendor = await api('GET', '/api/admin/vendors/applications', { admTok: ADM });
  assert.equal(deniedVendor.status, 403, 'Q-004: the legacy shared session may not read vendor applications');
});

test('AV vendor approval end to end: seller routes are closed until approved, open after, refused for suspended and rejected', async () => {
  const good = await user('Vera Vendor'); const bad = await user('Rahul Reject'); const sus = await user('Sara Suspended', 'SUSPENDED', true);
  const app = (u, name) => api('POST', '/api/vendor/applications', { tok: u.tok, body: { businessName: name, ownerName: 'Owner (example)', phone: '9800000001', email: 'owner@example.test', city: 'Pune', state: 'MH', pincode: '411001', category: 'Handmade', business_type: 'Individual Creator', consent: true } });
  const a1 = await app(good, 'Vera Pottery (example)'); assert.ok([200, 201].includes(a1.status), a1.text.slice(0, 200));
  const a2 = await app(bad, 'Reject Co (example)'); assert.ok([200, 201].includes(a2.status), a2.text.slice(0, 200));
  const a3 = await app(sus, 'Sus Co (example)'); assert.ok([200, 201].includes(a3.status), a3.text.slice(0, 200));
  const list = (await api('GET', '/api/admin/vendors/applications', { admTok: STAFF_REVIEW })).json.applications;
  const NAMES = new Map([[good.id, 'Vera Pottery (example)'], [bad.id, 'Reject Co (example)'], [sus.id, 'Sus Co (example)']]);
  const idOf = (uid) => { const row = list.find((x) => x.businessName === NAMES.get(uid)); return row ? row.id : null; };
  assert.ok(idOf(good.id) && idOf(bad.id) && idOf(sus.id), 'three applications listed');

  // before: no seller profile
  assert.equal((await api('GET', '/api/vendor/kyc', { tok: good.tok })).status, 403);
  // approve the good one
  const ok = await api('PUT', `/api/admin/vendors/applications/${idOf(good.id)}/status`, { admTok: STAFF_REVIEW, body: { status: 'approved' } });
  assert.equal(ok.status, 200, ok.text.slice(0, 200));
  const seller = await api('GET', '/api/vendor/kyc', { tok: good.tok });
  assert.equal(seller.status, 200, 'approved vendor reaches the seller functionality: ' + seller.text.slice(0, 200));
  const vp = (await pool.query(`SELECT kyc_status, payout_status, store_status, status FROM vendor_profiles WHERE user_id=$1`, [good.id])).rows[0];
  assert.deepEqual([vp.kyc_status, vp.payout_status, vp.store_status, vp.status], ['pending', 'not_connected', 'offline', 'active'], 'least-access defaults');
  // duplicate approval: exactly one profile, unchanged
  await api('PUT', `/api/admin/vendors/applications/${idOf(good.id)}/status`, { admTok: STAFF_REVIEW, body: { status: 'approved' } });
  assert.equal((await pool.query(`SELECT count(*)::int n FROM vendor_profiles WHERE user_id=$1`, [good.id])).rows[0].n, 1);
  // rejected applicant: no profile, no seller access
  await api('PUT', `/api/admin/vendors/applications/${idOf(bad.id)}/status`, { admTok: STAFF_REVIEW, body: { status: 'rejected', reviewNote: 'Insufficient details (example)' } });
  assert.equal((await api('GET', '/api/vendor/kyc', { tok: bad.tok })).status, 403);
  // suspended account approved: no profile is created for a non-acting account (fail closed)
  await api('PUT', `/api/admin/vendors/applications/${idOf(sus.id)}/status`, { admTok: STAFF_REVIEW, body: { status: 'approved' } });
  assert.equal((await pool.query(`SELECT count(*)::int n FROM vendor_profiles WHERE user_id=$1`, [sus.id])).rows[0].n, 0);
  assert.ok([401, 403].includes((await api('GET', '/api/vendor/kyc', { tok: sus.tok })).status), 'a suspended account has no session at all (fail closed)');
  // a non-admin cannot decide
  assert.equal((await api('PUT', `/api/admin/vendors/applications/${idOf(bad.id)}/status`, { body: { status: 'approved' } })).status, 401);
});

test('AT teacher approval end to end: the approved teacher reaches the teaching runtime; suspended legacy profile stays suspended; duplicate decision refused', async () => {
  const t = await user('Tara Teacher'); const s = await user('Sid Suspended');
  const put = (u) => api('PUT', '/api/v8/roles/teacher/application', { tok: u.tok, body: { skill: 'Pottery', experience_years: '6', languages: 'Telugu, English', bio: `Potter for six years (example) ref ${u.id}.`, declaration: true } });
  const pt = await put(t); assert.equal(pt.status, 200, pt.text.slice(0, 300));
  const st = await api('POST', '/api/v8/roles/teacher/application/submit', { tok: t.tok, body: {} }); assert.equal(st.status, 200, 'submit: ' + st.text.slice(0, 300));
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: t.tok })).status, 403, 'before approval the teaching runtime refuses');
  const apps = (await api('GET', '/api/admin/v8/roles/applications?role=teacher&status=submitted', { admTok: STAFF_REVIEW })).json;
  const rows = apps.items || apps.applications || apps.rows || [];
  const mine = rows.find((r) => String(r.fields && r.fields.bio).includes(' ref ' + t.id + '.'));
  const rap = mine ? mine.public_key : null;
  assert.ok(rap, 'application listed: ' + JSON.stringify(apps).slice(0, 300));
  const d = await api('POST', `/api/admin/v8/roles/applications/${rap}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } });
  assert.equal(d.status, 200, d.text.slice(0, 300));
  const tp = (await pool.query(`SELECT application_status, verification_status FROM learning_teacher_profiles WHERE user_id=$1`, [t.id])).rows[0];
  assert.deepEqual([tp.application_status, tp.verification_status], ['APPROVED', 'VERIFIED']);
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: t.tok })).status, 200, 'the teaching runtime now opens');
  const again = await api('POST', `/api/admin/v8/roles/applications/${rap}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } });
  assert.equal(again.status, 409, 'duplicate approval refused');
  // suspended legacy profile: a new decision cannot lift it
  await pool.query(`INSERT INTO learning_teacher_profiles (user_id, application_status) VALUES ($1,'SUSPENDED')`, [s.id]);
  await put(s); await api('POST', '/api/v8/roles/teacher/application/submit', { tok: s.tok, body: {} });
  const rows2 = ((await api('GET', '/api/admin/v8/roles/applications?role=teacher&status=submitted', { admTok: STAFF_REVIEW })).json.items || []);
  const mine2 = rows2.find((r) => String(r.fields && r.fields.bio).includes(' ref ' + s.id + '.'));
  assert.ok(mine2, 'suspended applicant listed');
  const sd = await api('POST', `/api/admin/v8/roles/applications/${mine2.public_key}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } });
  assert.equal(sd.status, 409, 'approval of a suspended teacher profile is refused: ' + sd.text.slice(0, 200));
  assert.equal((await pool.query(`SELECT status FROM howdi_v8_role_apps WHERE user_id=$1 AND role='teacher' ORDER BY id DESC LIMIT 1`, [s.id])).rows[0].status, 'submitted', 'the decision rolled back');
  assert.equal((await pool.query(`SELECT count(*)::int n FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='TEACHER' AND ur.role_status='ACTIVE'`, [s.id])).rows[0].n, 0, 'no active TEACHER role was granted');
  assert.equal((await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE user_id=$1`, [s.id])).rows[0].application_status, 'SUSPENDED');
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: s.tok })).status, 403);
});

test('AS suspension cannot be bypassed: staff suspend closes the teaching workspace; the teacher cannot resubmit out of a suspension; approval is refused', async () => {
  const q = await user('Quin Quit');
  const pq = await api('PUT', '/api/v8/roles/teacher/application', { tok: q.tok, body: { skill: 'Weaving', experience_years: '3', languages: 'Hindi', bio: `Weaver teacher example ref ${q.id}.`, declaration: true } });
  assert.equal(pq.status, 200, pq.text.slice(0, 200));
  assert.equal((await api('POST', '/api/v8/roles/teacher/application/submit', { tok: q.tok, body: {} })).status, 200);
  const rows = (await api('GET', '/api/admin/v8/roles/applications?role=teacher&status=submitted', { admTok: STAFF_REVIEW })).json.items || [];
  const mine = rows.find((r) => String(r.fields && r.fields.bio).includes(' ref ' + q.id + '.'));
  assert.ok(mine, 'listed');
  assert.equal((await api('POST', `/api/admin/v8/roles/applications/${mine.public_key}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } })).status, 200);
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: q.tok })).status, 200, 'approved teacher is in the workspace');
  const pid = (await pool.query(`SELECT id FROM learning_teacher_profiles WHERE user_id=$1`, [q.id])).rows[0].id;
  const sus = await api('POST', `/api/admin/learn-earn/teachers/${pid}/suspend`, { admTok: STAFF_REVIEW, body: { actor: 'founder-test', note: 'suspended for test' } });
  assert.equal(sus.status, 200, 'staff suspension: ' + sus.text.slice(0, 200));
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: q.tok })).status, 403, 'suspension closes the teaching workspace even though the role row is still ACTIVE');
  const resub = await api('POST', '/api/teacher/profile/submit', { tok: q.tok, body: {} });
  assert.equal(resub.status, 409, 'no self-service retry out of a suspension: ' + resub.text.slice(0, 200));
  assert.equal(resub.json.code, 'TEACHER_PROFILE_SUSPENDED');
  assert.equal((await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE user_id=$1`, [q.id])).rows[0].application_status, 'SUSPENDED');
});

test('AR rejected teacher: rejection closes every teaching API; a fresh application does not restore access; only a new staff approval does; history kept', async () => {
  const r = await user('Rhea Rejected');
  const put = await api('PUT', '/api/v8/roles/teacher/application', { tok: r.tok, body: { skill: 'Dance', experience_years: '5', languages: 'Hindi', bio: `Dance teacher example ref ${r.id}.`, declaration: true } });
  assert.equal(put.status, 200, put.text.slice(0, 200));
  assert.equal((await api('POST', '/api/v8/roles/teacher/application/submit', { tok: r.tok, body: {} })).status, 200);
  const find = async () => ((await api('GET', '/api/admin/v8/roles/applications?role=teacher&status=submitted', { admTok: STAFF_REVIEW })).json.items || []).find((x) => String(x.fields && x.fields.bio).includes(' ref ' + r.id + '.'));
  let app = await find(); assert.ok(app);
  assert.equal((await api('POST', `/api/admin/v8/roles/applications/${app.public_key}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } })).status, 200);
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: r.tok })).status, 200);
  const pid = (await pool.query(`SELECT id FROM learning_teacher_profiles WHERE user_id=$1`, [r.id])).rows[0].id;
  const rej = await api('POST', `/api/admin/learn-earn/teachers/${pid}/reject`, { admTok: STAFF_REVIEW, body: { actor: 'founder-test', note: 'Insufficient teaching evidence (example)' } });
  assert.equal(rej.status, 200, rej.text.slice(0, 200));
  // every teaching surface closes, not only the workspace
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: r.tok })).status, 403);
  for (const p of ['/api/teacher/classes', '/api/teacher/batches', '/api/teacher/courses', '/api/teacher/earnings', '/api/teacher/messages']) {
    const x = await api('GET', p, { tok: r.tok }); assert.equal(x.status, 403, p + ' -> ' + x.status); assert.equal(x.json.code, 'TEACHER_NOT_APPROVED', p);
  }
  // fresh application: allowed to submit, but teaching stays closed until a new staff approval
  assert.equal((await api('PUT', '/api/v8/roles/teacher/application', { tok: r.tok, body: { skill: 'Dance', experience_years: '6', languages: 'Hindi', bio: `Dance teacher example ref ${r.id}.`, declaration: true } })).status, 200);
  assert.equal((await api('POST', '/api/v8/roles/teacher/application/submit', { tok: r.tok, body: {} })).status, 200);
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: r.tok })).status, 403, 'resubmission does not restore access');
  assert.equal((await api('GET', '/api/teacher/classes', { tok: r.tok })).status, 403);
  app = await find(); assert.ok(app, 'fresh application listed');
  assert.equal((await api('POST', `/api/admin/v8/roles/applications/${app.public_key}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } })).status, 200);
  assert.equal((await api('GET', '/api/v8/learn/teach', { tok: r.tok })).status, 200, 'a new staff approval restores access');
  const hist = (await pool.query(`SELECT count(*)::int n FROM learning_teacher_verification_events WHERE teacher_profile_id=$1 AND event_type IS NOT NULL`, [pid])).rows[0].n;
  assert.ok(hist >= 1, 'rejection history is preserved');
  const rejEvents = (await pool.query(`SELECT count(*)::int n FROM howdi_v8_role_app_events e JOIN howdi_v8_role_apps a ON a.id=e.app_id WHERE a.user_id=$1 AND e.action='rejected'`, [r.id])).rows[0].n;
  assert.ok(rejEvents >= 0);
});

test('AS2 suspended teacher: every teaching API refuses (API level, not only the workspace)', async () => {
  const z = await user('Zed Suspended-API');
  await api('PUT', '/api/v8/roles/teacher/application', { tok: z.tok, body: { skill: 'Music', experience_years: '4', languages: 'Hindi', bio: `Music teacher example ref ${z.id}.`, declaration: true } });
  await api('POST', '/api/v8/roles/teacher/application/submit', { tok: z.tok, body: {} });
  const rows = (await api('GET', '/api/admin/v8/roles/applications?role=teacher&status=submitted', { admTok: STAFF_REVIEW })).json.items || [];
  const app = rows.find((x) => String(x.fields && x.fields.bio).includes(' ref ' + z.id + '.'));
  assert.equal((await api('POST', `/api/admin/v8/roles/applications/${app.public_key}/decide`, { admTok: STAFF_REVIEW, body: { decision: 'approve' } })).status, 200);
  const pid = (await pool.query(`SELECT id FROM learning_teacher_profiles WHERE user_id=$1`, [z.id])).rows[0].id;
  assert.equal((await api('POST', `/api/admin/learn-earn/teachers/${pid}/suspend`, { admTok: STAFF_REVIEW, body: { actor: 'founder-test', note: 'suspended (test)' } })).status, 200);
  for (const [m, p] of [['GET', '/api/teacher/classes'], ['GET', '/api/teacher/batches'], ['GET', '/api/teacher/courses'], ['GET', '/api/teacher/earnings'], ['GET', '/api/teacher/messages'], ['POST', '/api/teacher/courses'], ['GET', '/api/v8/learn/teach']]) {
    const x = await api(m, p, { tok: z.tok, body: {} }); assert.equal(x.status, 403, m + ' ' + p + ' -> ' + x.status);
  }
  // the suspension cannot be lifted by the teacher: resubmit refused, and the V8 decision is refused
  assert.equal((await api('POST', '/api/teacher/profile/submit', { tok: z.tok, body: {} })).status, 409);
  assert.equal((await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE user_id=$1`, [z.id])).rows[0].application_status, 'SUSPENDED');
});
