'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { Pool } = require('pg');

(async () => {
  const port = 5331, base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), NODE_ENV: 'test', HOWDI_PREVIEW_SANDBOX: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stderr.on('data', d => { logs += d.toString(); });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) { await sleep(500); try { ready = (await fetch(base + '/api/health')).status === 200; } catch {} }
    if (!ready) throw new Error('SERVER_NOT_READY ' + logs.slice(-4000));
    const db = new Pool({ connectionString: process.env.DATABASE_URL });
    const json = { 'content-type': 'application/json' };
    const login = await fetch(base + '/api/admin/login', { method: 'POST', headers: json, body: JSON.stringify({ username: 'admin', password: 'admin' }) });
    assert.equal(login.status, 200);
    const loginBody = await login.json();
    const token = loginBody.token;
    assert.ok(token);
    const admin = { 'x-howdi-admin-token': token };
    const get = p => fetch(base + p, { headers: admin });
    assert.equal((await fetch(base + '/api/admin/users')).status, 401);
    assert.equal((await fetch(base + '/api/admin/users', { headers: { authorization: 'Bearer customer-token' } })).status, 401);
    for (const route of ['/api/admin/users?user_id=999&actor_id=999', '/api/admin/categories?user_id=999', '/api/admin/products?actor_id=999', '/api/admin/hpay/overview?admin_id=999']) {
      const response = await get(route);
      if (response.status !== 200) throw new Error('ADMIN_ROUTE_FAILED '+route+' '+response.status+' '+(await response.text()).slice(0,500));
    }
    const session = (await db.query("SELECT id FROM howdi_admin_sessions WHERE token_hash IS NOT NULL ORDER BY created_at DESC LIMIT 1")).rows[0];
    assert.ok(session);
    await db.query("UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='TEST' WHERE id=$1", [session.id]);
    assert.equal((await get('/api/admin/users')).status, 401);
    console.log(JSON.stringify({ ok: true, cases: 8, validAdmin: true, missingDenied: true, bearerDenied: true, selectorSpoofDenied: true, representativeRoutes: 4, revocationFailClosed: true, hpayActivation: false }));
    await db.end();
  } finally {
    child.kill('SIGTERM');
    await Promise.race([new Promise(r => child.once('exit', r)), new Promise(r => setTimeout(() => { child.kill('SIGKILL'); r(); }, 3000))]);
  }
})().catch(e => { console.error('PLATFORM_ADMIN_SCOPE_FAILED', e.stack || e.message); process.exit(1); });
