#!/usr/bin/env node
// SR-05 P1 corrections — real backend/server.js on fresh disposable PostgreSQL databases, synthetic people only, no-egress preload.
//   SR05_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/sr05-pg/run.cjs [password|otp|staffkey ...]
// N-1 password policy (registration, password change, vendor registration; existing passwords keep working)
// N-2 HOWDI_OTP_SECRET fail-closed start-up in production
// N-3 staff encryption-key rotation (key ring, lazy and batch re-seal, recovery codes, self-service regeneration, fail closed)
// The same file is run against the commit before and after each correction; sections for corrections not yet present fail.
'use strict';
const { Pool } = require('pg'); const { spawn, spawnSync } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path'); const fs = require('node:fs');
const base0 = process.env.SR05_PG_URL; if (!base0) { console.error('SR05_PG_URL required'); process.exit(2); }
const only = process.argv.slice(2);
const want = (s) => !only.length || only.includes(s);
const withDb = (n) => { const u = new URL(base0); u.pathname = '/' + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
async function section(name, fn) { try { await fn(); } catch (e) { fail++; console.log('CRASH in section', name, '-', String(e && e.stack || e).slice(0, 400)); } }
const HERE = path.join(__dirname, '../..'); const GUARD = path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs');
const EGRESS = path.join(require('node:os').tmpdir(), 'sr05-egress-' + process.pid + '.log');
const AU = 'sr05-admin', AP = 'Sr05!' + crypto.randomBytes(8).toString('hex');
const OTPSEC = crypto.randomBytes(32).toString('hex');
const KEY_A = crypto.randomBytes(32).toString('hex'), KEY_B = crypto.randomBytes(32).toString('hex'), KEY_C = crypto.randomBytes(32).toString('hex');
let srv = null, base = '', log = '', db = '';
async function boot(extra = {}, { expectUp = true } = {}) {
  const port = await freePort(); base = 'http://127.0.0.1:' + port; log = '';
  const env = { ...process.env, DATABASE_URL: withDb(db), PORT: String(port), HOST: '127.0.0.1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, NODE_ENV: 'development',
    HOWDI_CONNECT_REF_SECRET: 'sr05-ref-' + crypto.randomBytes(8).toString('hex'), NODE_OPTIONS: `--require=${GUARD}`, SR01_EGRESS_LOG: EGRESS, ...extra };
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
  srv = spawn(process.execPath, [path.join(HERE, 'server.js')], { cwd: HERE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  const limit = expectUp ? 150 : 60;
  for (let i = 0; i < limit && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(1500); return { up: true, exit: null }; } } catch { } }
  await sleep(500); return { up: false, exit: srv.exitCode };
}
async function stop() { if (srv) { srv.kill(); await new Promise((r) => { if (srv.exitCode !== null) return r(); srv.once('exit', r); setTimeout(r, 5000); }); srv = null; } }
const api = async (m, p, { tok, admin, body } = {}) => { const h = { 'content-type': 'application/json' }; if (tok) h.authorization = 'Bearer ' + tok; if (admin) h['x-howdi-admin-token'] = admin;
  const r = await fetch(base + p, { method: m, headers: h, body: (m === 'GET' || body === undefined) ? undefined : JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text }; };
async function freshDb(tag) { const admin = new Pool({ connectionString: base0 }); db = `sr05_${tag}_` + crypto.randomBytes(4).toString('hex'); await admin.query(`CREATE DATABASE "${db}"`); await admin.end(); return new Pool({ connectionString: withDb(db) }); }
async function dropDb(pool) { await pool.end().catch(() => { }); const admin = new Pool({ connectionString: base0 }); await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`).catch(() => { }); await admin.end(); }
const rnd = () => crypto.randomBytes(3).toString('hex');
const phoneN = () => '9' + String(crypto.randomInt(100000000, 999999999));

(async () => {
  try { fs.unlinkSync(EGRESS); } catch { }
  // ===================================================================== N-1 password policy
  if (want('password')) await section('N-1 password policy', async () => {
    const pool = await freshDb('pw');
    try {
      t('server up (password section)', (await boot()).up, log.slice(-400));
      const reg = (password, extra = {}) => { const tag = rnd(); return api('POST', '/api/auth/register', { body: { full_name: extra.name || 'Meera Lakshmi', email: extra.email || `sr05.${tag}@example.test`, phone: extra.phone || phoneN(), password } }); };
      for (const [label, pw, extra] of [['4 characters (old minimum)', 'ab1!'], ['9 characters', 'Ab1!xyz9q'], ['common password', 'password123'], ['digit sequence', '1234567890'],
        ['repeated character', 'zzzzzzzzzzzz'], ['contains the email name', 'priyaexample77!', { email: 'priyaexample@example.test' }], ['contains the phone number', 'Pass9812345678x', { phone: '9812345678' }],
        ['contains a name part', 'Meera@2026!xy', { name: 'Meera Lakshmi' }], ['longer than 128', 'Aa1!'.repeat(33)]]) {
        const r = await reg(pw, extra);
        t(`registration refuses ${label} (400 WEAK_PASSWORD)`, r.status === 400 && r.json && r.json.code === 'WEAK_PASSWORD', [r.status, r.text.slice(0, 120)]);
      }
      const ok = await reg('Tidal-Lantern-42');
      t('registration accepts a policy-compliant password', ok.status === 200 || ok.status === 201, [ok.status, ok.text.slice(0, 120)]);
      const pp = await reg('correct horse battery staple');
      t('registration accepts a long passphrase', pp.status === 200 || pp.status === 201, pp.status);
      const tok = ok.json && ok.json.token;
      const ch = (current, next) => api('POST', '/api/auth/change-password', { tok, body: { current_password: current, new_password: next } });
      let r = await ch('Tidal-Lantern-42', 'abc123'); t('password change refuses 6 characters (old minimum)', r.status === 400 && r.json && r.json.code === 'WEAK_PASSWORD', [r.status, r.text.slice(0, 120)]);
      r = await ch('Tidal-Lantern-42', 'qwertyuiop1'); t('password change refuses a common password', r.status === 400 && r.json && r.json.code === 'WEAK_PASSWORD', r.status);
      r = await ch('Tidal-Lantern-42', 'Lakshmi-2026-x'); t('password change refuses a name part', r.status === 400 && r.json && r.json.code === 'WEAK_PASSWORD', r.status);
      r = await ch('Wrong-Current-1', 'Granite-Harbor-77'); t('password change with a wrong current password still 401', r.status === 401, r.status);
      r = await ch('Tidal-Lantern-42', 'Granite-Harbor-77'); t('password change accepts a compliant password', r.status === 200, [r.status, r.text.slice(0, 120)]);
      // existing weak password (set before the policy) keeps working
      const legacy = await reg('Quartz-Meadow-31'); const lid = (await pool.query(`SELECT id,email,phone FROM users ORDER BY id DESC LIMIT 1`)).rows[0];
      const sr02 = require(path.join(HERE, 'security-sr02.cjs'));
      await pool.query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [lid.id, await sr02.hashPassword('abcd1')]);
      const li = await api('POST', '/api/auth/login', { body: { email: lid.email, password: 'abcd1' } });
      t('an existing weak password (set before the policy) still signs in', li.status === 200 && !!(li.json && li.json.token), [legacy.status, li.status]);
      // vendor registration authenticates the existing account; it does not set a password
      const v = await api('POST', '/api/vendor/auth/register', { body: { ownerName: 'Legacy Owner', businessName: 'Legacy Crafts ' + rnd(), email: lid.email, phone: lid.phone, password: 'abcd1' } });
      t('vendor registration by an existing account with a short legacy password is not refused for length (not 400)', v.status !== 400, [v.status, v.text.slice(0, 160)]);
      const vw = await api('POST', '/api/vendor/auth/register', { body: { ownerName: 'Legacy Owner', businessName: 'Legacy Crafts ' + rnd(), email: lid.email, phone: lid.phone, password: 'wrong-password-1' } });
      t('vendor registration with a wrong password is refused (409)', vw.status === 409, vw.status);
      const vl = await api('POST', '/api/vendor/auth/register', { body: { ownerName: 'X Y', businessName: 'Z ' + rnd(), email: lid.email, phone: lid.phone, password: 'x'.repeat(1100) } });
      t('vendor registration bounds the password input (400 above 1024 characters)', vl.status === 400, vl.status);
    } finally { await stop(); await dropDb(pool); }
  });

  // ===================================================================== N-2 OTP secret fail-closed start-up
  if (want('otp')) await section('N-2 OTP secret start-up', async () => {
    const pool = await freshDb('otp');
    try {
      const prod = { NODE_ENV: 'production', HOWDI_CONNECT_REF_SECRET: crypto.randomBytes(24).toString('hex') };
      let b = await boot({ ...prod, HOWDI_OTP_SECRET: undefined }, { expectUp: false });
      t('production without HOWDI_OTP_SECRET does not start (fail closed)', !b.up && b.exit !== null && b.exit !== 0, [b.up, b.exit, log.slice(-200)]);
      t('…and says why', /HOWDI_OTP_SECRET is missing/.test(log), log.slice(-300)); await stop();
      b = await boot({ ...prod, HOWDI_OTP_SECRET: 'too-short-secret' }, { expectUp: false });
      t('production with a short HOWDI_OTP_SECRET does not start', !b.up && b.exit !== null && b.exit !== 0, [b.up, b.exit]); await stop();
      b = await boot({ ...prod, HOWDI_OTP_SECRET: 'a'.repeat(48) }, { expectUp: false });
      t('production with a repeated-character HOWDI_OTP_SECRET does not start', !b.up && b.exit !== null && b.exit !== 0, [b.up, b.exit]); await stop();
      b = await boot({ ...prod, HOWDI_OTP_SECRET: '   ' }, { expectUp: false });
      t('production with a blank HOWDI_OTP_SECRET does not start', !b.up && b.exit !== null && b.exit !== 0, [b.up, b.exit]); await stop();
      b = await boot({ ...prod, HOWDI_OTP_SECRET: OTPSEC });
      t('production with a valid HOWDI_OTP_SECRET starts', b.up, log.slice(-300));
      t('…and the secret value never appears in the log', !log.includes(OTPSEC)); await stop();
      b = await boot({ HOWDI_OTP_SECRET: undefined });
      t('development without HOWDI_OTP_SECRET still starts (per-process key, warning logged)', b.up && /HOWDI_OTP_SECRET not set/.test(log), log.match(/SR-04 session tokens:[^\n]*/)); await stop();
    } finally { await stop(); await dropDb(pool); }
  });

  // ===================================================================== N-3 staff encryption-key rotation
  if (want('staffkey')) await section('N-3 staff key rotation', async () => {
    const pool = await freshDb('key');
    const lib = require(path.join(HERE, 'admin-staff.cjs'));
    const kid = (k) => crypto.createHash('sha256').update('howdi-staff-key-id:' + Buffer.from(k, 'hex').toString('base64')).digest('hex').slice(0, 16);
    // TOTP codes: each step is used once (the server refuses replays) and the server accepts at most one step ahead,
    // so wait for the wall clock instead of running ahead of it.
    let nextStep = 0; const code = async (secB32) => { const sec = lib.unb32(secB32); while (nextStep > lib.stepNow() + 1) await sleep(1000); const st = Math.max(lib.stepNow(), nextStep); nextStep = st + 1; return String(lib.totp(sec, st)).padStart(6, '0'); };
    const PW = 'Staff!Key-Rotation-2026';
    try {
      t('server up with key A', (await boot({ HOWDI_STAFF_SECRET_KEY: KEY_A })).up, log.slice(-300));
      // Founder round 4: no shared bootstrap. The first founder is seeded directly (activation hash stored as the server stores it) with the founder's non-money grants.
      const sh = { json: { token: null } };
      const inv = 'inv-' + crypto.randomBytes(24).toString('hex');
      const fr = (await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,invite_token_hash,invite_expires_at,status) VALUES('STF-SR05F','founder.rot@example.test','Founder Rot','founder',$1,NOW()+interval '24 hours','invited') RETURNING id`, [crypto.createHash('sha256').update(inv).digest('hex')])).rows[0];
      for (const a of require('../../admin-authz.cjs').NONMONEY) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE) ON CONFLICT DO NOTHING`, [fr.id, a]);
      let r = { status: 201 };
      t('fixture: founder seeded by operator bootstrap; shared login refused by default', !!inv && (await api('POST', '/api/admin/login', { body: { username: AU, password: AP } })).json.code === 'SHARED_LOGIN_DISABLED');
      await api('POST', '/api/admin/staff/activate', { body: { token: inv, password: PW } });
      const signIn = async () => (await api('POST', '/api/admin/staff/login', { body: { email: 'founder.rot@example.test', password: PW } }));
      let l = await signIn(); const en = await api('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: l.json.pending_token } }); const SEC = en.json.secret_base32;
      r = await api('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: l.json.pending_token, code: (await code(SEC)) } });
      const codesA = r.json && r.json.recovery_codes; t('fixture: enrolled under key A (session + 8 recovery codes)', r.status === 200 && !!r.json.token && Array.isArray(codesA) && codesA.length === 8, r.status);
      const verify = async (extra = {}) => { const x = await signIn(); if (!x.json || x.json.status !== 'mfa_required') return { status: x.status, json: x.json }; return api('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: x.json.pending_token, ...extra } }); };
      const sealed = async () => (await pool.query(`SELECT mfa_secret_enc FROM howdi_staff WHERE lower(email)='founder.rot@example.test'`)).rows[0].mfa_secret_enc;
      t('MFA secret sealed under key A carries key A\'s id (v2)', (await sealed()).startsWith('v2.' + kid(KEY_A) + '.'), (await sealed()).slice(0, 24));
      await stop();

      // ---- rotate: current B, previous A
      t('server up with key B (previous A)', (await boot({ HOWDI_STAFF_SECRET_KEY: KEY_B, HOWDI_STAFF_SECRET_KEY_PREVIOUS: KEY_A })).up, log.slice(-300));
      r = await verify({ code: (await code(SEC)) });
      t('after rotation, TOTP sign-in still works (secret opened with the previous key)', r.status === 200 && !!(r.json && r.json.token), [r.status, r.text && r.text.slice(0, 120)]);
      const S1 = r.json && r.json.token;
      t('…and the secret was re-sealed under key B on use', (await sealed()).startsWith('v2.' + kid(KEY_B) + '.'), (await sealed()).slice(0, 24));
      // status script: what still needs the previous key
      const st = spawnSync(process.execPath, [path.join(HERE, 'scripts/staff-key-rotate.cjs'), 'status'], { env: { ...process.env, DATABASE_URL: withDb(db), HOWDI_STAFF_SECRET_KEY: KEY_B, HOWDI_STAFF_SECRET_KEY_PREVIOUS: KEY_A }, encoding: 'utf8' });
      let stj = null; try { stj = JSON.parse(st.stdout); } catch { }
      t('rotation status (read-only): A-hashed recovery codes still need key A', !!stj && stj.recovery_codes_by_key && stj.recovery_codes_by_key[kid(KEY_A)] === 8 && stj.previous_keys_still_needed.includes(kid(KEY_A)), st.stdout.slice(0, 300) || st.stderr.slice(0, 300));
      t('rotation status never prints key material', !!stj && !st.stdout.includes(KEY_A) && !st.stdout.includes(KEY_B));
      // self-service recovery-code regeneration
      r = await api('POST', '/api/admin/staff/me/recovery-codes', { admin: S1, body: { code: '000000' } });
      t('regenerating recovery codes needs a valid current TOTP code (wrong → 401)', r.status === 401, r.status);
      r = await api('POST', '/api/admin/staff/me/recovery-codes', { body: { code: '000001' } }); // negative cases use a dummy code so the TOTP clock is not advanced
      t('regenerating recovery codes needs a staff session (none → 401)', r.status === 401, r.status);
      r = await api('POST', '/api/admin/staff/me/recovery-codes', { admin: 'shared-token-not-issued', body: { code: '000001' } });
      t('the shared admin session cannot regenerate staff recovery codes (403)', r.status === 403 || r.status === 401, r.status);
      r = await api('POST', '/api/admin/staff/me/recovery-codes', { admin: S1, body: { code: (await code(SEC)) } });
      const codesB = r.json && r.json.recovery_codes;
      t('regeneration with session + current TOTP returns 8 new codes', r.status === 200 && Array.isArray(codesB) && codesB.length === 8, [r.status, r.text && r.text.slice(0, 120)]);
      const left = (await pool.query(`SELECT key_id, count(*)::int n FROM howdi_staff_recovery_codes WHERE used_at IS NULL GROUP BY 1`)).rows;
      t('old codes are invalidated; the 8 live codes are under key B', left.length === 1 && left[0].key_id === kid(KEY_B) && left[0].n === 8, left);
      const aud = (await pool.query(`SELECT count(*)::int n FROM howdi_staff_audit WHERE action='STAFF_RECOVERY_CODES_REGENERATED'`)).rows[0].n;
      t('regeneration is audited', aud === 1, aud);
      t('no recovery code or key appears in the audit trail', !(await pool.query(`SELECT metadata::text m FROM howdi_staff_audit`)).rows.some((x) => codesB.some((c) => x.m.includes(c)) || x.m.includes(KEY_B)));
      await stop();

      // ---- retire A: current B only
      t('server up with key B only (A retired)', (await boot({ HOWDI_STAFF_SECRET_KEY: KEY_B })).up, log.slice(-300));
      r = await verify({ code: (await code(SEC)) });
      t('after retiring A, TOTP sign-in works', r.status === 200 && !!(r.json && r.json.token), r.status);
      r = await verify({ recovery_code: codesA[0] });
      t('an invalidated key-A recovery code is refused', !(r.json && r.json.step === 'enroll') && r.status !== 200, [r.status, r.json && r.json.status]);
      r = await verify({ recovery_code: codesB[0] });
      t('a key-B recovery code works (forces re-enrolment)', r.status === 200 && r.json && r.json.status === 'mfa_required' && r.json.step === 'enroll', [r.status, r.text && r.text.slice(0, 120)]);
      // re-enrol under B
      const e2 = await api('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: r.json.pending_token } }); const SEC2 = e2.json && e2.json.secret_base32;
      r = await api('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: r.json.pending_token, code: (await code(SEC2)) } });
      t('re-enrolment under key B issues a session and 8 key-B codes', r.status === 200 && !!r.json.token && (await pool.query(`SELECT count(*)::int n FROM howdi_staff_recovery_codes WHERE used_at IS NULL AND key_id=$1`, [kid(KEY_B)])).rows[0].n === 8, r.status);
      await stop();

      // ---- batch re-seal: an old v1 (unlabelled) secret sealed with A, ring B+A, CLI reseal
      // a pre-SR-05 "v1" sealed value (same format the original seal() wrote), built here so production code needs no test hook
      const v1 = (() => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', Buffer.from(KEY_A, 'hex'), iv); const enc = Buffer.concat([c.update(lib.unb32(SEC2)), c.final()]);
        return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${enc.toString('base64')}`; })();
      t('fixture: legacy v1 sealed secret available', !!v1);
      if (v1) await pool.query(`UPDATE howdi_staff SET mfa_secret_enc=$1 WHERE lower(email)='founder.rot@example.test'`, [v1]);
      const dry = spawnSync(process.execPath, [path.join(HERE, 'scripts/staff-key-rotate.cjs'), 'reseal'], { env: { ...process.env, DATABASE_URL: withDb(db), HOWDI_STAFF_SECRET_KEY: KEY_B, HOWDI_STAFF_SECRET_KEY_PREVIOUS: KEY_A }, encoding: 'utf8' });
      t('batch re-seal without --execute is a dry run (nothing changed)', (await sealed()) === v1 && /dry-run/.test(dry.stdout), dry.stdout.slice(0, 200) || dry.stderr.slice(0, 200));
      const ex = spawnSync(process.execPath, [path.join(HERE, 'scripts/staff-key-rotate.cjs'), 'reseal', '--execute'], { env: { ...process.env, DATABASE_URL: withDb(db), HOWDI_STAFF_SECRET_KEY: KEY_B, HOWDI_STAFF_SECRET_KEY_PREVIOUS: KEY_A }, encoding: 'utf8' });
      t('batch re-seal --execute moves the legacy secret to key B', (await sealed()).startsWith('v2.' + kid(KEY_B) + '.'), ex.stdout.slice(0, 200) || ex.stderr.slice(0, 200));
      t('server up with key B only after batch re-seal', (await boot({ HOWDI_STAFF_SECRET_KEY: KEY_B })).up);
      r = await verify({ code: (await code(SEC2)) });
      t('TOTP sign-in works after the batch re-seal', r.status === 200 && !!(r.json && r.json.token), r.status);
      await stop();

      // ---- wrong key only: fails closed, no secret or stack in the response
      t('server up with an unrelated key C only', (await boot({ HOWDI_STAFF_SECRET_KEY: KEY_C })).up);
      r = await verify({ code: (await code(SEC2)) });
      t('with the wrong key, sign-in fails closed (no session, 503 STAFF_KEY_MISMATCH)', r.status === 503 && !(r.json && r.json.token) && r.json && r.json.code === 'STAFF_KEY_MISMATCH', [r.status, r.text && r.text.slice(0, 160)]);
      t('…and the response carries no stack or key material', !/at |Error:|v2\.|[0-9a-f]{64}/.test(r.text || ''), (r.text || '').slice(0, 160));
      await stop();
      t('server with an invalid previous key starts and ignores it', (await boot({ HOWDI_STAFF_SECRET_KEY: KEY_B, HOWDI_STAFF_SECRET_KEY_PREVIOUS: 'not-a-key,' + KEY_B })).up && /SR-05 staff keys: current [0-9a-f]{16}; previous: none usable; ignored 2/.test(log), log.match(/SR-05 staff keys:[^\n]*/));
      await stop();
    } finally { await stop(); await dropDb(pool); }
  });

  const egress = fs.existsSync(EGRESS) ? fs.readFileSync(EGRESS, 'utf8').trim() : '';
  t('no outbound network calls attempted', !egress, egress.slice(0, 300));
  console.log(`sr05-corrections: ${pass} passed, ${fail} failed${only.length ? ' (sections: ' + only.join(',') + ')' : ''}`);
  process.exit(fail ? 1 : 0);
})();
