#!/usr/bin/env node
// Q-010-REV3-R1: two Admin authorization boundaries, end to end over HTTP (real server.js, real dispatcher, real SQL).
//   P1-01  every spelling of the teacher payout-status route the handler accepts (READY / HOLD, any letter case, trailing
//          slash, upper-case id) gets the restrictive money decision: legacy shared sessions and insufficiently privileged
//          staff (learn.manage, learn.teacher.kyc, learn.teacher.review, finance.read) are refused, audited, with a sanitized
//          body and NO database mutation. Ambiguous / encoded variants are refused safely. No HPay, no funds, no payouts.
//   P1-02  central Q-004 shared-session allowlist: a legacy shared session may only GET /api/admin/staff/me,
//          GET /api/admin/categories and POST /api/admin/staff/logout (its own session). Every other Admin route (and every
//          variant spelling of the three) is refused centrally, including handlers that resolve the admin session
//          themselves. Individual staff sessions keep their scoped permissions.
//   Q010R3_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/q010-rev3-admin-boundary-pg/run.cjs
// Synthetic teacher, staff and credentials only.
'use strict';
const { Pool } = require('pg'); const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path');
const base0 = process.env.Q010R3_PG_URL; if (!base0) { console.error('Q010R3_PG_URL required (superuser on a loopback dev server)'); process.exit(2); }
const withDb = (n) => { const u = new URL(base0); u.pathname = '/' + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) { pass++; console.log('ok  ', n); } else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); } };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const policy = require('../../admin-route-policy.cjs');

