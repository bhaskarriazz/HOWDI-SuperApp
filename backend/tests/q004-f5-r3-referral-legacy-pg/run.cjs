#!/usr/bin/env node
'use strict';

// Disposable-only legacy referral compatibility runner. It deliberately uses the
// approved local PG16 target and never drops anything except its own database.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const net = require('node:net');
const path = require('node:path');
const { Pool } = require('pg');
const { spawn } = require('node:child_process');

const rawUrl = process.env.SR02_PG_URL;
if (!rawUrl) throw new Error('SR02_PG_URL required');
const target = new URL(rawUrl);
if (target.hostname !== '127.0.0.1' || target.port !== '55433') throw new Error('refusing non-disposable target');
const expectedSystemId = process.env.F5_EXPECTED_SYSTEM_ID || '7705692563323162328';
const db = `f5r3_legacy_${crypto.randomBytes(4).toString('hex')}`;
const withDb = (name) => { const u = new URL(rawUrl); u.pathname = `/${name}`; return u.toString(); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
  server.on('error', reject);
});

let server = null;
let base = '';
let log = '';
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); if (!ok) console.error('FAIL', name, detail || ''); };

async function boot() {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  log = '';
  server = spawn(process.execPath, [path.join(__dirname, '../../server.js')], {
    cwd: path.join(__dirname, '../../..'),
    env: {
      ...process.env,
      DATABASE_URL: withDb(db),
      PORT: String(port),
      HOST: '127.0.0.1',
      NODE_ENV: 'development',
      HOWDI_ADMIN_SHARED_ALLOWED: '1',
      HOWDI_TRUSTED_PROXIES: '127.0.0.1/32',
      HOWDI_CONNECT_REF_SECRET: 'f5-r3-legacy-secret',
      NODE_OPTIONS: `--require ${path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs')}`
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', (chunk) => { log += chunk.toString(); });
  server.stderr.on('data', (chunk) => { log += chunk.toString(); });
  for (let i = 0; i < 180 && server.exitCode === null; i++) {
    await sleep(1000);
    try { if ((await fetch(`${base}/api/health`)).ok) return true; } catch {}
  }
  return false;
}
async function stop() {
  if (!server) return;
  if (server.exitCode === null) server.kill();
  await new Promise((resolve) => { if (server.exitCode !== null) return resolve(); server.once('exit', resolve); setTimeout(resolve, 5000); });
  server = null;
}
async function api(method, pathname, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(base + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: response.status, text, json };
}

(async () => {
  const admin = new Pool({ connectionString: rawUrl });
  const pool = new Pool({ connectionString: withDb(db) });
  try {
    const identity = (await admin.query('SELECT system_identifier FROM pg_control_system()')).rows[0].system_identifier;
    check('target system identifier pinned', String(identity) === expectedSystemId, identity);
    await admin.query(`CREATE DATABASE "${db}"`);

    check('initial server boot creates the baseline schema', await boot(), log.slice(-500));
    const email = `legacy-${crypto.randomBytes(4).toString('hex')}@example.test`;
    const password = 'Qx!' + crypto.randomBytes(10).toString('hex') + '_Az#9';
    const registered = await api('POST', '/api/auth/register', { full_name: 'F5 R3 Legacy', email, phone: '9' + String(500000000 + crypto.randomInt(0, 89999999)), password });
    check('legacy fixture account registered', registered.status === 200 || registered.status === 201, registered.text.slice(0, 180));
    await stop();

    // Reproduce a legacy database: pending_referrals has a text type and status is absent.
    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN pending_referrals TYPE text USING pending_referrals::text`);
    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN pending_referrals SET DEFAULT '0'`);
    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN pending_referrals DROP NOT NULL`);
    await pool.query(`ALTER TABLE public.user_referrals DROP COLUMN status`);

    const repairedBoot = await boot();
    check('compatibility boot repairs legacy schema', repairedBoot, log.slice(-1200));
    const cols = (await pool.query(`SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('user_referral_profiles','user_referrals') AND column_name IN ('pending_referrals','status') ORDER BY table_name,column_name`)).rows;
    check('pending_referrals converted to integer and required', cols.some((r) => r.table_name === 'user_referral_profiles' && r.column_name === 'pending_referrals' && r.data_type === 'integer' && r.is_nullable === 'NO'), cols);
    check('status restored with a bounded text type', cols.some((r) => r.table_name === 'user_referrals' && r.column_name === 'status' && r.data_type === 'character varying'), cols);
    if (!repairedBoot || !cols.some((r) => r.column_name === 'pending_referrals' && r.data_type === 'integer')) console.error('compatibility boot log:', log.slice(-1800));
    const loggedIn = await api('POST', '/api/auth/login', { email, password });
    check('legacy account can authenticate after compatibility repair', loggedIn.status === 200 && loggedIn.json?.token, loggedIn.text.slice(0, 180));
    const invite = await api('POST', '/api/referrals/invite', { referred_name: 'Legacy Invite', referred_email: `invite-${Date.now()}@example.test` }, loggedIn.json?.token);
    check('legacy schema invite succeeds atomically', invite.status === 201 && !/SQLSTATE|relation .* does not exist|column .* does not exist/i.test(invite.text), invite.text.slice(0, 180));
    const counters = (await pool.query('SELECT total_invites,pending_referrals FROM user_referral_profiles WHERE user_id=(SELECT id FROM users WHERE email=$1)', [email])).rows[0];
    check('legacy schema counters updated', Number(counters?.total_invites) === 1 && Number(counters?.pending_referrals) === 1, counters);
    await stop();

    // Invalid legacy values must fail closed instead of being silently coerced.
    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN pending_referrals TYPE text USING pending_referrals::text`);
    await pool.query(`UPDATE public.user_referral_profiles SET pending_referrals='not-a-number'`);
    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN pending_referrals DROP NOT NULL`);
    const invalidBoot = await boot();
    check('invalid legacy referral value blocks startup', invalidBoot === false && /REFERRAL_SCHEMA_PENDING_VALUES_INVALID|pending_referrals|invalid input|null value/i.test(log), log.slice(-700));
    await stop();
    await pool.query(`UPDATE public.user_referral_profiles SET pending_referrals='0'`);
  } finally {
    await stop();
    await pool.end().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS "${db}"`).catch(() => {});
    await admin.end().catch(() => {});
  }
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`f5-r3-legacy-referral: ${passed} passed, ${failed} failed (database ${db})`);
  if (failed) process.exitCode = 1;
})().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
