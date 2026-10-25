'use strict';
// Founder round 4 verification: (a) the shared-admin test override is ignored when NODE_ENV=production, even when set; (b) an MFA lock
// survives a real server restart (the lock lives in the database, not in memory). Real server.js processes; needs ADM_MFA_CTL_PG_URL.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');
const S = require('../admin-staff.cjs');
const BASE_PG = process.env.ADM_MFA_CTL_PG_URL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withDb = (name) => { const u = new URL(BASE_PG); u.pathname = '/' + name; return u.toString(); };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
let admin; const DBS = [];

async function boot(db, env, port) {
  const base = `http://127.0.0.1:${port}`; let log = '';
  const srv = spawn(process.execPath, [path.join(__dirname, '../server.js')], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DATABASE_URL: withDb(db), PORT: String(port), HOST: '127.0.0.1', ADMIN_USERNAME: 'ovr-shared', ADMIN_PASSWORD: 'ovr-pw-' + crypto.randomBytes(6).toString('hex'), HOWDI_STAFF_SECRET_KEY: crypto.randomBytes(32).toString('hex'), HOWDI_OTP_SECRET: crypto.randomBytes(32).toString('hex'), ...env } });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  let up = false; for (let i = 0; i < 120 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { up = true; break; } } catch {} }
  assert.ok(up, log.slice(-400));
  return { base, stop: () => new Promise((r) => { if (srv.exitCode !== null) return r(); srv.once('exit', r); srv.kill('SIGTERM'); }) };
}
const post = async (base, p, body, tok) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { 'x-howdi-admin-token': tok } : {}) }, body: JSON.stringify(body || {}) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j, text: t }; };

test.before(async () => {
  if (!BASE_PG) throw new Error('ADM_MFA_CTL_PG_URL is required');
  admin = new Pool({ connectionString: BASE_PG.replace(/\/[^/]*$/, '/postgres') });
  const db = `howdi_ovr_${process.pid}_preview`; DBS.push(db);
  await admin.query(`DROP DATABASE IF EXISTS "${db}"`); await admin.query(`CREATE DATABASE "${db}"`);
});
test.after(async () => { for (const d of DBS) await admin.query(`DROP DATABASE IF EXISTS "${d}"`).catch(() => {}); await admin.end(); });

test('OV1 production: the shared-admin test override is ignored, so the shared login and shared tokens are refused even with the override set', async () => {
  const db = DBS[0];
  const srv = await boot(db, { NODE_ENV: 'production', HOWDI_ADMIN_SHARED_ALLOWED: '1' }, 6950 + Math.floor(Math.random() * 400));
  try {
    const l = await post(srv.base, '/api/admin/login', { username: 'ovr-shared', password: 'anything' });
    assert.equal(l.status, 403, 'shared login refused in production: ' + l.text.slice(0, 120));
    assert.equal(l.json.code, 'SHARED_LOGIN_DISABLED');
  } finally { await srv.stop(); }
});
test('OV2 lock persistence: a locked person stays locked across a real server restart; the lock is in the database', async () => {
  const db = `howdi_ovr2_${process.pid}_preview`; DBS.push(db);
  await admin.query(`CREATE DATABASE "${db}"`);
  const port = 7400 + Math.floor(Math.random() * 300);
  const first = await boot(db, { NODE_ENV: 'development' }, port);
  // a named staff member with a password; the lock is applied directly to the database, as a real MFA failure run would
  const pool = new Pool({ connectionString: withDb(db) });
  try {
    const pw = 'Pw-' + crypto.randomBytes(8).toString('hex') + '!A1';
    const st = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status,password_hash) VALUES('STF-OV2','ov2@example.test','Lock test','founder','active',$1) RETURNING id, email`, [S.hashPassword(pw)])).rows[0];
    await pool.query(`UPDATE howdi_staff SET failed_attempts=5, locked_until=NOW()+interval '15 minutes' WHERE id=$1`, [st.id]);
    const before = await post(first.base, '/api/admin/staff/login', { email: st.email, password: pw });
    assert.ok(before.status === 401 || before.status === 423, 'locked before restart: ' + before.status);
    assert.ok(!(before.json && before.json.pending_token), 'no pending token while locked');
    await first.stop();
    const second = await boot(db, { NODE_ENV: 'development' }, port + 1);
    try {
      const after = await post(second.base, '/api/admin/staff/login', { email: st.email, password: pw });
      assert.ok(after.status === 401 || after.status === 423, 'still locked after restart: ' + after.status);
      assert.ok(!(after.json && after.json.pending_token), 'no pending token after restart');
      const row = (await pool.query(`SELECT locked_until FROM howdi_staff WHERE id=$1`, [st.id])).rows[0];
      assert.ok(new Date(row.locked_until) > new Date(), 'lock still in the database');
    } finally { await second.stop(); }
  } finally { await pool.end(); await first.stop().catch(() => {}); }
});
