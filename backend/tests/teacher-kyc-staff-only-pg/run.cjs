#!/usr/bin/env node
// Q-010-REV2-R1 C: teacher KYC verify / fail (and the teacher list and the five review actions) need an AUTHORISED INDIVIDUAL
// STAFF session. The legacy shared Admin session is refused, including on case-variant paths, while the approved Q-004
// shared-session allowlist (GET /api/admin/staff/me, GET /api/admin/categories, self-session logout) keeps working.
//   TKYC_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/teacher-kyc-staff-only-pg/run.cjs
// Real server.js over HTTP (the authenticated /api/admin dispatcher + routeGate + handler) on a fresh *_preview database and a
// fresh Organisation OS database with one active tenant. Synthetic staff, teacher and credentials only.
'use strict';
const { Pool } = require('pg'); const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path');
const base0 = process.env.TKYC_PG_URL; if (!base0) { console.error('TKYC_PG_URL required (superuser on a loopback dev server)'); process.exit(2); }
const withDb = (n) => { const u = new URL(base0); u.pathname = '/' + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) { pass++; console.log('ok  ', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); } };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

(async () => {
  const admin = new Pool({ connectionString: withDb('postgres') });
  const tag = `${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
  const db = `howdi_tkyc_${tag}_preview`, orgDb = `howdi_tkyc_org_${tag}`;
  await admin.query(`CREATE DATABASE "${db}"`); await admin.query(`CREATE DATABASE "${orgDb}"`);
  const pool = new Pool({ connectionString: withDb(db) }); const orgPool = new Pool({ connectionString: withDb(orgDb) });
  await orgPool.query(`CREATE SCHEMA howdi_org; CREATE TABLE howdi_org.howdi_org_tenants(id BIGINT PRIMARY KEY, status TEXT NOT NULL); INSERT INTO howdi_org.howdi_org_tenants VALUES (7001,'active')`);
  const port = await freePort(); const base = 'http://127.0.0.1:' + port; let log = '';
  const AU = 'tkyc-shared-admin', AP = 'tkyc-pw-' + crypto.randomBytes(6).toString('hex');
  const srv = spawn(process.execPath, [path.join(__dirname, '../../server.js')], { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: withDb(db), HOWDI_ORG_DATABASE_URL: withDb(orgDb), PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'development', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let up = false; for (let i = 0; i < 150 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(3000); up = true; break; } } catch { } }
  t('server up', up, log.slice(-600));
  const call = async (m, p, { tok, body } = {}) => { const h = { 'content-type': 'application/json' }; if (tok) h['x-howdi-admin-token'] = tok; const r = await fetch(base + p, { method: m, headers: h, body: m === 'GET' ? undefined : JSON.stringify(body || {}) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text }; };
  let n = 0;
  const staff = async (role, grants) => {
    n++; const code = `STF-TKYC${n}`;
    const id = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES($1,$2,$3,$4,'active',NOW()) RETURNING id`, [code, `tkyc-staff-${n}@example.test`, `TKYC ${role} ${n}`, role])).rows[0].id;
    for (const [action, org] of grants) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,$3,TRUE)`, [id, action, org]);
    const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex');
    const sid = (await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active,staff_id,auth_method,mfa_verified_at) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE,$3,'staff',NOW()) RETURNING id`, [`staff:${code}`, sha(raw), id])).rows[0].id;
    return { raw, actor: `staff:${code}#${String(sid).replace(/-/g, '').slice(0, 8)}` };
  };
  const shared = async () => { const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex'); const id = (await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE) RETURNING id`, [AU, sha(raw)])).rows[0].id; return { raw, id }; };
  try {
    const u = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES('Teacher K','tk@example.test','9000000077','x','HWD-TKYC1','MST-TKYC1') RETURNING id`)).rows[0].id;
    const tp = (await pool.query(`INSERT INTO learning_teacher_profiles(user_id,display_name,application_status,kyc_status) VALUES($1,'Teacher K','SUBMITTED','PENDING') RETURNING id`, [u])).rows[0].id;
    const state = async () => (await pool.query(`SELECT kyc_status,application_status,payout_status FROM learning_teacher_profiles WHERE id=$1`, [tp])).rows[0];
    const events = async () => (await pool.query(`SELECT event_type,actor FROM learning_teacher_verification_events WHERE teacher_profile_id=$1 ORDER BY id`, [tp])).rows;
    const denials = async (like) => Number((await pool.query(`SELECT COUNT(*)::int c FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED' AND metadata->>'path' ILIKE $1 AND metadata->>'code'='SHARED_IDENTITY_NOT_AUTHORISED'`, [like])).rows[0].c);
    const SPOOF = { actor: 'EVIL-IMPERSONATED', actorId: '1', admin_username: 'root', performedBy: 'ceo', note: 'n' };
    const T = `/api/admin/learn-earn/teachers/${tp}`;
    const SH = await shared();

    // ---- 1. shared session: teacher KYC verify / fail refused, nothing changes, refusal audited ----
    for (const [label, p] of [['KYC verify', `${T}/kyc/verify`], ['KYC fail', `${T}/kyc/fail`], ['KYC verify (trailing slash)', `${T}/kyc/verify/`], ['KYC verify (case variant /KYC/Verify)', `${T}/KYC/Verify`], ['KYC fail (case variant /Kyc/FAIL)', `${T}/Kyc/FAIL`]]) {
      const s0 = await state(), e0 = (await events()).length, d0 = await denials('%/kyc/%');
      const r = await call('POST', p, { tok: SH.raw, body: SPOOF });
      t(`shared session ${label} → 403 SHARED_IDENTITY_NOT_AUTHORISED`, r.status === 403 && r.json && r.json.code === 'SHARED_IDENTITY_NOT_AUTHORISED', { s: r.status, b: r.text.slice(0, 160) });
      t(`shared session ${label}: KYC status and verification events unchanged`, JSON.stringify(await state()) === JSON.stringify(s0) && (await events()).length === e0);
      t(`shared session ${label}: refusal discloses no teacher data`, !/Teacher K|tk@example|HWD-TKYC|kyc_status/.test(r.text));
      t(`shared session ${label}: the refusal is audited (ROUTE_POLICY_DENIED, SHARED_IDENTITY_NOT_AUTHORISED)`, (await denials('%/kyc/%')) === d0 + 1);
    }
    // ---- 2. shared session: teacher list and the five review actions refused (re-asserted here, also case variants) ----
    {
      const r = await call('GET', '/api/admin/learn-earn/teachers', { tok: SH.raw });
      t('shared session teacher list → 403', r.status === 403 && r.json && r.json.code === 'SHARED_IDENTITY_NOT_AUTHORISED', { s: r.status });
      for (const a of ['review', 'approve', 'changes-required', 'reject', 'suspend', 'APPROVE', 'Suspend']) {
        const s0 = await state(), e0 = (await events()).length;
        const x = await call('POST', `${T}/${a}`, { tok: SH.raw, body: SPOOF });
        t(`shared session /${a} → 403, status and events unchanged`, x.status === 403 && x.json && x.json.code === 'SHARED_IDENTITY_NOT_AUTHORISED' && JSON.stringify(await state()) === JSON.stringify(s0) && (await events()).length === e0, { s: x.status, b: x.text.slice(0, 160) });
      }
    }
    // ---- 3. approved Q-004 shared-session allowlist still works ----
    {
      const me = await call('GET', '/api/admin/staff/me', { tok: SH.raw });
      t('allowlist: shared GET /api/admin/staff/me → 200 (identity shared)', me.status === 200 && me.json && me.json.identity && me.json.identity.type === 'shared', { s: me.status });
      const cats = await call('GET', '/api/admin/categories', { tok: SH.raw });
      t('allowlist: shared GET /api/admin/categories → 200', cats.status === 200, { s: cats.status, b: cats.text.slice(0, 120) });
      const SH2 = await shared();
      const out = await call('POST', '/api/admin/staff/logout', { tok: SH2.raw });
      const active = (await pool.query(`SELECT is_active FROM howdi_admin_sessions WHERE id=$1`, [SH2.id])).rows[0].is_active;
      t('allowlist: shared self-session logout → 200 and that session is ended', out.status === 200 && active === false, { s: out.status });
      t('allowlist: logout ended only its own session (the other shared session still answers staff/me)', (await call('GET', '/api/admin/staff/me', { tok: SH.raw })).status === 200);
    }
    // ---- 4. individual staff workflow preserved, least privilege and tenant isolation intact ----
    const NOG = await staff('reviewer', [['learn.read', null], ['learn.manage', null]]);
    const ORG = await staff('operations', [['learn.teacher.kyc', 7001]]);
    const ORGR = await staff('operations', [['learn.teacher.review', 7001]]);
    const K1 = await staff('operations', [['learn.teacher.kyc', null]]);
    const K2 = await staff('operations', [['learn.teacher.kyc', null]]);
    for (const [label, who, p, body] of [
      ['staff without learn.teacher.kyc (holds learn.manage)', NOG, `${T}/kyc/verify`, {}],
      ['staff without learn.teacher.kyc on a case-variant path', NOG, `${T}/KYC/verify`, {}],
      ['staff with an organisation-scoped learn.teacher.kyc grant', ORG, `${T}/kyc/verify`, {}],
      ['org-scoped grant naming its own organisation in the body', ORG, `${T}/kyc/verify`, { organization_id: 7001 }],
      ['org-scoped grant naming its own organisation in the query', ORG, `${T}/kyc/verify?organization_id=7001`, {}],
      ['staff without learn.teacher.review (holds learn.manage) on a case-variant review path', NOG, `${T}/Suspend`, {}],
      ['org-scoped learn.teacher.review grant naming its own organisation', ORGR, `${T}/suspend`, { organization_id: 7001 }],
    ]) {
      const s0 = await state(), e0 = (await events()).length;
      const r = await call('POST', p, { tok: who.raw, body });
      t(`${label} → 403 FORBIDDEN, nothing changes`, r.status === 403 && r.json && r.json.code === 'FORBIDDEN' && JSON.stringify(await state()) === JSON.stringify(s0) && (await events()).length === e0, { s: r.status, b: r.text.slice(0, 160) });
    }
    {
      let r = await call('POST', `${T}/kyc/verify`, { tok: K1.raw, body: SPOOF });
      let ev = await events(); let last = ev[ev.length - 1];
      t('individual staff with learn.teacher.kyc: verify → 200, KYC VERIFIED', r.status === 200 && (await state()).kyc_status === 'VERIFIED', { s: r.status, b: r.text.slice(0, 160) });
      t('verify audit actor is the staff session actor (spoofed body actor ignored)', last && last.event_type === 'KYC_VERIFY' && last.actor === K1.actor && !/EVIL|root|ceo/.test(JSON.stringify(ev)), last);
      r = await call('POST', `${T}/kyc/fail`, { tok: K2.raw, body: { actor: 'EVIL2', note: 'docs unclear' } });
      ev = await events(); last = ev[ev.length - 1];
      t('second individual staff: fail → 200, KYC FAILED, attributed to that staff session', r.status === 200 && (await state()).kyc_status === 'FAILED' && last.actor === K2.actor && K2.actor !== K1.actor, last);
    }
    t('no unhandled TypeError/ReferenceError in the server log', !/TypeError|ReferenceError/.test(log), log.split('\n').filter((l) => /TypeError|ReferenceError/.test(l)).slice(0, 2));
  } catch (e) { fail++; console.log('CRASH', String(e && e.stack || e).slice(0, 600)); }
  finally {
    srv.kill(); await sleep(500); await pool.end(); await orgPool.end();
    try { await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`); await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`); } catch { }
    await admin.end();
  }
  console.log(`teacher-kyc-staff-only: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