(async () => {
  // ---- classifier (unit level, same module the dispatcher uses) ----
  const TID = '3e78346e-2872-47fb-b13f-fd687ca6e862';
  for (const p of [`/api/admin/learn-earn/teachers/${TID}/payout/ready`, `/api/admin/learn-earn/teachers/${TID}/PAYOUT/ready`, `/api/admin/learn-earn/teachers/${TID}/Payout/HOLD/`, `/api/admin/learn-earn/teachers/${TID.toUpperCase()}/payout/hold`]) {
    const c = policy.classify('POST', p); t(`classifier: POST ${p.replace(TID, ':id').replace(TID.toUpperCase(), ':ID')} → money`, c.kind === 'money', c);
  }

  const admin = new Pool({ connectionString: withDb('postgres') });
  const tag = `${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
  const db = `howdi_q010r3_${tag}_preview`, orgDb = `howdi_q010r3_org_${tag}`;
  await admin.query(`CREATE DATABASE "${db}"`); await admin.query(`CREATE DATABASE "${orgDb}"`);
  const pool = new Pool({ connectionString: withDb(db) }); const orgPool = new Pool({ connectionString: withDb(orgDb) });
  await orgPool.query(`CREATE SCHEMA howdi_org; CREATE TABLE howdi_org.howdi_org_tenants(id BIGINT PRIMARY KEY, status TEXT NOT NULL); INSERT INTO howdi_org.howdi_org_tenants VALUES (7001,'active')`);
  const port = await freePort(); const base = 'http://127.0.0.1:' + port; let log = '';
  const AU = 'q010r3-shared-admin', AP = 'q010r3-pw-' + crypto.randomBytes(6).toString('hex');
  const srv = spawn(process.execPath, [path.join(__dirname, '../../server.js')], { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: withDb(db), HOWDI_ORG_DATABASE_URL: withDb(orgDb), PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'development', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let up = false; for (let i = 0; i < 150 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(3000); up = true; break; } } catch { } }
  t('server up', up, log.slice(-600));
  // raw HTTP so the exact path spelling reaches the server unmodified (fetch would normalise some variants)
  const http = require('node:http');
  const call = (m, p, { tok, body } = {}) => new Promise((ok) => {
    const data = m === 'GET' || m === 'HEAD' ? null : JSON.stringify(body || {});
    const h = { 'content-type': 'application/json' }; if (tok) h['x-howdi-admin-token'] = tok; if (data) h['content-length'] = Buffer.byteLength(data);
    const r = http.request({ host: '127.0.0.1', port, method: m, path: p, headers: h }, (res) => { let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { } ok({ status: res.statusCode, json, text }); }); });
    r.on('error', (e) => ok({ status: 0, json: null, text: String(e) })); if (data) r.write(data); r.end();
  });
  let n = 0;
  const staff = async (role, grants) => {
    n++; const code = `STF-R3${n}`;
    const id = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES($1,$2,$3,$4,'active',NOW()) RETURNING id`, [code, `r3-staff-${n}@example.test`, `R3 ${role} ${n}`, role])).rows[0].id;
    for (const [action, org] of grants) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,$3,TRUE)`, [id, action, org]);
    const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex');
    const sid = (await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active,staff_id,auth_method,mfa_verified_at) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE,$3,'staff',NOW()) RETURNING id`, [`staff:${code}`, sha(raw), id])).rows[0].id;
    return { raw, id: sid, code };
  };
  const shared = async () => { const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex'); const id = (await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,is_active) VALUES($1,$2,NOW()+INTERVAL '1 hour',TRUE) RETURNING id`, [AU, sha(raw)])).rows[0].id; return { raw, id }; };
  // content fingerprint (md5 of every row) of every table except the session / audit tables a denied request is expected to touch
  const EXPECTED_WRITES = ['howdi_admin_sessions', 'howdi_staff_audit', 'howdi_admin_security_audit'];
  const fingerprint = async () => {
    const tabs = (await pool.query(`SELECT table_schema, table_name FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema') AND NOT (table_name = ANY($1)) ORDER BY 1,2`, [EXPECTED_WRITES])).rows;
    const out = {};
    for (const { table_schema: sc, table_name: tn } of tabs) { const q = `"${sc.replace(/"/g, '""')}"."${tn.replace(/"/g, '""')}"`; out[`${sc}.${tn}`] = (await pool.query(`SELECT md5(COALESCE(string_agg(x::text, '|' ORDER BY x::text), '')) h FROM ${q} x`)).rows[0].h; }
    return out;
  };
  const diff = (a, b) => Object.keys(b).filter((k) => (a[k] || 0) !== b[k]);
  try {
    const u = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES('Teacher P','tp@example.test','9000000088','x','HWD-R3P1','MST-R3P1') RETURNING id`)).rows[0].id;
    const tp = (await pool.query(`INSERT INTO learning_teacher_profiles(user_id,display_name,application_status,kyc_status,payout_status) VALUES($1,'Teacher P','SUBMITTED','PENDING','PENDING') RETURNING id`, [u])).rows[0].id;
    const row = async () => JSON.stringify((await pool.query(`SELECT * FROM learning_teacher_profiles WHERE id=$1`, [tp])).rows[0]);
    const events = async () => Number((await pool.query(`SELECT COUNT(*)::int c FROM learning_teacher_verification_events WHERE teacher_profile_id=$1`, [tp])).rows[0].c);
    const audits = async () => Number((await pool.query(`SELECT COUNT(*)::int c FROM howdi_staff_audit WHERE action='ROUTE_POLICY_DENIED'`)).rows[0].c);
    const SH = await shared();
    const MANAGE = await staff('operations', [['learn.read', null], ['learn.manage', null]]);
    const KYC = await staff('operations', [['learn.teacher.kyc', null]]);
    const REV = await staff('operations', [['learn.teacher.review', null]]);
    const FIN = await staff('finance', [['finance.read', null]]);
    const CAT = await staff('operations', [['catalog.read', null]]);
    const USR = await staff('support', [['users.read.masked', null]]);
    const sanitized = (r) => !/Teacher P|tp@example|HWD-R3P1|payout_status|kyc_status|"detail"|stack|at \w+ \(/.test(r.text);

    // ================= P1-01 payout status: every accepted spelling, every insufficient session =================
    const T = `/api/admin/learn-earn/teachers/${tp}`, TU = `/api/admin/learn-earn/teachers/${String(tp).toUpperCase()}`;
    const variants = [];
    for (const a of ['ready', 'hold']) {
      const A = a.toUpperCase(), Ac = a[0].toUpperCase() + a.slice(1);
      variants.push(`${T}/payout/${a}`, `${T}/PAYOUT/${A}`, `${T}/Payout/${Ac}`, `${T}/payout/${a}/`, `${T}/PaYoUt/${Ac}/`, `${TU}/payout/${a}`, `${TU}/PAYOUT/${A}/`);
    }
    const fp0 = await fingerprint();
    for (const [who, tok] of [['shared session', SH.raw], ['staff learn.manage', MANAGE.raw], ['staff learn.teacher.kyc', KYC.raw], ['staff learn.teacher.review', REV.raw], ['staff finance.read', FIN.raw]]) {
      for (const p of variants) {
        const r0 = await row(), e0 = await events(), a0 = await audits();
        const r = await call('POST', p, { tok, body: { note: 'synthetic', actor: 'EVIL' } });
        const okCode = r.status === 403 && r.json && ['MONEY_DISABLED', 'SHARED_IDENTITY_NOT_AUTHORISED'].includes(r.json.code);
        t(`P1-01 ${who} POST ${p.replace(T, ':id').replace(TU, ':ID')} → 403 (money/shared), no teacher update, no event, audited, sanitized`,
          okCode && (await row()) === r0 && (await events()) === e0 && (await audits()) === a0 + 1 && sanitized(r), { s: r.status, b: r.text.slice(0, 140) });
      }
    }
    // ambiguous / encoded spellings: refused safely (never reaches the handler)
    for (const p of [`${T}//payout/ready`, `${T}/payout%2Fready`, `${T}/%70ayout/ready`, `${T}/payout/ready%00`, `${T}/payout/%2e/ready`, `${T}/payout\\ready`]) {
      for (const [who, tok] of [['shared session', SH.raw], ['staff learn.manage', MANAGE.raw]]) {
        const r0 = await row(), e0 = await events();
        const r = await call('POST', p, { tok, body: {} });
        t(`P1-01 ${who} ambiguous ${p.replace(T, ':id')} → refused (400/403/404), no mutation, sanitized`, [400, 403, 404].includes(r.status) && (await row()) === r0 && (await events()) === e0 && sanitized(r), { s: r.status, b: r.text.slice(0, 140) });
      }
    }
    const fp1 = await fingerprint();
    t('P1-01 denied payout requests changed no other table (row-content hash of every table, excluding session/audit tables)', diff(fp0, fp1).length === 0, diff(fp0, fp1));
    t('P1-01 payout_status still PENDING; no PAYOUT_* event exists', JSON.parse(await row()).payout_status === 'PENDING' && Number((await pool.query(`SELECT COUNT(*)::int c FROM learning_teacher_verification_events WHERE event_type LIKE 'PAYOUT_%'`)).rows[0].c) === 0);

    // ================= P1-02 central shared-session allowlist =================
    {
      const me = await call('GET', '/api/admin/staff/me', { tok: SH.raw });
      t('P1-02 allowed: shared GET /api/admin/staff/me → 200 identity shared', me.status === 200 && me.json && me.json.identity && me.json.identity.type === 'shared', { s: me.status, b: me.text.slice(0, 120) });
      const cats = await call('GET', '/api/admin/categories', { tok: SH.raw });
      t('P1-02 allowed: shared GET /api/admin/categories → 200', cats.status === 200, { s: cats.status, b: cats.text.slice(0, 120) });
    }
    const MATRIX = [
      // 1 money / payout
      ['GET', '/api/admin/payments'], ['POST', '/api/admin/hpay/adjustments/1/approve'], ['GET', `${T}/payout/ready`],
      // 2 Learn & Earn teacher compliance and generic learn-earn
      ['POST', `${T}/kyc/verify`], ['POST', `${T}/suspend`], ['GET', '/api/admin/learn-earn/teachers'], ['GET', '/api/admin/learn-earn/courses'], ['POST', '/api/admin/learn-earn/courses'],
      // 3 users
      ['GET', '/api/admin/users'], ['POST', '/api/admin/users/1/status'],
      // 4 catalogue writes and other catalogue reads
      ['POST', '/api/admin/categories'], ['PUT', '/api/admin/categories/1'], ['DELETE', '/api/admin/categories/1'], ['GET', '/api/admin/products'], ['GET', '/api/admin/subcategories'],
      // 5 vendors / orders
      ['GET', '/api/admin/vendors/applications'], ['POST', '/api/admin/vendors/applications/1/approve'], ['GET', '/api/admin/orders'],
      // 6 Works / v8
      ['GET', '/api/admin/works/applications'], ['GET', '/api/admin/v8/roles'], ['GET', '/api/admin/v8/works/workers'],
      // 7 Vibes admin
      ['GET', '/api/v1/vibes/admin/dashboard'], ['POST', '/api/v1/vibes/admin/commerce/flash-drop'],
      // connect / moderation / platform / staff management / unclassified
      ['GET', '/api/admin/connect/home/config'], ['POST', '/api/admin/connect/home/quotes'], ['GET', '/api/admin/v165c/audit'], ['GET', '/api/admin/authz/whoami'],
      ['GET', '/api/admin/staff'], ['POST', '/api/admin/staff'], ['POST', '/api/admin/staff/me/recovery-codes'], ['GET', '/api/admin/zz-unknown-route'],
      // spelling / method variants of the three allowed operations
      ['GET', '/api/admin/staff/me/'], ['GET', '/api/admin/Staff/me'], ['GET', '/api/admin/STAFF/ME'], ['GET', '/api/admin/categories/'], ['GET', '/api/admin/Categories'],
      ['HEAD', '/api/admin/categories'], ['GET', '/api/admin//categories'], ['GET', '/api/admin/categories%2F'], ['GET', '/api/admin/%63ategories'], ['GET', '/api/admin/categories/1'],
      ['GET', '/api/admin/staff/logout'], ['POST', '/api/admin/staff/logout/'], ['POST', '/api/admin/STAFF/logout'], ['POST', '/api/admin/staff/me'],
    ];
    // handlers that resolve the admin session themselves (outside the /api/admin dispatcher): must not accept the shared session either
    const SELF_RESOLVING = [['GET', '/api/shop/v162d/admin/queues'], ['POST', '/api/shop/v162c/products/1/moderation'], ['GET', '/api/works/db-health'], ['GET', '/api/security/v166c/role-policy']];
    const fp2 = await fingerprint();
    for (const [m, p] of MATRIX) {
      const a0 = await audits();
      const r = await call(m, p, { tok: SH.raw, body: { name: 'synthetic', status: 'x' } });
      const code = r.json && r.json.code;
      t(`P1-02 shared ${m} ${p.replace(String(tp), ':id')} → denied centrally (403 SHARED_IDENTITY_NOT_AUTHORISED or 400 BAD_PATH; HEAD 403), audited`,
        (m === 'HEAD' ? r.status === 403 : (r.status === 403 && code === 'SHARED_IDENTITY_NOT_AUTHORISED') || (r.status === 400 && code === 'BAD_PATH')) && (await audits()) === a0 + 1 && !/"detail"/.test(r.text), { s: r.status, b: r.text.slice(0, 140) });
    }
    for (const [m, p] of SELF_RESOLVING) {
      const r = await call(m, p, { tok: SH.raw, body: {} });
      t(`P1-02 shared ${m} ${p} (handler resolves the session itself) → not accepted (401/403/410)`, [401, 403, 410].includes(r.status), { s: r.status, b: r.text.slice(0, 140) });
    }
    const fp3 = await fingerprint();
    t('P1-02 the denied shared-session matrix changed no table (excluding session/audit tables)', diff(fp2, fp3).length === 0, diff(fp2, fp3));
    t('P1-02 the shared session is still active after the logout-variant probes', (await pool.query(`SELECT is_active FROM howdi_admin_sessions WHERE id=$1`, [SH.id])).rows[0].is_active === true);
    {
      const SH2 = await shared();
      const out = await call('POST', '/api/admin/staff/logout', { tok: SH2.raw });
      const st = (await pool.query(`SELECT id,is_active FROM howdi_admin_sessions WHERE id IN ($1,$2)`, [SH.id, SH2.id])).rows;
      t('P1-02 allowed: shared self-session logout → 200, ends only its own session', out.status === 200 && st.find((x) => x.id === SH2.id).is_active === false && st.find((x) => x.id === SH.id).is_active === true, { s: out.status, st });
      t('P1-02 the logged-out shared token no longer works', (await call('GET', '/api/admin/staff/me', { tok: SH2.raw })).status === 401);
    }
    // ================= individual staff workflows preserved (scoped permissions intact) =================
    {
      let r = await call('GET', '/api/admin/staff/me', { tok: CAT.raw }); t('staff GET /api/admin/staff/me → 200 identity staff', r.status === 200 && r.json.identity.type === 'staff' && r.json.identity.staff_code === CAT.code, { s: r.status });
      r = await call('GET', '/api/admin/categories', { tok: CAT.raw }); t('staff with catalog.read GET /api/admin/categories → 200', r.status === 200, { s: r.status });
      r = await call('GET', '/api/admin/categories/', { tok: CAT.raw }); t('staff with catalog.read GET /api/admin/categories/ (trailing slash) → passes authorization (not 401/403; the handler itself does not route the slash)', ![401, 403].includes(r.status), { s: r.status });
      r = await call('GET', '/api/admin/categories', { tok: USR.raw }); t('staff without catalog.read GET /api/admin/categories → 403 FORBIDDEN (scope preserved)', r.status === 403 && r.json.code === 'FORBIDDEN', { s: r.status });
      r = await call('GET', '/api/admin/users', { tok: USR.raw }); t('staff with users.read.masked GET /api/admin/users → 200', r.status === 200, { s: r.status, b: r.text.slice(0, 120) });
      r = await call('GET', '/api/admin/learn-earn/courses', { tok: MANAGE.raw }); t('staff with learn.read GET /api/admin/learn-earn/courses → 200', r.status === 200, { s: r.status, b: r.text.slice(0, 120) });
      r = await call('GET', '/api/admin/learn-earn/teachers', { tok: MANAGE.raw }); t('staff with learn.read GET teacher list → 200', r.status === 200, { s: r.status });
      r = await call('POST', `${T}/KYC/Verify`, { tok: KYC.raw, body: { note: 'ok' } }); t('staff with learn.teacher.kyc: KYC verify (case variant) → 200 (non-financial workflow preserved)', r.status === 200 && JSON.parse(await row()).kyc_status === 'VERIFIED', { s: r.status, b: r.text.slice(0, 140) });
      r = await call('POST', `${T}/review`, { tok: REV.raw, body: { note: 'ok' } }); t('staff with learn.teacher.review: review → 200', r.status === 200 && JSON.parse(await row()).application_status === 'UNDER_REVIEW', { s: r.status, b: r.text.slice(0, 140) });
      t('payout_status unchanged by the non-financial workflow', JSON.parse(await row()).payout_status === 'PENDING');
      const S9 = await staff('support', []); r = await call('POST', '/api/admin/staff/logout', { tok: S9.raw });
      t('staff self-session logout → 200 and session ended', r.status === 200 && (await pool.query(`SELECT is_active FROM howdi_admin_sessions WHERE id=$1`, [S9.id])).rows[0].is_active === false, { s: r.status });
    }
    t('no unhandled TypeError/ReferenceError in the server log', !/TypeError|ReferenceError/.test(log), log.split('\n').filter((l) => /TypeError|ReferenceError/.test(l)).slice(0, 2));
  } catch (e) { fail++; console.log('CRASH', String(e && e.stack || e).slice(0, 600)); }
  finally {
    srv.kill(); await sleep(500); await pool.end(); await orgPool.end();
    try { await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`); await admin.query(`DROP DATABASE IF EXISTS "${orgDb}" WITH (FORCE)`); } catch { }
    await admin.end();
  }
  console.log(`q010-rev3-admin-boundary: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
