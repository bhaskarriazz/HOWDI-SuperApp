#!/usr/bin/env node
// D3b (founder, 02 Nov 2026): GET /api/admin/learn-earn/teachers discloses only what the caller's explicit grants permit.
//   D3B_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/d3b-admin-teacher-list-pg/run.cjs
// Real server.js on a fresh *_preview database plus a fresh Organisation OS database (howdi_org.howdi_org_tenants with one active
// tenant) so organisation-scoped grants are validated for real. Synthetic staff, teachers and secrets only.
// Covers: per-permission field disclosure and contact masking (reviewer / KYC / finance / PII / teacher-review grants), tenant
// isolation (an organisation-scoped learn.read grant naming its own organisation), no grant, legacy shared session, error-message
// sanitisation, and preservation of the legitimate review workflow on a listed teacher.
'use strict';
const { Pool } = require('pg'); const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path');
const base0 = process.env.D3B_PG_URL; if (!base0) { console.error('D3B_PG_URL required (superuser on a loopback dev server)'); process.exit(2); }
const withDb = (n) => { const u = new URL(base0); u.pathname = '/' + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) { pass++; console.log('ok  ', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SECRET = { kyc: 'KYC-REF-SECRET-' + crypto.randomBytes(3).toString('hex'), pay: 'PAY-REF-SECRET-' + crypto.randomBytes(3).toString('hex'), note: 'STAFF-NOTE-SECRET', approver: 'approver-staff-secret' };
const EMAIL = 'teacher.one.private@example.test', PHONE = '9123456789';

(async () => {
  const admin = new Pool({ connectionString: withDb('postgres') });
  const tag = `${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
  const db = `howdi_d3b_${tag}_preview`, orgDb = `howdi_d3b_org_${tag}`;
  await admin.query(`CREATE DATABASE "${db}"`); await admin.query(`CREATE DATABASE "${orgDb}"`);
  const pool = new Pool({ connectionString: withDb(db) }); const orgPool = new Pool({ connectionString: withDb(orgDb) });
  await orgPool.query(`CREATE SCHEMA howdi_org; CREATE TABLE howdi_org.howdi_org_tenants(id BIGINT PRIMARY KEY, status TEXT NOT NULL); INSERT INTO howdi_org.howdi_org_tenants VALUES (7001,'active')`);
  const port = await freePort(); const base = 'http://127.0.0.1:' + port; let log = '';
  const AU = 'd3b-shared-admin', AP = 'd3b-pw-' + crypto.randomBytes(6).toString('hex');
  const srv = spawn(process.execPath, [path.join(__dirname, '../../server.js')], { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: withDb(db), HOWDI_ORG_DATABASE_URL: withDb(orgDb), PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'development', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, HOWDI_CONNECT_REF_SECRET: 'd3b-ref' }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let up = false; for (let i = 0; i < 150 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(3000); up = true; break; } } catch { } }
  t('server up', up, log.slice(-600));
  const call = async (m, p, { tok, body } = {}) => { const h = { 'content-type': 'application/json' }; if (tok) h['x-howdi-admin-token'] = tok; const r = await fetch(base + p, { method: m, headers: h, body: m === 'GET' ? undefined : JSON.stringify(body || {}) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text }; };
  // ---- identities (direct rows: the staff onboarding flow is covered by adm-staff-pg) ----
  let n = 0;
  const staff = async (role, grants) => {
    n++; const id = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES($1,$2,$3,$4,'active',NOW()) RETURNING id`, [`STF-D3B${n}`, `d3b-staff-${n}@example.test`, `D3B ${role} ${n}`, role])).rows[0].id;
    for (const [action, org] of grants) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,$3,TRUE)`, [id, action, org]);
    const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex');
    await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active,staff_id,auth_method,mfa_verified_at) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE,$3,'staff',NOW())`, [`staff:STF-D3B${n}`, sha(raw), id]);
    return raw;
  };
  const shared = async () => { const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex'); await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE)`, [AU, sha(raw)]); return raw; };
  try {
    const u1 = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES('Teacher One',$1,$2,'x','HWD-D3B-0001','MST-D3B-0001') RETURNING id`, [EMAIL, PHONE])).rows[0].id;
    const tp1 = (await pool.query(`INSERT INTO learning_teacher_profiles(user_id,display_name,application_status,kyc_status,kyc_reference,payout_status,payout_method,payout_reference,admin_note,approved_by,demo_video_url)
      VALUES($1,'Teacher One','SUBMITTED','PENDING',$2,'PENDING','BANK_REFERENCE',$3,$4,$5,$6) RETURNING id`, [u1, SECRET.kyc, SECRET.pay, SECRET.note, SECRET.approver, `teacher-demo:${u1}_1700000000000.mp4`])).rows[0].id;
    const L = '/api/admin/learn-earn/teachers';
    const REV = await staff('reviewer', [['learn.read', null], ['users.read.masked', null]]);
    const KYC = await staff('operations', [['learn.read', null], ['learn.teacher.kyc', null]]);
    const FIN = await staff('finance', [['learn.read', null], ['finance.read', null]]);
    const PII = await staff('super_admin', [['learn.read', null], ['users.read.pii', null]]);
    const RVW = await staff('operations', [['learn.read', null], ['learn.teacher.review', null]]);
    const ORG = await staff('reviewer', [['learn.read', 7001]]);
    const NONE = await staff('support', [['users.read.masked', null]]);
    const SH = await shared();
    const row = (r) => (r.json && Array.isArray(r.json.teachers) ? r.json.teachers.find((x) => x.display_name === 'Teacher One') : null);
    const has = (r, s) => r.text.includes(s);
    const masked = (x) => x && x.email !== EMAIL && x.phone !== PHONE && /\*\*\*@/.test(String(x.email || '')) && /^\D*\d{4}$/.test(String(x.phone || '').replace(/\s/g, ''));

    // ---- restricted reviewer (learn.read + users.read.masked only) ----
    const rv = await call('GET', L, { tok: REV });
    t('reviewer: list answers 200', rv.status === 200, rv.text.slice(0, 200));
    t('reviewer: no KYC reference, payout method/reference, staff note, approver or demo file reference', !has(rv, SECRET.kyc) && !has(rv, SECRET.pay) && !has(rv, SECRET.note) && !has(rv, SECRET.approver) && !has(rv, 'teacher-demo:') && !has(rv, 'BANK_REFERENCE'));
    t('reviewer: no howdi_id, master_id or identity_uuid', !has(rv, 'HWD-D3B-0001') && !has(rv, 'MST-D3B-0001') && !/identity_uuid/.test(rv.text));
    t('reviewer: contact is masked (no raw email or phone)', !has(rv, EMAIL) && !has(rv, PHONE) && masked(row(rv)), row(rv) && { email: row(rv).email, phone: row(rv).phone });
    const r1 = row(rv);
    t('reviewer: operational fields kept (id for actions, name, statuses, counts, summary)', r1 && /^[0-9a-f-]{36}$/.test(String(r1.id)) && r1.display_name === 'Teacher One' && r1.application_status === 'SUBMITTED' && r1.kyc_status === 'PENDING' && r1.payout_status === 'PENDING' && r1.has_demo_video === true && r1.assigned_courses !== undefined && rv.json.summary && typeof rv.json.summary.total === 'number', r1);
    // ---- separate authority per sensitive class ----
    const kv = await call('GET', L, { tok: KYC });
    t('KYC grant: sees the KYC reference', has(kv, SECRET.kyc));
    t('KYC grant: still no payout reference, staff note or raw contact', !has(kv, SECRET.pay) && !has(kv, SECRET.note) && !has(kv, EMAIL) && !has(kv, PHONE));
    const fv = await call('GET', L, { tok: FIN });
    t('finance.read grant: sees payout method and reference', has(fv, SECRET.pay) && has(fv, 'BANK_REFERENCE'));
    t('finance.read grant: no KYC reference, staff note or raw contact', !has(fv, SECRET.kyc) && !has(fv, SECRET.note) && !has(fv, EMAIL));
    const pv = await call('GET', L, { tok: PII });
    t('users.read.pii grant: sees unmasked contact and HOWDI id', has(pv, EMAIL) && has(pv, PHONE) && has(pv, 'HWD-D3B-0001'));
    t('users.read.pii grant: no KYC/payout reference or staff note', !has(pv, SECRET.kyc) && !has(pv, SECRET.pay) && !has(pv, SECRET.note));
    const wv = await call('GET', L, { tok: RVW });
    t('learn.teacher.review grant: sees staff note, approver and demo reference', has(wv, SECRET.note) && has(wv, SECRET.approver) && has(wv, 'teacher-demo:'));
    t('learn.teacher.review grant: no KYC/payout reference or raw contact', !has(wv, SECRET.kyc) && !has(wv, SECRET.pay) && !has(wv, EMAIL));
    // ---- tenant isolation ----
    const ov = await call('GET', L + '?organization_id=7001', { tok: ORG });
    t('organisation-scoped learn.read naming its own organisation cannot read the platform-wide teacher list', ov.status === 403 && !has(ov, 'Teacher One'), { status: ov.status, body: ov.text.slice(0, 160) });
    const ov2 = await call('GET', L, { tok: ORG });
    t('organisation-scoped learn.read without an organisation is refused', ov2.status === 403);
    t('staff without learn.read is refused', (await call('GET', L, { tok: NONE })).status === 403);
    t('anonymous is refused', (await call('GET', L)).status === 401);
    // ---- legacy shared session: denied (Q-010-REV1-R1 C) — an individual staff session is required for the teacher directory ----
    // routeGate records its refusals in howdi_staff_audit (admin-staff.cjs audit()), with the path and denial code in metadata
    const auditCount = async () => (await pool.query(`SELECT COUNT(*)::int n FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED' AND metadata->>'path' LIKE '/api/admin/learn-earn/teachers%' AND metadata->>'code'='SHARED_IDENTITY_NOT_AUTHORISED'`)).rows[0].n;
    const deniedBefore = await auditCount();
    const sv = await call('GET', L, { tok: SH });
    t('legacy shared session: teacher list is refused (403)', sv.status === 403, sv.text.slice(0, 200));
    t('legacy shared session: refusal discloses no teacher data', !has(sv, 'Teacher One') && !has(sv, EMAIL) && !has(sv, SECRET.kyc) && !has(sv, SECRET.pay) && !has(sv, SECRET.note));
    t('legacy shared session: the refusal itself is audited (one new ROUTE_POLICY_DENIED row)', (await auditCount()) === deniedBefore + 1, { before: deniedBefore });
    for (const a of ['review', 'approve', 'changes-required', 'reject', 'suspend']) {
      const before = (await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE id=$1`, [tp1])).rows[0].application_status;
      const r = await call('POST', `${L}/${tp1}/${a}`, { tok: SH, body: { note: 'shared-session attempt' } });
      const after = (await pool.query(`SELECT application_status FROM learning_teacher_profiles WHERE id=$1`, [tp1])).rows[0].application_status;
      t(`legacy shared session: teacher ${a} POST is refused (403) and changes nothing`, r.status === 403 && before === after, { status: r.status, before, after });
    }
    // ---- legitimate workflow preserved: a reviewer with the review grant acts on a listed teacher id ----
    const act = await call('POST', `${L}/${r1 ? r1.id : tp1}/review`, { tok: RVW, body: { note: 'checking documents' } });
    t('review action on a listed teacher still works for the teacher-review grant', act.status === 200, act.text.slice(0, 200));
    // ---- error-message sanitisation ----
    await pool.query(`ALTER TABLE learning_teacher_course_assignments RENAME TO learning_teacher_course_assignments_d3b_off`);
    const ev = await call('GET', L, { tok: PII });
    await pool.query(`ALTER TABLE learning_teacher_course_assignments_d3b_off RENAME TO learning_teacher_course_assignments`);
    t('a database failure answers 500 without internal error detail', ev.status === 500 && !(ev.json && 'detail' in ev.json) && !/relation|does not exist|learning_teacher_course_assignments|syntax|column/i.test(ev.text), ev.text.slice(0, 200));
  } catch (e) { fail++; console.log('CRASH', String(e && e.stack || e).slice(0, 600)); }
  finally {
    srv.kill(); await sleep(500); await pool.end(); await orgPool.end();
    try { await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`); await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`); } catch { }
    await admin.end();
  }
  console.log(`d3b-admin-teacher-list: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
