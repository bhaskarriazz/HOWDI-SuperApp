#!/usr/bin/env node
// OTP-4 LOCAL SECURITY CANDIDATE (founder direction 23 Oct 2026) — real backend/server.js, TWO server instances on one fresh
// disposable PostgreSQL database, synthetic people only, no-egress preload.
// Requires OTP4_SETUP_PG_URL (cluster setup role), OTP4_TESTER_PG_URL, OTP4_APP_PG_URL,
// C4_SOURCE_CHECKOUT_ROOT, C4_DISPOSABLE_CHECKOUT_ROOT, and OTP_LOG pointing into that checkout.
// The generated OTP log is retained as test evidence; an existing log or backend .env blocks execution.
// Covers: 4-digit generation and single length config, 3-minute expiry, 3 attempts per code, progressive bounded decaying
// per-phone cooldown, network and service-wide limits, request caps, enumeration parity, replay, replacement invalidation,
// 6-digit transition, concurrency across instances, rate-limit bypass attempts, denial-of-service bounds, no code in responses
// or server logs, password sign-in unaffected.
'use strict';
const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path'); const fs = require('node:fs');
const safety = require('../c4-pg/otp-runner-safety.cjs');
const { isolatedServerEnv, validateLocalHttpTarget } = require('../c4-pg/target-guard.cjs');
const HERE = path.join(__dirname, '../..');
const db = `howdi_otp4_${process.pid}_${crypto.randomBytes(4).toString('hex')}_preview`;
const targets = safety.validateOtpDatabaseRunner(process.env, HERE, { suite: 'OTP4', database: db });
const { Pool } = require('pg');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
async function section(name, fn) { try { await fn(); } catch (e) { fail++; console.log('CRASH in section', name, '-', String(e && e.stack || e).slice(0, 400)); } }
const GUARD = path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs');
const EGRESS = path.join(require('node:os').tmpdir(), `otp4-egress-${process.pid}-${crypto.randomBytes(4).toString('hex')}.log`);
const OTP_FILE = path.join(HERE, '.dev-otp-log.jsonl');
const SECRET = 'otp4-' + crypto.randomBytes(24).toString('hex');
const servers = [];
async function boot(extra = {}) {
  const port = await freePort(); const s = { base: 'http://127.0.0.1:' + port, log: '' };
  validateLocalHttpTarget('OTP4_BASE', s.base);
  const env = isolatedServerEnv({ DATABASE_URL: targets.appUrl, PORT: String(port), HOST: '127.0.0.1', NODE_ENV: 'development', HOWDI_OTP_SECRET: SECRET,
    HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: 'otp4-admin', ADMIN_PASSWORD: 'Otp4!' + crypto.randomBytes(8).toString('hex'),
    HOWDI_CONNECT_REF_SECRET: 'otp4-ref', HOWDI_OTP_DELIVERY: 'test-file', HOWDI_TRUSTED_PROXIES: '127.0.0.1/32',
    HOWDI_DEV_OTP_LOG: '1', ...extra, NODE_OPTIONS: `--require=${GUARD}`, SR01_EGRESS_LOG: EGRESS });
  s.proc = spawn(process.execPath, [path.join(HERE, 'server.js')], { cwd: HERE, env, stdio: ['ignore', 'pipe', 'pipe'] });
  s.proc.stdout.on('data', (d) => { s.log += d; }); s.proc.stderr.on('data', (d) => { s.log += d; });
  for (let i = 0; i < 150 && s.proc.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(s.base + '/api/health')).ok) { await sleep(1500); servers.push(s); return s; } } catch { } }
  throw new Error('server did not start: ' + s.log.slice(-800));
}
const call = async (s, m, p, body, ip) => { const r = await fetch(s.base + p, { method: m, headers: { 'content-type': 'application/json', ...(ip ? { 'x-forwarded-for': ip } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text, retry: r.headers.get('retry-after') }; };
const codes = (phone) => { try { return fs.readFileSync(OTP_FILE, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone).map((x) => x.code); } catch { return []; } };
const randPhone = () => '9' + String(crypto.randomInt(100000000, 999999999));
const wrong = (avoid) => { let w; do { w = String(crypto.randomInt(0, 10000)).padStart(4, '0'); } while (avoid.includes(w)); return w; };

(async () => {
  const admin = new Pool({ connectionString: targets.setupUrl }); await admin.query(`CREATE DATABASE "${db}"`);
  const pool = new Pool({ connectionString: targets.testerUrl });
  const q1 = async (sql, a = []) => (await pool.query(sql, a)).rows[0];
  const reset = async () => { await pool.query('DELETE FROM howdi_auth_throttle').catch(() => {}); await pool.query('DELETE FROM howdi_otp_guard').catch(() => {}); };
  const guardHash = (phone) => crypto.createHash('sha256').update(`howdi-otp-guard:login:${phone}`).digest('hex');
  // OTP and egress logs are evidence; the disposable checkout guard requires
  // that the OTP path was absent before this run, and neither file is removed.
  let A, B;
  try {
    A = await boot(); B = await boot(); t('two server instances up on one database', !!A && !!B);
    const U = {}; let seq = 0;
    const mk = async (name) => { seq++; const tag = crypto.randomBytes(3).toString('hex') + seq; const phone = randPhone(); const email = `otp4.${name}.${tag}@example.test`; const password = 'Otp4!Pass_' + tag;
      const r = await call(A, 'POST', '/api/auth/register', { full_name: 'OTP4 ' + name, email, phone, password });
      if (!(r.status === 200 || r.status === 201)) throw new Error('register ' + r.text.slice(0, 200)); return U[name] = { phone, email, password }; };
    for (const n of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k']) await mk(n);
    const req = (s, phone) => call(s, 'POST', '/api/auth/otp/request', { phone });
    const ver = (s, phone, code, ip) => call(s, 'POST', '/api/auth/otp/verify', { phone, code }, ip);
    const rip = () => `10.${crypto.randomInt(0, 255)}.${crypto.randomInt(0, 255)}.${crypto.randomInt(1, 254)}`;
    const back = (phone, sec) => pool.query(`UPDATE auth_otp_codes SET created_at = created_at - ($2::int * INTERVAL '1 second') WHERE phone=$1`, [phone, sec]);

    await section('generation, single length config, response hygiene', async () => {
      await reset(); const u = U.a;
      const known = await req(A, u.phone); const unknown = await req(A, randPhone());
      t('request payload declares code_length 4 and delivery not connected', known.json && known.json.code_length === 4 && known.json.delivery === 'not_connected' && /4-digit/.test(known.json.message), known.json);
      t('known and unknown phones get byte-identical request responses', known.text === unknown.text, [known.text, unknown.text]);
      const [c] = codes(u.phone); t('issued code is exactly 4 digits', /^\d{4}$/.test(c || ''), c);
      t('the code never appears in the response body', !known.text.includes(c));
      const row = await q1(`SELECT code_hash, code_length, max_attempts, EXTRACT(EPOCH FROM (expires_at-created_at))::int ttl FROM auth_otp_codes WHERE phone=$1 ORDER BY created_at DESC LIMIT 1`, [u.phone]);
      t('stored as keyed HMAC with code_length 4', /^h2:[0-9a-f]{64}$/.test(row.code_hash) && row.code_length === 4, row);
      t('3 attempts per code and 3-minute expiry', row.max_attempts === 3 && Math.abs(row.ttl - 180) <= 2, row);
      for (const bad of ['123456', '12345', '123', 'abcd', '12a4']) { const r = await ver(A, u.phone, bad); t(`malformed code "${bad}" refused (400, says 4-digit)`, r.status === 400 && /4-digit/.test(r.json && r.json.message), r.status); }
      const ok = await ver(A, u.phone, c); t('the correct 4-digit code signs in', ok.status === 200 && ok.json && ok.json.token, ok.status);
    });

    await section('expiry, attempts per code, replay, replacement invalidation', async () => {
      await reset(); const u = U.b;
      await req(A, u.phone); let [c1] = codes(u.phone);
      await pool.query(`UPDATE auth_otp_codes SET expires_at = NOW() - INTERVAL '1 second' WHERE phone=$1`, [u.phone]);
      const ex = await ver(A, u.phone, c1); t('an expired code is refused with the generic 401', ex.status === 401 && ex.json.code === 'OTP_INVALID', ex.status);
      await reset(); await back(u.phone, 120); await req(A, u.phone); const c2 = codes(u.phone).slice(-1)[0];
      await back(u.phone, 61); await req(A, u.phone); const c3 = codes(u.phone).slice(-1)[0];
      t('a second request after the 60 s cooldown issues a new code', c3 && c3 !== undefined && codes(u.phone).length === 3, codes(u.phone).length);
      const old = await ver(A, u.phone, c2); t('the replaced older code is refused', old.status !== 200 || c2 === c3, old.status);
      await reset(); await back(u.phone, 61); await req(A, u.phone); const c4 = codes(u.phone).slice(-1)[0];
      for (let i = 0; i < 2; i++) await ver(A, u.phone, wrong([c4]));
      await pool.query('DELETE FROM howdi_otp_guard'); // isolate the per-code cap from the cooldown
      await ver(A, u.phone, wrong([c4])); await pool.query('DELETE FROM howdi_otp_guard'); await pool.query('DELETE FROM howdi_auth_throttle');
      const capped = await ver(A, u.phone, c4); t('after 3 wrong guesses the correct code is refused', capped.status !== 200, capped.status);
      await reset(); await back(u.phone, 61); await req(A, u.phone); const c5 = codes(u.phone).slice(-1)[0];
      t('fresh code signs in', (await ver(A, u.phone, c5)).status === 200);
      const replay = await ver(B, u.phone, c5); t('replay of a consumed code is refused (other instance)', replay.status !== 200, replay.status);
    });

    await section('progressive, bounded, decaying per-phone cooldown; password sign-in unaffected', async () => {
      await reset(); const u = U.c; await req(A, u.phone); const [c] = codes(u.phone);
      const s = []; for (let i = 0; i < 3; i++) s.push(await ver(A, u.phone, wrong([c])));
      t('third wrong guess starts a cooldown (429 OTP_COOLDOWN, Retry-After ~300 s)', s[2].status === 429 && s[2].json.code === 'OTP_COOLDOWN' && Number(s[2].retry) > 240 && Number(s[2].retry) <= 300, [s.map((x) => x.status), s[2].retry]);
      const during = await ver(B, u.phone, c); t('even the correct code is refused during the cooldown (other instance)', during.status === 429, during.status);
      const issued = codes(u.phone).length; await back(u.phone, 61); await req(A, u.phone);
      t('no new code is issued during the cooldown', codes(u.phone).length === issued, codes(u.phone).length);
      const g1 = await q1('SELECT step, EXTRACT(EPOCH FROM (locked_until-NOW()))::int left FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(u.phone)]);
      t('first cooldown is 5 minutes', g1 && g1.step === 1 && g1.left > 280 && g1.left <= 300, g1);
      const pw = await call(A, 'POST', '/api/auth/login', { email: u.email, password: u.password });
      t('DoS bound: password sign-in still works during the OTP cooldown (and lifts it)', pw.status === 200 && pw.json && pw.json.token && !(await q1('SELECT 1 x FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(u.phone)])), pw.status);
      await pool.query('DELETE FROM howdi_auth_throttle'); await back(u.phone, 3600); await req(A, u.phone); const cx = codes(u.phone).slice(-1)[0];
      for (let i = 0; i < 3; i++) await ver(A, u.phone, wrong([cx]));
      await pool.query(`UPDATE howdi_otp_guard SET locked_until = NOW() - INTERVAL '1 second' WHERE key_hash=$1`, [guardHash(u.phone)]); await pool.query('DELETE FROM howdi_auth_throttle');
      await back(u.phone, 61); await req(A, u.phone); const [, c2] = codes(u.phone).slice(-2);
      for (let i = 0; i < 3; i++) await ver(A, u.phone, wrong([c2 || c]));
      const g2 = await q1('SELECT step, locked_until, EXTRACT(EPOCH FROM (reauth_until-NOW()))::int reauth FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(u.phone)]);
      t('second cooldown turns into a password re-authentication requirement (bounded 24 h)', g2.step === 2 && g2.reauth > 86000 && g2.reauth <= 86400, g2);
      await pool.query('DELETE FROM howdi_auth_throttle');
      const ra = await ver(B, u.phone, '0000'); t('code sign-in answers OTP_PASSWORD_REQUIRED (other instance)', ra.status === 429 && ra.json.code === 'OTP_PASSWORD_REQUIRED', ra.json);
      const n1 = codes(u.phone).length; await back(u.phone, 3600); await req(A, u.phone); t('no code is issued while re-authentication is required', codes(u.phone).length === n1);
      const pw2 = await call(A, 'POST', '/api/auth/login', { email: u.email, password: u.password });
      t('password sign-in works and lifts the requirement', pw2.status === 200 && !(await q1('SELECT 1 x FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(u.phone)])), pw2.status);
      await pool.query('DELETE FROM howdi_auth_throttle'); await back(u.phone, 3600); await req(A, u.phone); const c9 = codes(u.phone).slice(-1)[0];
      t('after the password sign-in, a fresh code works again', (await ver(A, u.phone, c9)).status === 200);
      await pool.query(`INSERT INTO howdi_otp_guard(key_hash, fails, step, last_fail_at) VALUES($1, 2, 9, NOW()) ON CONFLICT(key_hash) DO UPDATE SET fails=2, step=9, last_fail_at=NOW(), locked_until=NULL, reauth_until=NULL`, [guardHash(u.phone)]); await pool.query('DELETE FROM howdi_auth_throttle');
      await ver(A, u.phone, '0000');
      const g3 = await q1('SELECT EXTRACT(EPOCH FROM (COALESCE(reauth_until, locked_until)-NOW()))::int left FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(u.phone)]);
      t('however many failures, the restriction is bounded at 24 hours', g3.left > 0 && g3.left <= 24 * 3600, g3);
      await pool.query(`UPDATE howdi_otp_guard SET locked_until=NULL, reauth_until=NULL, fails=2, step=4, last_fail_at=NOW()-INTERVAL '25 hours' WHERE key_hash=$1`, [guardHash(u.phone)]); await pool.query('DELETE FROM howdi_auth_throttle');
      await ver(A, u.phone, '0000');
      const g4 = await q1('SELECT step, fails, locked_until, reauth_until FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(u.phone)]);
      t('after 24 h without failures the history is forgiven', g4.step === 0 && g4.fails === 1 && !g4.locked_until && !g4.reauth_until, g4);
    });

    await section('distributed guessing and lockout integrity', async () => {
      await reset(); const u = U.k; await back(u.phone, 3600); await req(A, u.phone); const [ck] = codes(u.phone).slice(-1);
      const st = []; for (let i = 0; i < 30; i++) { st.push((await ver(i % 2 ? A : B, u.phone, wrong([ck]), rip())).status); if (i === 2) await pool.query(`UPDATE howdi_otp_guard SET locked_until=NOW()-INTERVAL '1 second' WHERE key_hash=$1`, [guardHash(u.phone)]); }
      const evaluated = (await q1('SELECT COALESCE(SUM(attempts),0)::int n FROM auth_otp_codes WHERE phone=$1', [u.phone])).n;
      t('one phone guessed from 30 network addresses: at most 6 guesses evaluated, then password required', evaluated <= 6 && st.slice(-5).every((x) => x === 429), [evaluated, st.join(',')]);
      await reset(); const v = U.j; await back(v.phone, 3600); await req(A, v.phone); const [cj] = codes(v.phone).slice(-1);
      const par = await Promise.all(Array.from({ length: 30 }, (_, k) => ver(k % 2 ? A : B, v.phone, wrong([cj]), rip())));
      const gv = await q1('SELECT step, reauth_until FROM howdi_otp_guard WHERE key_hash=$1', [guardHash(v.phone)]);
      t('30 parallel guesses cannot skip steps: one cooldown (step 1), no instant re-auth lock-in', gv.step === 1 && !gv.reauth_until && par.every((r) => r.status !== 200), [gv, par.map((r) => r.status).join('')]);
      await reset(); const many = []; for (let i = 0; i < 40; i++) many.push((await ver(i % 2 ? A : B, randPhone(), '1234', rip())).status);
      t('many phones × many addresses: each phone is limited separately and nothing succeeds', many.every((x) => x !== 200), many.join(''));
      const gg = await q1(`SELECT fails FROM howdi_otp_guard WHERE key_hash='__global__'`);
      t('service-wide counter records distributed failures for the breaker', gg && gg.fails >= 40, gg);
    });

    await section('account enumeration parity on verify', async () => {
      await reset(); const known = U.d.phone; const ghost = randPhone();
      const ks = [], gs = []; for (let i = 0; i < 4; i++) { ks.push(await ver(A, known, '1234')); gs.push(await ver(A, ghost, '1234')); }
      t('known phone with no live code and unknown phone give the same status sequence', JSON.stringify(ks.map((r) => r.status)) === JSON.stringify(gs.map((r) => r.status)), [ks.map((r) => r.status), gs.map((r) => r.status)]);
      t('…and byte-identical bodies', ks.every((r, i) => r.text === gs[i].text), [ks[0].text, gs[0].text]);
      await reset(); await req(A, U.e.phone); const [ce] = codes(U.e.phone); const live = await ver(A, U.e.phone, wrong([ce])); const none = await ver(A, randPhone(), '1234');
      t('a wrong guess against a live code looks exactly like a guess against no account', live.status === none.status && live.text === none.text, [live.text, none.text]);
      await reset(); const ph = U.d.phone; await back(ph, 3600); await req(A, ph); const [cd] = codes(ph);
      await pool.query(`UPDATE auth_otp_codes SET attempts = max_attempts WHERE phone=$1 AND superseded_at IS NULL`, [ph]);
      const gh = randPhone(); const us = [], ns = []; for (let i = 0; i < 4; i++) { us.push(await ver(A, ph, wrong([cd]))); ns.push(await ver(A, gh, '1234')); }
      t('a used-up code and no account give the same status sequence and bodies', us.every((r, i) => r.status === ns[i].status && r.text === ns[i].text), [us.map((r) => r.status), ns.map((r) => r.status)]);
    });

    await section('request caps (60 s, 5/hour, 10/day) and generic responses', async () => {
      await reset(); const u = U.f;
      const a = await req(A, u.phone); const b = await req(B, u.phone);
      t('two requests inside 60 s (two instances) issue one code', codes(u.phone).length === 1, codes(u.phone).length);
      t('throttled request still returns the identical generic response', a.text === b.text);
      await pool.query(`INSERT INTO auth_otp_codes(phone, code_hash, purpose, max_attempts, expires_at, created_at, code_length, superseded_at)
        SELECT $1, 'h2:x', 'login', 3, NOW(), NOW() - (g * INTERVAL '5 minutes') - INTERVAL '61 seconds', 4, NOW() FROM generate_series(1,4) g`, [u.phone]);
      const n0 = codes(u.phone).length; await req(A, u.phone);
      t('6th request inside an hour issues nothing', codes(u.phone).length === n0, codes(u.phone).length);
      const v = U.g;
      await pool.query(`INSERT INTO auth_otp_codes(phone, code_hash, purpose, max_attempts, expires_at, created_at, code_length, superseded_at)
        SELECT $1, 'h2:x', 'login', 3, NOW(), NOW() - INTERVAL '2 hours' - (g * INTERVAL '1 hour'), 4, NOW() FROM generate_series(1,10) g`, [v.phone]);
      await req(A, v.phone); t('11th request inside a day issues nothing', codes(v.phone).length === 0, codes(v.phone).length);
    });

    await section('rate-limit bypass attempts', async () => {
      await reset(); const u = U.h; await req(A, u.phone); const [c] = codes(u.phone);
      const forms = ['+91' + u.phone, '0' + u.phone, '91 ' + u.phone.slice(0, 5) + ' ' + u.phone.slice(5)];
      const st = []; for (const f of forms) st.push((await ver(A, f, wrong([c]))).status);
      t('phone formatting variants share one guard (3rd variant hits the cooldown)', st[2] === 429, st);
      t('the correct code is refused after variant guessing', (await ver(B, u.phone, c)).status !== 200);
      await reset(); const st2 = []; for (let i = 0; i < 25; i++) st2.push((await ver(A, randPhone(), '1234')).status);
      t('per-network limit: guesses across many phones are blocked after 20 in 15 min', st2.slice(20).every((s) => s === 429), st2.slice(15));
      await reset(); const many = await Promise.all(Array.from({ length: 30 }, () => ver(A, randPhone(), '1234')));
      t('parallel burst cannot exceed the per-network limit (≥10 of 30 blocked)', many.filter((r) => r.status === 429).length >= 10, many.map((r) => r.status).join(''));
    });

    await section('concurrency across two instances', async () => {
      await reset(); const u = U.i; await back(u.phone, 3600); await req(A, u.phone); const c = codes(u.phone).slice(-1)[0];
      const burst = await Promise.all(Array.from({ length: 20 }, (_, k) => ver(k % 2 ? A : B, u.phone, wrong([c]))));
      t('20 parallel wrong guesses across instances: none succeeds', burst.every((r) => r.status !== 200), burst.map((r) => r.status).join(','));
      const row = await q1('SELECT attempts FROM auth_otp_codes WHERE phone=$1 ORDER BY created_at DESC LIMIT 1', [u.phone]);
      t('the code was charged at most its 3 attempts before refusal (serialised)', row.attempts <= 3, row);
      await reset(); t('the correct code is refused after the burst', (await ver(A, u.phone, c)).status !== 200);
      const v = U.j; await reset(); await back(v.phone, 3600); await req(B, v.phone); const cv = codes(v.phone).slice(-1)[0];
      const par = await Promise.all(Array.from({ length: 10 }, (_, k) => ver(k % 2 ? A : B, v.phone, cv)));
      t('10 parallel correct verifications across instances: exactly one succeeds', par.filter((r) => r.status === 200).length === 1, par.map((r) => r.status + ':' + ((r.json && r.json.code) || '')).join(','));
    });

    await section('service-wide breaker is bounded', async () => {
      await reset();
      await pool.query(`INSERT INTO howdi_otp_guard(key_hash, fails, window_start, last_fail_at) VALUES('__global__', 300, NOW(), NOW())`);
      await ver(A, randPhone(), '1234');
      const g = await q1(`SELECT EXTRACT(EPOCH FROM (locked_until-NOW()))::int left FROM howdi_otp_guard WHERE key_hash='__global__'`);
      t('more than 300 failures in 5 min pauses code sign-in for at most 5 minutes', g.left > 0 && g.left <= 300, g);
      await pool.query('DELETE FROM howdi_auth_throttle');
      const k = U.i; const blocked = await ver(B, k.phone, '1234');
      t('during the pause code verification answers 429 (other instance)', blocked.status === 429, blocked.status);
      const pw = await call(A, 'POST', '/api/auth/login', { email: k.email, password: k.password });
      t('password sign-in is unaffected by the breaker', pw.status === 200, pw.status);
    });

    await section('alert-only service-wide breaker (production behaviour)', async () => {
      await reset(); const C = await boot({ HOWDI_OTP_GLOBAL_MODE: 'alert' });
      await pool.query(`INSERT INTO howdi_otp_guard(key_hash, fails, window_start, last_fail_at) VALUES('__global__', 300, NOW(), NOW())`);
      const r1 = await ver(C, randPhone(), '1234');
      const g = await q1(`SELECT fails, locked_until FROM howdi_otp_guard WHERE key_hash='__global__'`);
      t('alert mode: crossing the threshold pauses nothing', !g.locked_until && r1.status === 401, [g, r1.status]);
      const u = U.f; await back(u.phone, 3600); await pool.query('DELETE FROM howdi_auth_throttle'); await req(C, u.phone); const cf = codes(u.phone).slice(-1)[0];
      t('alert mode: a correct code still works for everyone during the alert', (await ver(C, u.phone, cf)).status === 200);
      await sleep(300); t('alert mode: one security alert is logged, with no phone number or code', /OTP-4 SECURITY ALERT/.test(C.log) && !C.log.includes(cf) && !C.log.includes(u.phone), C.log.slice(-300));
      const st = []; for (let i = 0; i < 3; i++) st.push((await ver(C, U.g.phone, '0000')).status);
      t('alert mode: per-phone cooldown still enforced', st[2] === 429, st);
    });

    await section('6-digit transition', async () => {
      await reset(); const u = U.e; const legacy = '123456';
      const h = 'h2:' + crypto.createHmac('sha256', SECRET).update(`otp:v2:login:${u.phone}:${legacy}`).digest('hex');
      await pool.query(`UPDATE auth_otp_codes SET superseded_at=NOW() WHERE phone=$1 AND superseded_at IS NULL`, [u.phone]);
      await pool.query(`INSERT INTO auth_otp_codes(phone, code_hash, purpose, max_attempts, expires_at) VALUES($1,$2,'login',5,NOW()+INTERVAL '4 minutes')`, [u.phone, h]);
      const r6 = await ver(A, u.phone, legacy); t('a live pre-change 6-digit code cannot be used (400 malformed)', r6.status === 400, r6.status);
      await ver(A, u.phone, '1234');
      const left = await q1(`SELECT count(*)::int n FROM auth_otp_codes WHERE phone=$1 AND code_length IS NULL AND superseded_at IS NULL AND consumed_at IS NULL`, [u.phone]);
      t('the legacy 6-digit row is retired on the next verification', left.n === 0, left);
    });

    await section('no OTP values in server logs or egress', async () => {
      const all = codes('') ; const issued = fs.readFileSync(OTP_FILE, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      const leaked = issued.filter((x) => (A.log + B.log).includes(`"${x.code}"`) || new RegExp(`code[^\\n]{0,20}${x.code}`).test(A.log + B.log));
      t('no issued code appears in either server log', leaked.length === 0, leaked.slice(0, 3));
      let eg = ''; try { eg = fs.readFileSync(EGRESS, 'utf8'); } catch { } t('no outbound network calls (no SMS / WhatsApp provider)', !eg, eg.slice(0, 200));
      void all;
    });
  } finally {
    for (const s of servers) s.proc.kill(); await sleep(800);
    await pool.end(); await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`).catch(() => {}); await admin.end();
    console.log(`otp4-pg: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
  }
})().catch((e) => { console.log('CRASH', e); process.exit(1); });
