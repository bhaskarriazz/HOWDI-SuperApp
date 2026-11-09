#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Pool } = require('pg');

const baseUrl = process.env.SR02_PG_URL;
const expectedSystemId = process.env.F5_EXPECTED_SYSTEM_ID || '7705692563323162328';
if (!baseUrl) throw new Error('SR02_PG_URL required');
const target = new URL(baseUrl);
if (target.hostname !== '127.0.0.1' || target.port !== '55433') throw new Error('refusing non-disposable target');
const dbName = `f5r5_${crypto.randomBytes(4).toString('hex')}`;
const dbUrl = (name) => { const u = new URL(baseUrl); u.pathname = `/${name}`; return u.toString(); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); });
let server = null; let apiBase = ''; let output = '';
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` ${detail}` : ''}`); };
async function boot() {
  const port = await freePort(); apiBase = `http://127.0.0.1:${port}`; output = '';
  server = spawn(process.execPath, [path.join(__dirname, '../../server.js')], { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: dbUrl(dbName), PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'development', HOWDI_ADMIN_SHARED_ALLOWED: '1', HOWDI_TRUSTED_PROXIES: '127.0.0.1/32', HOWDI_CONNECT_REF_SECRET: 'f5-r5-secret', NODE_OPTIONS: `--require ${path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs')}` }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (chunk) => { output += chunk.toString(); }); server.stderr.on('data', (chunk) => { output += chunk.toString(); });
  for (let i = 0; i < 90 && server.exitCode === null; i++) { await sleep(500); try { if ((await fetch(`${apiBase}/api/health`)).ok) return true; } catch {} }
  return false;
}
async function stop() { if (!server) return; if (server.exitCode === null) server.kill(); await new Promise((resolve) => { if (server.exitCode !== null) return resolve(); server.once('exit', resolve); setTimeout(resolve, 5000); }); server = null; }
async function main() {
  const admin = new Pool({ connectionString: baseUrl });
  await admin.query(`CREATE DATABASE "${dbName}"`);
  const pool = new Pool({ connectionString: dbUrl(dbName) });
  try {
    const identity = (await admin.query('SELECT system_identifier::text AS id FROM pg_control_system()')).rows[0]?.id;
    check('isolated cluster identity', identity === expectedSystemId, identity);
    check('fresh startup succeeds', await boot(), output.slice(-500));
    const seededUser = (await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,is_active,account_status) VALUES('F5 R5 Fixture','f5r5-${dbName}@example.test','9${String(Date.now()).slice(-9)}','fixture',TRUE,'ACTIVE') RETURNING id`)).rows[0].id;
    await pool.query(`INSERT INTO user_referral_profiles(user_id,referral_code) VALUES($1,$2)`, [seededUser, `F5R5-${dbName}`]);
    await stop();

    await pool.query(`UPDATE public.user_referral_profiles SET total_invites=-1`);
    check('negative persisted counter blocks startup', !(await boot()), output.slice(-500));
    await stop();
    const negative = (await pool.query('SELECT MIN(total_invites)::int AS min FROM public.user_referral_profiles')).rows[0]?.min;
    check('negative counter preserved', Number(negative) === -1, negative);
    await pool.query(`UPDATE public.user_referral_profiles SET total_invites=0`);

    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN total_invites SET DEFAULT 10`);
    check('non-zero default blocks startup', !(await boot()), output.slice(-500));
    await stop();
    const nonzero = (await pool.query(`SELECT column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='user_referral_profiles' AND column_name='total_invites'`)).rows[0]?.column_default;
    check('non-zero default preserved', /10/.test(String(nonzero)), nonzero);
    await pool.query(`ALTER TABLE public.user_referral_profiles ALTER COLUMN total_invites SET DEFAULT 0`);

    await pool.query(`ALTER TABLE public.user_referrals ADD CONSTRAINT user_referrals_fixture_marker_ck CHECK (id > 0)`);
    // The first legacy table definition owns this older status constraint.
    // Remove it only in the disposable fixture so each adversarial expression
    // exercises the R7 application-owned constraint directly.
    await pool.query(`ALTER TABLE public.user_referrals DROP CONSTRAINT IF EXISTS user_referrals_status_check`);
    const incompatibleFixtures = [
      ['relational', `status <> 'CANCELLED'`],
      ['any', `status = ANY (ARRAY['INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED'])`],
      ['case-null', `CASE WHEN status IN ('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED') THEN TRUE ELSE NULL END`],
      ['upper-transform', `UPPER(status) IN ('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED')`],
      ['trim-transform', `BTRIM(status) IN ('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED')`],
      ['like', `status LIKE 'INVITED%'`],
      ['regex-null', `(status ~ '^(INVITED|REGISTERED|QUALIFIED|REWARDED|EXPIRED)$') OR status IS NULL`],
      ['concatenated-pattern', `status IN ('INV' || 'ITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED')`],
    ];
    for (const [name, expression] of incompatibleFixtures) {
      await pool.query(`ALTER TABLE public.user_referrals DROP CONSTRAINT IF EXISTS user_referrals_status_contract_ck`);
      await pool.query(`ALTER TABLE public.user_referrals ADD CONSTRAINT user_referrals_status_contract_ck CHECK (${expression})`);
      check(`${name} incompatible status constraint is repaired at startup`, await boot(), output.slice(-500));
      await stop();
      const checks = (await pool.query(`SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.user_referrals'::regclass AND contype='c'`)).rows;
      const canonical = checks.find((row) => row.conname === 'user_referrals_status_contract_ck');
      const canonicalDefinition = String(canonical?.definition || '').toUpperCase();
      const approvedValuesPresent = ['INVITED', 'REGISTERED', 'QUALIFIED', 'REWARDED', 'EXPIRED'].every((value) => canonicalDefinition.includes(`'${value}'`));
      const noWidening = !/\bOR\b|\bCASE\b|\bUPPER\b|\bBTRIM\b|\bLIKE\b|~|\bNULL\b|<>|!=/.test(canonicalDefinition);
      check(`${name} canonical identity and unrelated check preserved`, Boolean(canonical && canonical.convalidated && approvedValuesPresent && noWidening && checks.some((row) => row.conname === 'user_referrals_fixture_marker_ck')), checks);
      let rejected = false;
      try { await pool.query(`INSERT INTO public.user_referrals(referrer_user_id,referral_code,status) VALUES ($1,$2,'CANCELLED')`, [seededUser, `F5R5-${name}-${dbName}`]); } catch (error) { rejected = error.code === '23514'; }
      check(`${name} unapproved status rejected`, rejected);
    }

    await pool.query(`ALTER TABLE public.user_referrals DROP CONSTRAINT IF EXISTS user_referrals_status_contract_ck`);
    await pool.query(`ALTER TABLE public.user_referrals ADD CONSTRAINT user_referrals_status_contract_ck CHECK (status IS NOT NULL OR TRUE)`);
    await pool.query(`INSERT INTO public.user_referrals(referrer_user_id,referral_code,status) VALUES ($1,$2,'CANCELLED')`, [seededUser, `F5R5-INVALID-${dbName}`]);
    check('invalid existing status blocks startup', !(await boot()), output.slice(-500));
    await stop();
    const preserved = (await pool.query(`SELECT status FROM public.user_referrals WHERE referral_code=$1`, [`F5R5-INVALID-${dbName}`])).rows[0]?.status;
    check('invalid existing status preserved after rollback', preserved === 'CANCELLED', preserved);
  } finally {
    await stop(); await pool.end(); await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`); await admin.end();
  }
  const failed = results.filter((r) => !r.ok); console.log(`f5-r5-schema: ${results.length - failed.length} passed, ${failed.length} failed`); if (failed.length) process.exitCode = 1;
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
