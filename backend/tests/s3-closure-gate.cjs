#!/usr/bin/env node
'use strict';
// ACTIVE Shop S3 policy gate (founder direction 2026-10-21). Exit 0 only if every stage passes.
//   S3_PG_URL=postgresql://user:pass@host:port/any_db node backend/tests/s3-closure-gate.cjs      (disposable server; role needs CREATEDB)
// Stages: (1) pure gate unit tests; (2) closure profile on the real server; (3) v8-customer-pg 06 legacy order closure, 07 raw entry
// points, 09 extended closure; (4) 08 — the underlying Vibes authorization correction, tested WITHOUT the gate.
// tests/shop-s2-pg (179 assertions) is the PRE-CLOSURE historical baseline: it is kept untouched, is NOT part of this gate, and is
// expected to fail against a closed server (see tests/S3-CLOSURE-POLICY.md).
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const PG = process.env.S3_PG_URL;
if (!PG) { console.error('S3_PG_URL is required (disposable PostgreSQL; never a real database).'); process.exit(2); }
const node = process.execPath; const T = __dirname;
const { Pool } = require('pg');
const withDb = (name) => { const u = new URL(PG); u.pathname = '/' + name; return u.toString(); };
const stages = [
  ['gate unit tests', [path.join(T, 'v8-customer-gate.test.cjs')], null, true],
  ['S3 closure profile (shop-s3-closure-pg)', [path.join(T, 'shop-s3-closure-pg/run.cjs')], { SHOP_PG_URL: '@scratch' }],
  ...['06', '07', '09', '08'].map((n) => [`v8-customer-pg ${n}`, [path.join(T, 'v8-customer-pg/run.cjs')], { V8C_PG_URL: PG, V8C_ONLY: n }]),
];
let failed = 0;
(async () => {
for (const [name, args, env0, unit] of stages) {
  let env = env0, scratch = null, admin = null;
  if (env && env.SHOP_PG_URL === '@scratch') { // the profile's fixtures use fixed usernames: give it a brand-new empty *_preview database each run
    scratch = `howdi_s3gate_${process.pid}_${Date.now().toString(36)}_preview`; admin = new Pool({ connectionString: withDb('postgres') });
    await admin.query(`CREATE DATABASE "${scratch}"`); env = { SHOP_PG_URL: withDb(scratch) };
  }
  const r = spawnSync(node, unit ? ['--test', ...args] : args, { env: { ...process.env, ...(env || {}) }, encoding: 'utf8', timeout: 40 * 60 * 1000 });
  const ok = r.status === 0; if (!ok) failed++;
  const tail = ((r.stdout || '') + (r.stderr || '')).trim().split('\n').filter((l) => /passed|# (pass|fail)|FAIL/.test(l)).slice(-3).join(' | ');
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${tail}`);
  if (scratch) { try { await admin.query(`DROP DATABASE IF EXISTS "${scratch}" WITH (FORCE)`); } catch { /* */ } await admin.end(); }
}
process.exit(failed ? 1 : 0);
})();
