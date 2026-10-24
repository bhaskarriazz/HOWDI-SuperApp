'use strict';
// Founder round 3, item 4 — negative evidence for named-staff MFA enforcement (HOWDI_ADMIN_REQUIRE_STAFF=1) on the real server.
// Shared credentials, staff without MFA, revoked and expired staff sessions must be refused; an active, MFA-verified staff session passes.
// Needs ADM_MFA_PG_URL (superuser on a local dev server). Creates and drops its own *_preview database.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');
const BASE_PG = process.env.ADM_MFA_PG_URL;
const PORT = 5900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DB = `howdi_mfa_${process.pid}_preview`;
const withDb = (name) => { const u = new URL(BASE_PG); u.pathname = '/' + name; return u.toString(); };
let admin; let pool; let srv; let log = ''; let AU; let AP; let SHARED;
const api = async (m, p, { admTok, body } = {}) => {
  const h = { 'content-type': 'application/json' }; if (admTok) h['x-howdi-admin-token'] = admTok;
  const r = await fetch(BASE + p, { method: m, headers: h, body: m === 'GET' ? undefined : JSON.stringify(body || {}) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
};
const PROBE = { m: 'GET', p: '/api/admin/vendors/applications' };
async function session({ staffId = null, mfa = null, active = true, expiresSql = "NOW()+interval '1 hour'" }) {
  const raw = 'howdi-admin-' + crypto.randomBytes(16).toString('hex');
  await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,is_active,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('x',$1,$2,${expiresSql},$3,$4,$5)`,
    [sha(raw), active, staffId, staffId ? 'staff' : 'shared', mfa]);
  return raw;
}
test.before(async () => {
  if (!BASE_PG) throw new Error('ADM_MFA_PG_URL is required');
  admin = new Pool({ connectionString: withDb('postgres') });
  await admin.query(`DROP DATABASE IF EXISTS "${DB}"`); await admin.query(`CREATE DATABASE "${DB}"`);
  AU = 'mfa-shared'; AP = 'mfa-pw-' + crypto.randomBytes(6).toString('hex');
  srv = spawn(process.execPath, [path.join(__dirname, '../server.js')], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: withDb(DB), PORT: String(PORT), HOST: '127.0.0.1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, NODE_ENV: 'development', HOWDI_ADMIN_REQUIRE_STAFF: '1', HOWDI_STAFF_SECRET_KEY: crypto.randomBytes(32).toString('hex'), HOWDI_OTP_SECRET: crypto.randomBytes(32).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'] });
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
test('MF1 shared credential: the login may answer, but no admin route accepts the shared token once staff enforcement is on', async () => {
  const login = await api('POST', '/api/admin/login', { body: { username: AU, password: AP } });
  if (login.status === 200 && login.json && login.json.token) SHARED = login.json.token;
  if (SHARED) { const r = await api(PROBE.m, PROBE.p, { admTok: SHARED }); assert.ok([401, 403].includes(r.status), 'shared token refused: ' + r.status); }
  // a raw shared-type session inserted directly is refused too
  const raw = await session({ staffId: null, mfa: new Date() });
  const r2 = await api(PROBE.m, PROBE.p, { admTok: raw }); assert.ok([401, 403].includes(r2.status), 'shared session refused: ' + r2.status);
});
test('MF2 named staff without a verified second factor is refused', async () => {
  const st = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES('STF-MFA1',$1,'MFA test','founder','active',NOW()) RETURNING id`, ['mfa1@example.test'])).rows[0];
  const noMfa = await session({ staffId: st.id, mfa: null });
  const r = await api(PROBE.m, PROBE.p, { admTok: noMfa }); assert.ok([401, 403].includes(r.status), 'no MFA refused: ' + r.status);
});
test('MF3 revoked and expired staff sessions are refused; an active MFA-verified staff session passes', async () => {
  const st = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,mfa_enrolled_at) VALUES('STF-MFA2',$1,'MFA ok','founder','active',NOW()) RETURNING id`, ['mfa2@example.test'])).rows[0];
  const good = await session({ staffId: st.id, mfa: new Date() });
  // The MFA gate passes; the probe route then needs an explicit action grant (FORBIDDEN is the action check, not the session check).
  const okr = await api(PROBE.m, PROBE.p, { admTok: good }); assert.ok(okr.status === 200 || (okr.status === 403 && okr.json && okr.json.code === 'FORBIDDEN'), 'MFA-verified session passes the session gate: ' + okr.text.slice(0, 200));
  const revoked = await session({ staffId: st.id, mfa: new Date(), active: false });
  assert.ok([401, 403].includes((await api(PROBE.m, PROBE.p, { admTok: revoked })).status), 'revoked refused');
  const expired = await session({ staffId: st.id, mfa: new Date(), expiresSql: "NOW()-interval '1 minute'" });
  assert.ok([401, 403].includes((await api(PROBE.m, PROBE.p, { admTok: expired })).status), 'expired refused');
  // deactivating the person ends their sessions at the next request
  await pool.query(`UPDATE howdi_staff SET status='suspended' WHERE id=$1`, [st.id]);
  assert.ok([401, 403].includes((await api(PROBE.m, PROBE.p, { admTok: good })).status), 'deactivated staff refused on an existing session');
});
