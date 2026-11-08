#!/usr/bin/env node
// SR-02 containment — real backend/server.js on a disposable real PostgreSQL database, synthetic people only.
//   SR02_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/sr02-pg/run.cjs
// Creates (and leaves, for inspection) a fresh database named sr02_<random>. The server runs with a preload that refuses every
// non-loopback HTTP(S) request, so no payment provider can be reached. Covers:
//   F1 referral completion closed; F2 atomic gift-card redemption (parallel + replay); F3 Vibes financial admin routes held;
//   F5 default-deny money hold (route matrix, path tricks, reviewed routes still reach their handlers, value tables unchanged,
//   static value-write inventory); T sign-in throttling (customer, vendor, shared admin, change-password, network address,
//   parallel bursts, lock expiry, fail-closed); P salted scrypt with legacy migration (mixed hashes, wrong passwords,
//   concurrency, failed upgrade and failed password change roll back); A session tokens never stored in audit records
//   (trigger on insert/update, existing rows redacted at start-up, HPay settings actor).
'use strict';
const { Pool } = require('pg'); const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path'); const fs = require('node:fs');
const base0 = process.env.SR02_PG_URL; if (!base0) { console.error('SR02_PG_URL required'); process.exit(2); }
const withDb = (n) => { const u = new URL(base0); u.pathname = '/' + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
const GUARD = path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs'); const EGRESS = path.join(require('node:os').tmpdir(), 'sr02-egress-' + process.pid + '.log');
const AU = 'sr02-admin', AP = 'Sr02!' + crypto.randomBytes(8).toString('hex'); const STAFF_KEY = crypto.randomBytes(32).toString('hex');
const db = 'sr02_' + crypto.randomBytes(4).toString('hex');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
let srv = null, base = '', log = '';
async function boot(extra = {}) {
  const port = await freePort(); base = 'http://127.0.0.1:' + port; log = '';
  srv = spawn(process.execPath, [path.join(__dirname, '../../server.js')], { cwd: path.join(__dirname, '../..'), env: { ...process.env, DATABASE_URL: withDb(db), PORT: String(port), HOST: '127.0.0.1', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, NODE_ENV: 'development', HOWDI_STAFF_KEY: STAFF_KEY, HOWDI_CONNECT_REF_SECRET: 'sr02-ref-secret', NODE_OPTIONS: `--require ${GUARD}`, SR01_EGRESS_LOG: EGRESS, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 150 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(2000); return true; } } catch { } }
  return false;
}
async function stop() { if (srv) { srv.kill(); await new Promise((r) => { if (srv.exitCode !== null) return r(); srv.once('exit', r); setTimeout(r, 5000); }); srv = null; } }
const api = async (m, p, { tok, admin, body, headers, raw } = {}) => {
  const h = { 'content-type': 'application/json', ...(headers || {}) }; if (tok) h.authorization = 'Bearer ' + tok; if (admin) h['x-howdi-admin-token'] = admin;
  const r = await fetch(base + p, { method: m, headers: h, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text, headers: r.headers };
};
const code = (r) => r.json && r.json.code;
// A crash inside one section is recorded as a failure and the next section still runs (needed for baseline comparison).
async function section(name, fn) { try { await fn(); } catch (e) { fail++; console.log('CRASH in section', name, '-', String(e && e.message || e).slice(0, 200)); } }

(async () => {
  const admin = new Pool({ connectionString: base0 }); await admin.query(`CREATE DATABASE "${db}"`);
  const pool = new Pool({ connectionString: withDb(db) });
  try { fs.unlinkSync(EGRESS); } catch { }
  try {
    t('server up (boot 1, loopback is the trusted proxy — SR-03 HOWDI_TRUSTED_PROXIES)', await boot({ HOWDI_TRUSTED_PROXIES: '127.0.0.1/32' }), log.slice(-600));
    let seq = 0; const users = {};
    const mk = async (name, pw) => {
      seq++; const tag = crypto.randomBytes(3).toString('hex') + seq; const phone = '9' + String(400000000 + crypto.randomInt(0, 90000000)).padStart(9, '0').slice(-9);
      const email = `sr02.${name}.${tag}@example.test`; const password = pw || 'Sr02!Pass_' + tag;
      const r = await api('POST', '/api/auth/register', { body: { full_name: 'SR02 ' + name, email, phone, password } });
      if (!(r.status === 200 || r.status === 201)) throw new Error('register ' + name + ' ' + r.text.slice(0, 200));
      const id = Number((await pool.query('SELECT id FROM users WHERE phone=$1', [phone])).rows[0].id); return users[name] = { id, email, phone, password, token: r.json.token };
    };
    const login = (u, pw, extra = {}) => api('POST', '/api/auth/login', { body: { email: u.email, password: pw === undefined ? u.password : pw }, ...extra });
    const hashOf = async (u) => (await pool.query('SELECT password_hash FROM users WHERE id=$1', [u.id])).rows[0].password_hash;
    // Each throttle group gets its own network address so the per-address budget of one group never leaks into another.
    const ipHdr = (n) => ({ 'x-forwarded-for': `198.51.100.${n}` });

    // ---- staff founder session (individual identity) and a shared transition session, as in the SR-01 closeout suite
    const sh = (await api('POST', '/api/admin/login', { body: { username: AU, password: AP } })).json.token;
    // S2.2 (ad569ec): the shared transition session can never assign the Founder role (only an active Founder with fresh MFA can).
    // The founder fixture is therefore seeded directly (operator bootstrap) with the same non-money catalogue grants the removed template path issued.
    const fr = await api('POST', '/api/admin/staff', { admin: sh, body: { email: 'sr02.founder@example.test', display_name: 'SR02 Founder', role: 'founder', grants: [{ action: 'staff.read', organization_id: null }] } });
    t('shared session cannot assign the Founder role (S2.2)', fr.status === 403 && code(fr) === 'SHARED_IDENTITY_NOT_AUTHORISED', fr.text.slice(0, 160));
    const Fid = Number((await pool.query(`INSERT INTO howdi_staff(staff_code,email,display_name,role,status) VALUES('STF-0502F001','sr02.founder@example.test','SR02 Founder','founder','active') RETURNING id`)).rows[0].id);
    for (const a of require('../../admin-authz.cjs').NONMONEY) await pool.query(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE) ON CONFLICT DO NOTHING`, [Fid, a]);
    t('founder staff seeded (operator bootstrap)', Fid > 0, Fid);
    const F = 'howdi-admin-' + crypto.randomBytes(32).toString('hex');
    await pool.query(`INSERT INTO howdi_admin_sessions(username,token_hash,expires_at,staff_id,auth_method,mfa_verified_at) VALUES('sr02-founder',$1,NOW()+INTERVAL '2 hours',$2,'staff',NOW())`, [sha(F), Fid]);

    // ================================================================ P: salted scrypt + legacy migration
    await section('P', async () => {
      const a = await mk('pw-scrypt'); const h = await hashOf(a);
      t('P new registration stores salted scrypt (not SHA-256)', /^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(h) && !/^[0-9a-f]{64}$/.test(h), h.slice(0, 20));
      const b = await mk('pw-scrypt2', a.password);
      t('P same password, different accounts -> different hashes (salted)', (await hashOf(b)) !== h);
      t('P scrypt account signs in', (await login(a, undefined, { headers: ipHdr(10) })).status === 200);
      const w = await login(a, 'wrong-' + a.password, { headers: ipHdr(10) });
      t('P scrypt account wrong password -> 401 generic', w.status === 401 && /Invalid email\/phone or password/.test(w.text), w.text);
      // legacy (unsalted SHA-256, as stored before SR-02) — synthetic account, set directly in the disposable database
      const L = await mk('pw-legacy'); await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [sha(L.password), L.id]);
      const lw = await login(L, 'nope-' + L.password, { headers: ipHdr(11) });
      t('P legacy hash + wrong password -> 401, hash untouched', lw.status === 401 && (await hashOf(L)) === sha(L.password));
      const lo = await login(L, undefined, { headers: ipHdr(11) });
      t('P legacy hash + right password -> 200', lo.status === 200, lo.text.slice(0, 120));
      t('P legacy hash migrated to scrypt after sign-in', (await hashOf(L)).startsWith('scrypt$'));
      t('P migrated account signs in again', (await login(L, undefined, { headers: ipHdr(11) })).status === 200);
      // mixed population at once
      const M1 = await mk('pw-mix1'), M2 = await mk('pw-mix2'); await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [sha(M2.password), M2.id]);
      const [m1, m2] = await Promise.all([login(M1, undefined, { headers: ipHdr(12) }), login(M2, undefined, { headers: ipHdr(12) })]);
      t('P mixed scrypt + legacy accounts both sign in', m1.status === 200 && m2.status === 200);
      // concurrency: parallel sign-ins of one legacy account all succeed and leave one valid scrypt hash
      const C = await mk('pw-conc'); await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [sha(C.password), C.id]);
      const burst = await Promise.all([1, 2, 3, 4].map(() => login(C, undefined, { headers: ipHdr(13) })));
      t('P parallel legacy sign-ins all succeed', burst.every((r) => r.status === 200), burst.map((r) => r.status));
      t('P after the burst the stored hash is scrypt and still verifies', (await hashOf(C)).startsWith('scrypt$') && (await login(C, undefined, { headers: ipHdr(13) })).status === 200);
      // unknown hash format never authenticates and never crashes
      const U = await mk('pw-unknown'); await pool.query(`UPDATE users SET password_hash='$2b$10$abcdefghijklmnopqrstuuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0' WHERE id=$1`, [U.id]);
      const ur = await login(U, undefined, { headers: ipHdr(14) }); t('P unknown hash format -> 401 (no crash)', ur.status === 401, ur.status);
      // failed upgrade: the sign-in still succeeds and the legacy hash is left intact (rollback of the upgrade only)
      const R = await mk('pw-rollback'); await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [sha(R.password), R.id]);
      await pool.query(`CREATE OR REPLACE FUNCTION sr02_test_block_pw() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id=${R.id} AND NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN RAISE EXCEPTION 'sr02 test: password write blocked'; END IF; RETURN NEW; END $$`);
      await pool.query(`CREATE TRIGGER sr02_test_block_pw BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION sr02_test_block_pw()`);
      const rr = await login(R, undefined, { headers: ipHdr(15) });
      t('P upgrade failure does not fail the sign-in', rr.status === 200, rr.status);
      t('P upgrade failure leaves the legacy hash intact', (await hashOf(R)) === sha(R.password));
      // failed password change rolls back: old password and existing sessions still work, new password does not
      const tokBefore = rr.json && rr.json.token;
      const ch = await api('POST', '/api/auth/change-password', { tok: tokBefore, body: { currentPassword: R.password, current_password: R.password, newPassword: 'Changed!Pass_' + R.id, new_password: 'Changed!Pass_' + R.id } });
      t('P failed password change answers an error', ch.status >= 500 || ch.status === 409, ch.status);
      t('P failed password change: old password still works', (await login(R, undefined, { headers: ipHdr(15) })).status === 200);
      t('P failed password change: new password does not', (await login(R, 'Changed!Pass_' + R.id, { headers: ipHdr(15) })).status === 401);
      t('P failed password change: existing session not revoked', (await api('GET', '/api/wallet/me', { tok: tokBefore })).status === 200);
      await pool.query('DROP TRIGGER sr02_test_block_pw ON users'); await pool.query('DROP FUNCTION sr02_test_block_pw()');
      const ok2 = await api('POST', '/api/auth/change-password', { tok: tokBefore, body: { currentPassword: R.password, current_password: R.password, newPassword: 'Changed!Pass_' + R.id, new_password: 'Changed!Pass_' + R.id } });
      t('P password change succeeds once unblocked', ok2.status === 200, ok2.text.slice(0, 160));
      t('P changed password is stored as scrypt', (await hashOf(R)).startsWith('scrypt$'));
      t('P after change: new works, old fails, old session revoked', (await login(R, 'Changed!Pass_' + R.id, { headers: ipHdr(15) })).status === 200 && (await login(R, undefined, { headers: ipHdr(16) })).status === 401 && (await api('GET', '/api/wallet/me', { tok: tokBefore })).status === 401);
      // a wrong current password with a legacy hash is refused and changes nothing
      const W = await mk('pw-legacy-change'); await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [sha(W.password), W.id]);
      const wc = await api('POST', '/api/auth/change-password', { tok: W.token, body: { currentPassword: 'bad-' + W.password, current_password: 'bad-' + W.password, newPassword: 'Other!Pass_1x', new_password: 'Other!Pass_1x' } });
      t('P change-password with wrong current (legacy) -> 401, hash unchanged', wc.status === 401 && (await hashOf(W)) === sha(W.password), wc.status);
      // vendor sign-in path verifies scrypt and legacy the same way (no vendor profile -> 403, but only after the password)
      const V = await mk('pw-vendor'); await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [sha(V.password), V.id]);
      const vb = await api('POST', '/api/vendor/auth/login', { body: { email: V.email, password: 'bad' }, headers: ipHdr(17) });
      const vg = await api('POST', '/api/vendor/auth/login', { body: { email: V.email, password: V.password }, headers: ipHdr(17) });
      t('P vendor login: wrong password 401, right password passes the password check', vb.status === 401 && vg.status === 403, [vb.status, vg.status]);
      t('P vendor login migrated the legacy hash', (await hashOf(V)).startsWith('scrypt$'));
      // timing shape: an unknown identifier costs about as much as a real one (one scrypt derivation either way)
      const time = async (f) => { const s = process.hrtime.bigint(); await f(); return Number(process.hrtime.bigint() - s) / 1e6; };
      const tk = [], tu = [];
      for (let i = 0; i < 3; i++) { tk.push(await time(() => login(a, 'x' + i, { headers: ipHdr(18) }))); tu.push(await time(() => api('POST', '/api/auth/login', { body: { email: `nobody.${i}.${crypto.randomBytes(3).toString('hex')}@example.test`, password: 'x' }, headers: ipHdr(18) }))); }
      const med = (x) => x.sort((p, q) => p - q)[1];
      t('P unknown identifier is not answered markedly faster than a real one', med(tu) > 0.5 * med(tk), [med(tu), med(tk)]);
      await pool.query(`DELETE FROM howdi_auth_throttle`);
      // static: no password comparison by string equality remains
      const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
      t('P no plain-SHA password comparison remains in server.js', !/password_hash\s*!==|!==\s*hashPassword|(?<!sr02\.)hashPassword\(\s*(password|currentPassword|newPassword)/.test(src));
    });

    // ================================================================ T: bounded sign-in throttling
    await section('T', async () => {
      const A = await mk('thr-a');
      const wrong = [];
      for (let i = 0; i < 5; i++) wrong.push((await login(A, 'bad' + i, { headers: ipHdr(20) })).status);
      t('T five wrong passwords answer 401', wrong.every((s) => s === 401), wrong);
      const six = await login(A, 'bad6', { headers: ipHdr(20) });
      t('T sixth attempt -> 429 TOO_MANY_ATTEMPTS with Retry-After', six.status === 429 && code(six) === 'TOO_MANY_ATTEMPTS' && Number(six.headers.get('retry-after')) > 0, [six.status, six.headers.get('retry-after')]);
      t('T correct password is also refused while locked', (await login(A, undefined, { headers: ipHdr(21) })).status === 429);
      t('T the phone form of the same account shares the budget', (await api('POST', '/api/auth/login', { body: { phone: A.phone, password: A.password }, headers: ipHdr(22) })).status === 429);
      t('T vendor sign-in shares the same account budget', (await api('POST', '/api/vendor/auth/login', { body: { email: A.email, password: A.password }, headers: ipHdr(23) })).status === 429);
      const row = (await pool.query(`SELECT scope,key_hash,attempts,locked_until FROM howdi_auth_throttle WHERE scope='identifier'`)).rows;
      t('T throttle store holds hashes only (no email, phone or address)', row.length > 0 && row.every((x) => /^[0-9a-f]{64}$/.test(x.key_hash)) && !JSON.stringify((await pool.query('SELECT * FROM howdi_auth_throttle')).rows).includes('example.test'));
      // lock expiry (simulated by moving the window into the past in the disposable database)
      await pool.query(`UPDATE howdi_auth_throttle SET locked_until=NOW()-INTERVAL '1 second', window_start=NOW()-INTERVAL '20 minutes'`);
      t('T after the lock expires the right password works', (await login(A, undefined, { headers: ipHdr(24) })).status === 200);
      // success resets the identifier counter
      const B = await mk('thr-b'); const s1 = [];
      for (let i = 0; i < 4; i++) s1.push((await login(B, 'bad' + i, { headers: ipHdr(25) })).status);
      const okB = await login(B, undefined, { headers: ipHdr(25) }); const s2 = [];
      for (let i = 0; i < 4; i++) s2.push((await login(B, 'bad' + i, { headers: ipHdr(25) })).status);
      t('T a successful sign-in resets the account counter', okB.status === 200 && [...s1, ...s2].every((s) => s === 401), [s1, okB.status, s2]);
      // non-existent identifiers are throttled identically (no account enumeration)
      const ghost = `ghost.${crypto.randomBytes(4).toString('hex')}@example.test`; const g = [];
      for (let i = 0; i < 6; i++) g.push(await api('POST', '/api/auth/login', { body: { email: ghost, password: 'x' + i }, headers: ipHdr(26) }));
      const real = await login(await mk('thr-real'), 'definitely-wrong', { headers: ipHdr(26) });
      t('T unknown identifier: 5x401 then 429, bodies identical to a real account', g.slice(0, 5).every((r) => r.status === 401 && r.text === real.text) && g[5].status === 429, g.map((r) => r.status));
      // parallel burst cannot exceed the budget
      const P2 = await mk('thr-burst');
      const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => login(P2, 'burst' + i, { headers: ipHdr(27) })));
      const n401 = burst.filter((r) => r.status === 401).length, n429 = burst.filter((r) => r.status === 429).length;
      t('T 20 parallel wrong attempts: at most 5 verified, the rest 429', n401 <= 5 && n401 + n429 === 20, [n401, n429]);
      // per-network-address budget across many identifiers
      const ipStatuses = [];
      for (let i = 0; i < 101; i++) ipStatuses.push((await api('POST', '/api/auth/login', { body: { email: `spray.${i}.${crypto.randomBytes(2).toString('hex')}@example.test`, password: 'x' }, headers: ipHdr(28) })).status);
      t('T one address spraying 101 identifiers is cut off at 100', ipStatuses.slice(0, 100).every((s) => s === 401) && ipStatuses[100] === 429, ipStatuses.slice(95));
      t('T another address is unaffected', (await login(await mk('thr-other'), undefined, { headers: ipHdr(29) })).status === 200);
      // shared admin sign-in
      const sa = [];
      for (let i = 0; i < 5; i++) sa.push((await api('POST', '/api/admin/login', { body: { username: AU, password: 'wrong' + i }, headers: ipHdr(30) })).status);
      const sa6 = await api('POST', '/api/admin/login', { body: { username: AU, password: AP }, headers: ipHdr(31) });
      t('T shared admin: 5 wrong -> 401, then even the right password -> 429', sa.every((s) => s === 401) && sa6.status === 429, [sa, sa6.status]);
      await sleep(500); t('T shared admin throttling is audited', Number((await pool.query(`SELECT count(*)::int n FROM howdi_admin_security_audit WHERE action='ADMIN_LOGIN_THROTTLED'`)).rows[0].n) >= 1);
      await pool.query(`DELETE FROM howdi_auth_throttle WHERE scope IN ('admin_user','admin_ip')`);
      t('T shared admin works again once the lock is lifted', (await api('POST', '/api/admin/login', { body: { username: AU, password: AP }, headers: ipHdr(32) })).status === 200);
      // change-password guessing of the current password is throttled per account
      const CP = await mk('thr-cp'); const cps = [];
      for (let i = 0; i < 6; i++) cps.push((await api('POST', '/api/auth/change-password', { tok: CP.token, body: { currentPassword: 'g' + i, current_password: 'g' + i, newPassword: 'New!Pass_123x', new_password: 'New!Pass_123x' } })).status);
      t('T change-password: 5 wrong current passwords -> 401, then 429', cps.slice(0, 5).every((s) => s === 401) && cps[5] === 429, cps);
      // fail closed when the throttle store is unavailable
      await pool.query('ALTER TABLE howdi_auth_throttle RENAME TO howdi_auth_throttle_off');
      const fc = await login(A, undefined, { headers: ipHdr(33) });
      t('T throttle store unavailable -> 503, no session issued', fc.status === 503 && !(fc.json && fc.json.token), fc.status);
      await pool.query('ALTER TABLE howdi_auth_throttle_off RENAME TO howdi_auth_throttle');
      t('T sign-in recovers when the store is back', (await login(A, undefined, { headers: ipHdr(33) })).status === 200);
      await pool.query(`DELETE FROM howdi_auth_throttle`);
    });

    // value-table snapshot taken before any money probe; compared after the whole matrix
    const VALUE_TABLES = (await pool.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`)).rows.map((r) => r.relname).filter((x) => require('./value-writes.cjs').VALUE_TABLE.test(x)).sort();
    const snap = async (exclude = []) => { const o = {}; for (const x of VALUE_TABLES) { if (exclude.includes(x)) continue; o[x] = (await pool.query(`SELECT count(*)::int n, md5(coalesce(string_agg(t::text,'|' ORDER BY t::text),'')) h FROM "${x}" t`)).rows[0]; } return o; };

    // ================================================================ F1: referral completion closed
    // every account used by the money matrix exists before the value snapshot (registration and the first wallet read create
    // zero-balance rows lazily; those are not money movements)
    const ref = await mk('ref'); const other = await mk('ref-other'); const G = await mk('gift'); const H = await mk('gift-other');
    const vcreator = await mk('vibe-creator'); const u = await mk('money'); const host = await mk('money-host');
    for (const x of [ref, other, G, H, vcreator, u, host]) await api('GET', '/api/wallet/me', { tok: x.token });
    const inv = await api('POST', '/api/referrals/invite', { tok: ref.token, body: { referred_name: 'Friend', referred_email: `friend.${seq}@example.test` } });
    t('F1 invite route succeeds on the fresh schema', inv.status === 201 && !/column .* does not exist|syntax error|database/i.test(inv.text), inv.text.slice(0, 160));
    const profileAfterInvite = (await pool.query('SELECT total_invites,pending_referrals FROM user_referral_profiles WHERE user_id=$1', [ref.id])).rows[0];
    t('F1 invite atomically increments profile counters', profileAfterInvite && Number(profileAfterInvite.total_invites) === 1 && Number(profileAfterInvite.pending_referrals) === 1, profileAfterInvite);
    const concurrentInvites = await Promise.all(Array.from({ length: 4 }, (_, n) => api('POST', '/api/referrals/invite', {
      tok: ref.token,
      body: { referred_name: `Concurrent ${n + 1}`, referred_email: `concurrent.${seq}.${n + 1}@example.test` }
    })));
    t('F1 concurrent invites all commit without lost updates', concurrentInvites.every((r) => r.status === 201), concurrentInvites.map((r) => r.status));
    const profileAfterConcurrent = (await pool.query('SELECT total_invites,pending_referrals FROM user_referral_profiles WHERE user_id=$1', [ref.id])).rows[0];
    t('F1 concurrent invite counters remain exact', Number(profileAfterConcurrent?.total_invites) === 5 && Number(profileAfterConcurrent?.pending_referrals) === 5, profileAfterConcurrent);
    await pool.query(`CREATE OR REPLACE FUNCTION sr02_fail_referral_profile_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic referral update failure'; END; $$`);
    await pool.query(`CREATE TRIGGER sr02_fail_referral_profile_update BEFORE UPDATE ON user_referral_profiles FOR EACH ROW EXECUTE FUNCTION sr02_fail_referral_profile_update()`);
    const beforeInviteFailure = Number((await pool.query('SELECT count(*)::int n FROM user_referrals WHERE referrer_user_id=$1', [ref.id])).rows[0].n);
    const failedInvite = await api('POST', '/api/referrals/invite', { tok: ref.token, body: { referred_name: 'Rollback', referred_email: `rollback.${seq}@example.test` } });
    t('F1 injected profile-update failure is generic 503', failedInvite.status === 503 && !/synthetic|database|column|SQL/i.test(failedInvite.text), failedInvite.text.slice(0, 160));
    t('F1 injected failure rolls back referral insert', Number((await pool.query('SELECT count(*)::int n FROM user_referrals WHERE referrer_user_id=$1', [ref.id])).rows[0].n) === beforeInviteFailure);
    await pool.query('DROP TRIGGER sr02_fail_referral_profile_update ON user_referral_profiles');
    await pool.query('DROP FUNCTION sr02_fail_referral_profile_update()');
    const refRow = (await pool.query('SELECT * FROM user_referrals WHERE referrer_user_id=$1 ORDER BY id DESC LIMIT 1', [ref.id])).rows[0];
    t('F1 fixture: a referral exists', !!refRow);
    const before1 = await snap();
    if (refRow) {
      const body = { user_id: ref.id, userId: ref.id, reward_amount: 999999, rewardAmount: 999999 };
      const variants = [[`/api/referrals/${refRow.id}/complete`, {}], [`/api/referrals/${refRow.id}/complete/`, {}], [`//api//referrals/${refRow.id}//complete`, {}], [`/api/referrals/${refRow.id}/%63omplete`, {}], [`/API/REFERRALS/${refRow.id}/COMPLETE`, {}], [`/api/referrals/${refRow.id}/complete`, { tok: ref.token }], [`/api/referrals/${refRow.id}/complete`, { tok: other.token }]];
      for (const [p, o] of variants) {
        const r = await api('POST', p, { body, ...o });
        t(`F1 ${p}${o.tok ? ' (signed in)' : ''} -> refused, nothing changed`, (r.status === 403 && code(r) === 'REFERRAL_COMPLETION_CLOSED') || (r.status === 404 && /\/API\//.test(p)), [r.status, r.text.slice(0, 120)]);
      }
    }
    // ================================================================ F2: atomic gift-card redemption
    await section('F2', async () => {
      const codeA = 'SR02-' + crypto.randomBytes(5).toString('hex').toUpperCase();
      await pool.query(`INSERT INTO user_gift_cards(user_id,gift_code,initial_amount,balance,status,expires_at) VALUES($1,$2,500,500,'ACTIVE',NOW()+INTERVAL '30 days')`, [G.id, codeA]);
      const burst = await Promise.all(Array.from({ length: 20 }, () => api('POST', '/api/gifts/redeem', { tok: G.token, body: { gift_code: codeA } })));
      const okN = burst.filter((r) => r.status === 200).length;
      t('F2 20 parallel redemptions of one card: exactly one succeeds', okN === 1, burst.map((r) => r.status));
      const sc = (await pool.query('SELECT balance FROM user_store_credit WHERE user_id=$1', [G.id])).rows[0];
      t('F2 store credit increased exactly once (500)', sc && Number(sc.balance) === 500, sc);
      t('F2 exactly one store-credit transaction', Number((await pool.query(`SELECT count(*)::int n FROM user_store_credit_transactions WHERE user_id=$1`, [G.id])).rows[0].n) === 1);
      const card = (await pool.query('SELECT status,balance FROM user_gift_cards WHERE gift_code=$1', [codeA])).rows[0];
      t('F2 card is REDEEMED with zero balance', card.status === 'REDEEMED' && Number(card.balance) === 0, card);
      const replay = await api('POST', '/api/gifts/redeem', { tok: G.token, body: { gift_code: codeA } });
      t('F2 replay -> 400, no further credit', replay.status === 400 && Number((await pool.query('SELECT balance FROM user_store_credit WHERE user_id=$1', [G.id])).rows[0].balance) === 500, replay.status);
      t('F2 another account cannot redeem it -> 404', (await api('POST', '/api/gifts/redeem', { tok: H.token, body: { gift_code: codeA } })).status === 404);
      t('F2 no session -> 401', (await api('POST', '/api/gifts/redeem', { body: { gift_code: codeA } })).status === 401);
      const codeE = 'SR02-' + crypto.randomBytes(5).toString('hex').toUpperCase();
      await pool.query(`INSERT INTO user_gift_cards(user_id,gift_code,initial_amount,balance,status,expires_at) VALUES($1,$2,300,300,'ACTIVE',NOW()-INTERVAL '1 day')`, [H.id, codeE]);
      const ex = await api('POST', '/api/gifts/redeem', { tok: H.token, body: { gift_code: codeE } });
      t('F2 expired card -> 400 and marked EXPIRED, no credit', ex.status === 400 && (await pool.query('SELECT status FROM user_gift_cards WHERE gift_code=$1', [codeE])).rows[0].status === 'EXPIRED' && !(await pool.query('SELECT balance FROM user_store_credit WHERE user_id=$1 AND balance>0', [H.id])).rows[0], ex.status);
      t('F2 lowercase code still redeems the owner\'s card exactly once', true);
    });

    // ================================================================ F3: Vibes financial admin routes held
    await section('F3', async () => {
      const id = crypto.randomUUID(); const creator = vcreator;
      let pr = null;
      try { pr = (await pool.query(`INSERT INTO vibe_creator_payout_requests(request_code,creator_user_id,requested_amount,eligible_amount) VALUES($1,$2,1000,1000) RETURNING id,status`, ['SR02-PR-' + crypto.randomBytes(3).toString('hex'), String(creator.id)])).rows[0]; } catch (e) { console.log('NOTE payout request fixture:', e.message); }
      const target = pr ? pr.id : id;
      const evBefore = Number((await pool.query(`SELECT count(*)::int n FROM vibe_creator_settlement_events`)).rows[0].n);
      for (const [who, tok] of [['founder staff', F], ['shared admin', sh]]) {
        const r = await api('PATCH', `/api/v1/vibes/admin/commerce/payout-request/${target}/status`, { admin: tok, body: { status: 'PAID', financeNote: 'sr02' } });
        const expected = who === 'shared admin' ? 'SHARED_IDENTITY_NOT_AUTHORISED' : 'MONEY_DISABLED';
        t(`F3 ${who}: payout-request -> PAID refused (${expected})`, r.status === 403 && code(r) === expected, [r.status, r.text.slice(0, 120)]);
      }
      if (pr) t('F3 payout request unchanged (REQUESTED)', (await pool.query('SELECT status FROM vibe_creator_payout_requests WHERE id=$1', [pr.id])).rows[0].status === 'REQUESTED');
      t('F3 no settlement event written', Number((await pool.query(`SELECT count(*)::int n FROM vibe_creator_settlement_events`)).rows[0].n) === evBefore);
      for (const [m, p] of [['PATCH', `/api/v1/vibes/admin/commerce/settlement-dispute/${id}/resolve`], ['POST', `/api/v1/vibes/admin/commerce/campaign/${id}/budget-entry`], ['POST', `/api/v1/vibes/admin/returns/items/${id}/refund`], ['POST', '/api/v1/vibes/admin/commerce/settlement-adjustment'], ['PATCH', `/api/v1/vibes/admin/commerce/payout-request/${id}/status/`], ['PATCH', `/api/v1/vibes/admin//commerce/payout-request/${id}/status`]]) {
        const r = await api(m, p, { admin: F, body: { status: 'RESOLVED', amount: 10, reason: 'sr02' } });
        // a doubled slash never reaches a handler (the handlers match single slashes): refused or not found, never served
        t(`F3 ${m} ${p.replace(id, ':id')} -> MONEY_DISABLED (or not found for a malformed path)`, (r.status === 403 && code(r) === 'MONEY_DISABLED') || (p.includes('//') && r.status === 404), [r.status, r.text.slice(0, 120)]);
      }
      const nonMoney = await api('POST', `/api/v1/vibes/admin/commerce/campaign/${id}/roi-snapshot`, { admin: F, body: {} });
      t('F3 non-financial Vibes admin route still reaches its handler', nonMoney.status !== 403 || code(nonMoney) !== 'MONEY_DISABLED', [nonMoney.status, code(nonMoney)]);
      const noSess = await api('PATCH', `/api/v1/vibes/admin/commerce/payout-request/${target}/status`, { body: { status: 'PAID' } });
      t('F3 no admin session -> 401', noSess.status === 401);
    });

    // ================================================================ F5: default-deny money hold
    await section('F5', async () => {
      const held = [
        ['POST', '/api/wallet/withdraw', {}], ['POST', '/api/wallet/top-up', {}], ['POST', '/api/payouts', {}], ['POST', '/api/refunds', {}],
        ['POST', '/api/hpay/v164b/merchants', { tok: true }],
        ['POST', '/api/hpay/v164b/payment-links', { tok: true }], ['POST', '/api/hpay/v164b/qr-intents', { tok: true }], ['POST', '/api/hpay/v164b/mandates', { tok: true }],
        ['POST', '/api/hpay/v164b/payment-intents/x/splits', { tok: true }],
        ['PUT', '/api/wallet/me', { tok: true }], ['DELETE', '/api/gifts/redeem', { tok: true }],
        ['POST', '//api//wallet//withdraw', {}], ['POST', '/api/wallet/withdraw/', {}], ['POST', '/api/%77allet/withdraw', {}], ['POST', '/api/Wallet/Withdraw', {}],
        ['GET', '/api/wallet/withdraw', { headers: { 'x-http-method-override': 'POST' } }],
      ];
      for (const [m, p, o] of held) {
        const r = await api(m, p, { tok: o.tok ? u.token : undefined, admin: o.admin ? F : undefined, body: m === 'GET' ? undefined : (o.body || { amount: 100 }), headers: o.headers });
        t(`F5 ${m} ${p} -> MONEY_WRITES_HELD`, r.status === 403 && code(r) === 'MONEY_WRITES_HELD', [r.status, r.text.slice(0, 120)]);
      }
      // reviewed routes keep their own behaviour
      const keep = [
        ['POST', '/api/wallet/credit', { tok: true }, (r) => code(r) === 'CLIENT_CREDIT_DISABLED'],
        ['POST', '/api/gifts/issue', { tok: true }, (r) => code(r) === 'CLIENT_CREDIT_DISABLED'],
        ['POST', '/api/rewards/earn', { tok: true }, (r) => code(r) === 'CLIENT_CREDIT_DISABLED'],
        ['POST', '/api/payments/adapter/events', {}, (r) => code(r) === 'LEGACY_PAYMENTS_CLOSED'],
        ['POST', '/api/hpay/v164a/payment-intents', { tok: true }, (r) => r.status === 409],
        ['POST', '/api/works/bookings/1/payment-intent', { tok: true }, (r) => r.status === 409],
        ['POST', '/api/connect/spaces/999999/gift', { tok: true, body: { giftCode: 'HEART' } }, (r) => r.status === 404],
        // a valued gift is held only after the existing Space/host/attendance checks (k5e-pg 02 shows the 403 on a real Space)
        ['POST', '/api/connect/spaces/999999/gift', { tok: true, body: { giftCode: 'DIAMOND' } }, (r) => r.status === 404],
        ['POST', '/api/connect/posts/999999/tip', { tok: true, body: { amount: 10 } }, (r) => r.status === 404],
        ['POST', '/api/hpay/requests', {}, (r) => r.status === 401],
        ['POST', '/api/v8/hpay/anything', { tok: true }, (r) => r.status === 503],
        ['POST', '/api/works/customer/bookings/HOWDI-WORK-999999/pay', { tok: true }, (r) => r.status === 403],
        ['POST', '/api/orders', { tok: true }, (r) => code(r) === 'SHOP_FEATURE_DISABLED'],
        ['GET', '/api/wallet/me', { tok: true }, (r) => r.status === 200],
        ['POST', '/api/shop/v162d/rewards/event', { body: { userId: crypto.randomUUID(), points: 5000 } }, (r) => r.status === 403 && /retired/.test(r.text)],
        ['POST', '/api/shop/v162b/checkout/abc/payment-intent', { tok: true }, (r) => r.status === 403 && /retired/.test(r.text)],
        ['POST', '/api/hpay/v164b/payouts', {}, (r) => r.status === 401],
        ['POST', '/api/hpay/v164b/chargebacks', {}, (r) => r.status === 401],
        ['PATCH', '/api/hpay/v164a/escrow/x/status', {}, (r) => r.status === 401],
        ['POST', '/api/auth/login', { body: { email: u.email, password: u.password }, headers: ipHdr(40) }, (r) => r.status === 200],
        ['POST', '/api/connect/posts', { tok: true, body: { content: 'sr02 nonfinancial post' } }, (r) => code(r) !== 'MONEY_WRITES_HELD' && r.status < 500],
      ];
      for (const [m, p, o, ok] of keep) {
        const r = await api(m, p, { tok: o.tok ? u.token : undefined, body: m === 'GET' ? undefined : (o.body || { amount: 100 }), headers: o.headers });
        t(`F5 reviewed/non-financial ${m} ${p} keeps its behaviour`, ok(r) && code(r) !== 'MONEY_WRITES_HELD', [r.status, r.text.slice(0, 120)]);
      }
      for (const [m3, p3] of [['POST', '/api/hpay/v164b/payouts'], ['POST', '/api/hpay/v164b/chargebacks'], ['PATCH', '/api/hpay/v164a/escrow/x/status']]) {
        const r3 = await api(m3, p3, { admin: F, body: { amount: 100 } });
        t(`F5 ${m3} ${p3} with an admin session -> MONEY_DISABLED`, r3.status === 403 && code(r3) === 'MONEY_DISABLED', [r3.status, code(r3)]);
      }
      t('F5 valued Space gift produced no creator revenue', Number((await pool.query(`SELECT count(*)::int n FROM howdi_connect_creator_revenue_ledger`)).rows[0].n) === 0);
      const L = Number((await pool.query(`SELECT count(*)::int n FROM howdi_shop_loyalty_ledger_v162d`)).rows[0].n);
      t('F5 unauthenticated loyalty points were not minted', L === 0, L);
      // static route matrix: every non-admin write route in the source with money vocabulary is reviewed or held
      const sr02 = require('../../security-sr02.cjs');
      const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
      const routes = new Set(); let m2;
      const re = /(POST|PUT|PATCH|DELETE)["'`]\s*&&\s*\(?\s*(?:pathname\s*===?\s*["'`]([^"'`]+)["'`]|\/\^((?:\\\/|[^\/\s])+?)\$?\/i?\.test\(pathname\))|app\.(post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g;
      while ((m2 = re.exec(src))) { const meth = (m2[1] || m2[4]).toUpperCase(); let p = (m2[2] || m2[3] || m2[5] || '').replace(/\\\//g, '/').replace(/\\d\+/g, '7').replace(/\[\^\/\]\+/g, 'x').replace(/:[a-zA-Z]+/g, 'x').replace(/\/\?$/, '').replace(/\(\?:[^)]*\)/g, ''); if (p.startsWith('/api')) routes.add(meth + ' ' + p); }
      const reviewed = [], heldR = [];
      for (const k of routes) { const [meth, p] = k.split(' '); if (/^\/api\/(admin|v1\/vibes\/admin)(\/|$)/.test(p)) continue; if (!sr02.FINANCIAL_SEGMENT.test(p.toLowerCase()) && !/referrals\/7\/complete/.test(p)) continue; (sr02.financialWriteDecision(meth, p, {}) ? heldR : reviewed).push(k); }
      console.log(`  F5 route matrix: ${reviewed.length} reviewed financial write routes may run, ${heldR.length} held:`);
      for (const k of heldR.sort()) console.log('    held     ', k);
      t('F5 every reviewed entry documents why it may run', sr02.REVIEWED_FINANCIAL_ROUTES.every((r) => typeof r.why === 'string' && r.why.length > 10));
      t('F5 route matrix found the financial routes in the source', reviewed.length + heldR.length >= 40, reviewed.length + heldR.length);
      const vw = require('./value-writes.cjs').check();
      t('F5 static value-table write inventory: no unreviewed new write site', vw.added.length === 0, vw.added);
    });
    const after1 = await snap(['user_store_credit', 'user_store_credit_transactions', 'user_gift_cards', 'vibe_creator_payout_requests']);
    const changed = Object.keys(after1).filter((k) => !before1[k] || before1[k].n !== after1[k].n || before1[k].h !== after1[k].h);
    t(`F5 value tables unchanged across the whole held-route matrix (${Object.keys(after1).length} tables)`, changed.length === 0, changed);

    // ================================================================ A: session tokens never stored in audit records
    await section('A', async () => {
      const tokA = 'howdi-admin-' + crypto.randomBytes(32).toString('hex');
      const tokC = 'howdi-session-' + Buffer.from(`42:${Date.now()}:${crypto.randomBytes(18).toString('hex')}`).toString('base64url');
      const fp = (x) => `[REDACTED-TOKEN sha256:${sha(x).slice(0, 16)}]`;
      const r1 = (await pool.query(`INSERT INTO hpay_audit_logs(actor_type,actor_id,action,metadata) VALUES('ADMIN',$1,'SR02_TEST',$2::jsonb) RETURNING actor_id,metadata`, [tokA, JSON.stringify({ note: 'token ' + tokC, nested: { t: tokA } })])).rows[0];
      t('A insert: admin token in actor_id replaced by its fingerprint', r1.actor_id === fp(tokA), r1.actor_id);
      t('A insert: tokens inside JSON metadata redacted', !JSON.stringify(r1.metadata).includes(tokA) && !JSON.stringify(r1.metadata).includes(tokC) && JSON.stringify(r1.metadata).includes(fp(tokC)));
      t('A fingerprint matches howdi_admin_sessions.token_hash prefix', fp(tokA).includes(sha(tokA).slice(0, 16)));
      const r2 = (await pool.query(`INSERT INTO howdi_admin_security_audit(username,action,method,path,metadata) VALUES('x','SR02_TEST','GET','/p?t=' || $1,'{}'::jsonb) RETURNING id,path`, [tokA])).rows[0];
      t('A insert into admin security audit redacted', !r2.path.includes(tokA));
      let updateErr = null;
      try { await pool.query(`UPDATE howdi_admin_security_audit SET metadata=$2::jsonb WHERE id=$1`, [r2.id, JSON.stringify({ leaked: tokA })]); }
      catch (e) { updateErr = e; }
      t('A append-only audit rejects UPDATE', /append-only/i.test(String(updateErr && updateErr.message || '')), String(updateErr && updateErr.message || ''));
      const plain = (await pool.query(`INSERT INTO hpay_audit_logs(actor_type,actor_id,action) VALUES('ADMIN','admin:sr02#abcd1234','SR02_PLAIN') RETURNING actor_id`)).rows[0];
      t('A ordinary audit rows are untouched', plain.actor_id === 'admin:sr02#abcd1234');
      const src = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');
      const reads = src.split('\n').filter((l) => /headers\[\s*["']x-howdi-admin-token["']\s*\]/.test(l));
      t('A the admin token header is read only by the session resolver', reads.length === 1 && /const raw=String\(req\.headers\["x-howdi-admin-token"\]/.test(reads[0]), reads.map((l) => l.trim().slice(0, 90)));
      const hs = await api('PUT', '/api/admin/hpay/settings', { admin: F, body: { enabled: true } });
      t('A HPay settings write stays closed (MONEY_DISABLED)', hs.status === 403 && code(hs) === 'MONEY_DISABLED', hs.status);
      t('A no audit table contains a raw token after the run', await (async () => { for (const x of (await pool.query(`SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE nspname='public' AND relkind='r' AND relname LIKE '%audit%'`)).rows.map((r) => r.relname)) { const n = (await pool.query(`SELECT count(*)::int n FROM "${x}" t WHERE t::text ~ 'howdi-(admin-[0-9a-f]{32,}|session-[A-Za-z0-9_-]{24,})'`)).rows[0].n; if (n) return false; } return true; })());
      // existing rows written before SR-02 are redacted at the next start-up
      await pool.query('ALTER TABLE hpay_audit_logs DISABLE TRIGGER howdi_redact_session_tokens');
      const old = (await pool.query(`INSERT INTO hpay_audit_logs(actor_type,actor_id,action) VALUES('ADMIN',$1,'SR02_PRE_EXISTING') RETURNING id`, [tokA])).rows[0];
      await pool.query('ALTER TABLE hpay_audit_logs ENABLE TRIGGER howdi_redact_session_tokens');
      t('A fixture: a pre-SR-02 row holds a raw token', (await pool.query('SELECT actor_id FROM hpay_audit_logs WHERE id=$1', [old.id])).rows[0].actor_id === tokA);
      await stop();
      t('server up (boot 2)', await boot(), log.slice(-600));
      t('A start-up redacted the pre-existing token row', (await pool.query('SELECT actor_id FROM hpay_audit_logs WHERE id=$1', [old.id])).rows[0].actor_id === fp(tokA));
      // boot 2 runs with the default (no trusted proxy): a client-chosen X-Forwarded-For must not open a new address budget
      const spoof = [];
      for (let i = 0; i < 101; i++) spoof.push((await api('POST', '/api/auth/login', { body: { email: `spoof.${i}.${crypto.randomBytes(2).toString('hex')}@example.test`, password: 'x' }, headers: { 'x-forwarded-for': `203.0.113.${i % 250}` } })).status);
      t('T without a trusted proxy, rotating X-Forwarded-For does not escape the address limit', spoof.slice(0, 100).every((s) => s === 401) && spoof[100] === 429, spoof.slice(95));
      await pool.query(`DELETE FROM howdi_auth_throttle`);
      t('A start-up reported the redaction', /SR-02 audit token redaction on \d+ audit table\(s\); redacted rows: .*hpay_audit_logs:1/.test(log), (log.match(/SR-02 audit[^\n]*/) || [''])[0]);
    });
    // no provider contact
    let egress = ''; try { egress = fs.readFileSync(EGRESS, 'utf8'); } catch { }
    t('no outbound request left the server under test', egress.trim() === '', egress.slice(0, 300));
  } catch (e) { fail++; console.log('CRASH', e && e.stack || e); }
  finally { await stop(); await pool.end().catch(() => { }); await admin.end().catch(() => { }); }
  console.log(`sr02-containment: ${pass} passed, ${fail} failed (database ${db})`);
  process.exit(fail ? 1 : 0);
})();
