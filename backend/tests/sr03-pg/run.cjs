#!/usr/bin/env node
// SR-03 remediation — real backend/server.js on a disposable real PostgreSQL database, synthetic people only, no-egress preload.
//   SR03_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/sr03-pg/run.cjs
// F-1 paid Connect creator subscriptions stay PAYMENT_PENDING (no earnings, no payout), free plans work, replay/parallel/wrong-user;
// F-2 paid HOWDI memberships refused on every activation endpoint, free member access kept, no billing history fabricated;
// existing unpaid activations are reported at start-up and never changed;
// F-3/F-4 forged X-Forwarded-For ignored without a trusted proxy (rate limits, sessions, audit); with trusted proxies:
// single and multiple proxies, malformed values, invalid configuration entries.
'use strict';
const { Pool } = require('pg'); const { spawn } = require('node:child_process'); const crypto = require('node:crypto');
const net = require('node:net'); const path = require('node:path'); const fs = require('node:fs');
const base0 = process.env.SR03_PG_URL; if (!base0) { console.error('SR03_PG_URL required'); process.exit(2); }
const withDb = (n) => { const u = new URL(base0); u.pathname = '/' + n; return u.toString(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((ok, bad) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); s.on('error', bad); });
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL', n, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
async function section(name, fn) { try { await fn(); } catch (e) { fail++; console.log('CRASH in section', name, '-', String(e && e.stack || e).slice(0, 300)); } }
const GUARD = path.join(__dirname, '../stage2b-pg/sr01-no-egress.cjs'); const EGRESS = path.join(require('node:os').tmpdir(), 'sr03-egress-' + process.pid + '.log');
const AU = 'sr03-admin', AP = 'Sr03!' + crypto.randomBytes(8).toString('hex');
const db = 'sr03r_' + crypto.randomBytes(4).toString('hex');
let srv = null, base = '', log = '';
async function boot(extra = {}) {
  const port = await freePort(); base = 'http://127.0.0.1:' + port; log = '';
  const env = { ...process.env, DATABASE_URL: withDb(db), PORT: String(port), HOST: '127.0.0.1', HOWDI_ADMIN_SHARED_ALLOWED: '1', ADMIN_USERNAME: AU, ADMIN_PASSWORD: AP, NODE_ENV: 'development', HOWDI_CONNECT_REF_SECRET: 'sr03-ref', NODE_OPTIONS: `--require ${GUARD}`, SR01_EGRESS_LOG: EGRESS, ...extra };
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
  srv = spawn(process.execPath, [path.join(__dirname, '../../server.js')], { cwd: path.join(__dirname, '../..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 150 && srv.exitCode === null; i++) { await sleep(1000); try { if ((await fetch(base + '/api/health')).ok) { await sleep(1500); return true; } } catch { } }
  return false;
}
async function stop() { if (srv) { srv.kill(); await new Promise((r) => { if (srv.exitCode !== null) return r(); srv.once('exit', r); setTimeout(r, 5000); }); srv = null; } }
const api = async (m, p, { tok, body, headers } = {}) => { const h = { 'content-type': 'application/json', ...(headers || {}) }; if (tok) h.authorization = 'Bearer ' + tok;
  const r = await fetch(base + p, { method: m, headers: h, body: (m === 'GET' || body === undefined) ? undefined : JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { } return { status: r.status, json, text }; };
const code = (r) => r.json && r.json.code;

(async () => {
  const admin = new Pool({ connectionString: base0 }); await admin.query(`CREATE DATABASE "${db}"`);
  const pool = new Pool({ connectionString: withDb(db) });
  const count = async (tb, where = 'TRUE', args = []) => Number((await pool.query(`SELECT count(*)::int n FROM ${tb} WHERE ${where}`, args)).rows[0].n);
  try { fs.unlinkSync(EGRESS); } catch { }
  try {
    t('server up (boot 1: no trusted proxies configured)', await boot({ HOWDI_TRUSTED_PROXIES: undefined }), log.slice(-500));
    t('start-up states that X-Forwarded-For is ignored', /SR-03 client address: no trusted proxies \(X-Forwarded-For ignored\)/.test(log));
    let seq = 0; const U = {};
    const mk = async (name) => { seq++; const tag = crypto.randomBytes(3).toString('hex') + seq; const phone = '9' + String(200000000 + crypto.randomInt(0, 90000000)).padStart(9, '0').slice(-9);
      const email = `sr03r.${name}.${tag}@example.test`; const password = 'Sr03!Pass_' + tag;
      const r = await api('POST', '/api/auth/register', { body: { full_name: 'SR03R ' + name, email, phone, password } }); if (!(r.status === 200 || r.status === 201)) throw new Error('register ' + name + ' ' + r.text.slice(0, 160));
      const id = Number((await pool.query('SELECT id FROM users WHERE phone=$1', [phone])).rows[0].id); return U[name] = { id, email, phone, password, token: r.json.token }; };
    for (const n of ['creator', 'fan', 'fan2', 'par', 'other', 'susp', 'm1', 'm2', 'm3', 'free', 'putfree']) await mk(n);
    await pool.query(`UPDATE users SET account_status='SUSPENDED',is_active=FALSE WHERE id=$1`, [U.susp.id]);

    // ================= F-1 Connect creator subscriptions
    await section('F-1', async () => {
      const paid = await api('POST', '/api/connect/subscription-plans', { tok: U.creator.token, body: { planName: 'SR03 Gold', planCode: 'sr03-gold', priceMonthly: 499, priceYearly: 4999 } });
      const free = await api('POST', '/api/connect/subscription-plans', { tok: U.creator.token, body: { planName: 'SR03 Free', planCode: 'sr03-free', priceMonthly: 0, priceYearly: 0 } });
      const P = paid.json && paid.json.plan && paid.json.plan.id, Fp = free.json && free.json.plan && free.json.plan.id;
      t('fixture: paid and free creator plans exist', !!P && !!Fp, [paid.status, free.status]);
      const r = await api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { tok: U.fan.token, body: { billingCycle: 'MONTHLY' } });
      t('F-1 paid plan: 402 PAYMENT_REQUIRED, subscription PAYMENT_PENDING (not ACTIVE)', r.status === 402 && code(r) === 'PAYMENT_REQUIRED' && r.json.subscription && r.json.subscription.status === 'PAYMENT_PENDING', [r.status, r.text.slice(0, 200)]);
      t('F-1 no row for this member is ACTIVE', (await count('howdi_connect_subscriptions', `subscriber_user_id=$1 AND status='ACTIVE'`, [U.fan.id])) === 0);
      t('F-1 no creator-earnings ledger row for the unpaid subscription', (await count('howdi_connect_subscription_ledger', 'subscriber_user_id=$1', [U.fan.id])) === 0);
      const rp = await api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { tok: U.fan.token, body: { billingCycle: 'YEARLY' } });
      t('F-1 replay: same pending row returned, no second row, still no ledger', rp.status === 402 && (await count('howdi_connect_subscriptions', 'subscriber_user_id=$1', [U.fan.id])) === 1 && (await count('howdi_connect_subscription_ledger', 'subscriber_user_id=$1', [U.fan.id])) === 0, rp.status);
      const par = await Promise.all(Array.from({ length: 12 }, () => api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { tok: U.par.token, body: { billingCycle: 'MONTHLY' } })));
      t('F-1 12 parallel requests: all 402, exactly one pending row, no ledger', par.every((x) => x.status === 402) && (await count('howdi_connect_subscriptions', 'subscriber_user_id=$1', [U.par.id])) === 1 && (await count('howdi_connect_subscription_ledger', 'subscriber_user_id=$1', [U.par.id])) === 0, par.map((x) => x.status));
      const wu = await api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { tok: U.other.token, body: { billingCycle: 'MONTHLY', userId: U.fan2.id, user_id: U.fan2.id } });
      t('F-1 wrong-user: a named victim gets no row; the session user gets the pending row', (await count('howdi_connect_subscriptions', 'subscriber_user_id=$1', [U.fan2.id])) === 0 && (await count('howdi_connect_subscriptions', `subscriber_user_id=$1 AND status='PAYMENT_PENDING'`, [U.other.id])) === 1, wu.status);
      const un = await api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { body: { billingCycle: 'MONTHLY', userId: U.fan2.id } });
      t('F-1 unauthenticated: 401, nothing written', un.status === 401 && (await count('howdi_connect_subscriptions', 'subscriber_user_id=$1', [U.fan2.id])) === 0, un.status);
      const su = await api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { tok: U.susp.token, body: { billingCycle: 'MONTHLY' } });
      t('F-1 suspended account: 401, nothing written', su.status === 401 && (await count('howdi_connect_subscriptions', 'subscriber_user_id=$1', [U.susp.id])) === 0, su.status);
      const own = await api('POST', `/api/connect/subscription-plans/${P}/subscribe`, { tok: U.creator.token, body: { billingCycle: 'MONTHLY' } });
      t('F-1 creator cannot subscribe to own plan (unchanged)', own.status === 400, own.status);
      const pay = await api('POST', '/api/connect/creator-payouts', { tok: U.creator.token, body: { amount: 100 } });
      t('F-1 pending subscriptions give no payout eligibility', pay.status === 400 && (await count('howdi_connect_creator_payouts', 'creator_user_id=$1', [U.creator.id])) === 0, [pay.status, pay.text.slice(0, 120)]);
      t('F-1 no creator revenue of any kind for the creator', (await count('howdi_connect_creator_revenue_ledger', 'creator_user_id=$1', [U.creator.id])) === 0 && (await count('howdi_connect_subscription_ledger', 'creator_user_id=$1 AND gross_amount>0', [U.creator.id])) === 0);
      const f1 = await api('POST', `/api/connect/subscription-plans/${Fp}/subscribe`, { tok: U.free.token, body: { billingCycle: 'MONTHLY' } });
      t('F-1 free plan still activates (201 ACTIVE)', f1.status === 201 && f1.json.subscription && f1.json.subscription.status === 'ACTIVE', [f1.status, f1.text.slice(0, 160)]);
      t('F-1 free plan keeps its zero-amount ledger event', (await count('howdi_connect_subscription_ledger', 'subscriber_user_id=$1 AND gross_amount=0', [U.free.id])) === 1);
      const f2 = await api('POST', `/api/connect/subscription-plans/${Fp}/subscribe`, { tok: U.free.token, body: { billingCycle: 'MONTHLY' } });
      t('F-1 free plan replay: 409 already subscribed (unchanged)', f2.status === 409, f2.status);
      const sw = await api('POST', `/api/connect/subscription-plans/${Fp}/subscribe`, { tok: U.fan.token, body: { billingCycle: 'MONTHLY' } });
      const fanRows = (await pool.query(`SELECT status FROM howdi_connect_subscriptions WHERE subscriber_user_id=$1 ORDER BY id`, [U.fan.id])).rows.map((x) => x.status);
      t('F-1 a pending member can take the free plan; the unpaid pending row is closed, not activated', sw.status === 201 && fanRows.join(',') === 'CANCELLED,ACTIVE', [sw.status, fanRows]);
    });

    // ================= F-2 HOWDI memberships (all activation endpoints)
    await section('F-2', async () => {
      const plans = (await pool.query(`SELECT plan_code,price FROM membership_plans WHERE is_active=TRUE`)).rows;
      const paidCodes = plans.filter((p) => Number(p.price) > 0).map((p) => p.plan_code), freeCode = (plans.find((p) => Number(p.price) === 0) || {}).plan_code;
      t('fixture: seeded paid and free HOWDI plans', paidCodes.length >= 1 && !!freeCode, plans);
      for (const pc of paidCodes) {
        for (const [ep, u, table] of [['/api/memberships/subscribe', U.m1, 'user_memberships'], ['/api/membership/subscribe', U.m2, 'user_subscriptions']]) {
          const before = await count(table, 'user_id=$1', [u.id]);
          const r = await api('POST', ep, { tok: u.token, body: { plan_code: pc, planCode: pc } });
          t(`F-2 ${ep} ${pc}: 402 PAYMENT_REQUIRED, nothing written`, r.status === 402 && code(r) === 'PAYMENT_REQUIRED' && (await count(table, 'user_id=$1', [u.id])) === before && (await count(table, `user_id=$1 AND status='ACTIVE'`, [u.id])) === 0, [r.status, r.text.slice(0, 160)]);
        }
      }
      const hist0 = await count('subscription_billing_history', 'user_id=$1', [U.m3.id]);
      for (const plan of ['plus', 'pro']) for (const cyc of ['monthly', 'yearly']) {
        const r = await api('PUT', '/api/subscription/user/me', { tok: U.m3.token, body: { plan_code: plan, billing_cycle: cyc, payment_method_id: '1' } });
        t(`F-2 PUT /api/subscription/user/me ${plan}/${cyc} with a saved method: 402, no activation`, r.status === 402 && code(r) === 'PAYMENT_REQUIRED', [r.status, r.text.slice(0, 160)]);
      }
      t('F-2 no billing-history amount was fabricated', (await count('subscription_billing_history', 'user_id=$1', [U.m3.id])) === hist0);
      t('F-2 no paid user_subscriptions row for the alias user', (await count('user_subscriptions s', `s.user_id=$1 AND s.status='ACTIVE' AND LOWER(COALESCE(to_jsonb(s)->>'plan_code','')) IN ('plus','pro')`, [U.m3.id])) === 0);
      const putFreeHistory0 = await count('subscription_billing_history', 'user_id=$1', [U.putfree.id]);
      const putFreeInitial = await api('PUT', '/api/subscription/user/me', { tok: U.putfree.token, body: { plan_code: 'free', billing_cycle: 'monthly' } });
      t('Q-011 legacy PUT initial Free activation preserves HTTP 200 and creates one active row', putFreeInitial.status === 200 && await count('user_subscriptions', 'user_id=$1 AND status=\'ACTIVE\'', [U.putfree.id]) === 1, putFreeInitial.status);
      const putFreeFirst = await Promise.all(Array.from({ length: 8 }, () => api('PUT', '/api/subscription/user/me', { tok: U.putfree.token, body: { plan_code: 'free', billing_cycle: 'monthly' } })));
      t('Q-011 legacy PUT concurrent Free retries preserve HTTP 200 without billing history', putFreeFirst.every((x) => x.status === 200) && await count('user_subscriptions', 'user_id=$1 AND status=\'ACTIVE\'', [U.putfree.id]) === 1 && await count('subscription_billing_history', 'user_id=$1', [U.putfree.id]) === putFreeHistory0, putFreeFirst.map((x) => x.status));
      const putFreeRows1 = await count('user_subscriptions', 'user_id=$1', [U.putfree.id]);
      const putFreeAgain = await Promise.all(Array.from({ length: 8 }, () => api('PUT', '/api/subscription/user/me', { tok: U.putfree.token, body: { plan_code: 'free', billing_cycle: 'monthly' } })));
      t('Q-011 legacy PUT duplicate Free retries add no membership or billing-history rows', putFreeAgain.every((x) => x.status === 200) && await count('user_subscriptions', 'user_id=$1', [U.putfree.id]) === putFreeRows1 && await count('subscription_billing_history', 'user_id=$1', [U.putfree.id]) === putFreeHistory0, putFreeAgain.map((x) => x.status));
      const foreignBefore = await count('user_subscriptions', 'user_id=$1', [U.other.id]);
      const forgedLegacyPut = await api('PUT', '/api/subscription/user/me', { tok: U.putfree.token, body: { plan_code: 'free', user_id: U.other.id, auto_renew: false } });
      t('Q-011 legacy PUT ignores forged account ID and mutates only its session account', forgedLegacyPut.status === 200 && await count('user_subscriptions', 'user_id=$1', [U.other.id]) === foreignBefore && (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.putfree.id])).rows[0]?.auto_renew === false, [forgedLegacyPut.status, foreignBefore]);
      const stringFalsePut = await api('PUT', '/api/subscription/user/me', { tok: U.putfree.token, body: { plan_code: 'free', auto_renew: 'false' } });
      t('Q-011 legacy PUT normalizes explicit string false without changing HTTP 200 contract', stringFalsePut.status === 200 && (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.putfree.id])).rows[0]?.auto_renew === false, stringFalsePut.status);
      const rowsBeforeBadAutoRenew = await count('user_subscriptions', 'user_id=$1', [U.putfree.id]);
      const autoRenewBeforeBadPut = (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.putfree.id])).rows[0]?.auto_renew;
      const badAutoRenewPut = await api('PUT', '/api/subscription/user/me', { tok: U.putfree.token, body: { plan_code: 'free', auto_renew: 'sometimes' } });
      const autoRenewAfterBadPut = (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.putfree.id])).rows[0]?.auto_renew;
      t('Q-011 legacy PUT rejects malformed auto_renew without changing membership state', badAutoRenewPut.status === 400 && await count('user_subscriptions', 'user_id=$1', [U.putfree.id]) === rowsBeforeBadAutoRenew && autoRenewAfterBadPut === autoRenewBeforeBadPut, [badAutoRenewPut.status, rowsBeforeBadAutoRenew, autoRenewAfterBadPut]);
      const fr = await api('POST', '/api/memberships/subscribe', { tok: U.m1.token, body: { plan_code: freeCode } });
      t(`F-2 free ${freeCode} still activates on /api/memberships/subscribe`, fr.status === 201 && (await count('user_memberships', `user_id=$1 AND status='ACTIVE'`, [U.m1.id])) === 1, [fr.status, fr.text.slice(0, 120)]);
      const beforeDuplicateTotal = await count('user_memberships', 'user_id=$1', [U.m1.id]);
      const beforeDuplicateActivity = await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1', [U.m1.id]);
      const freeParallel = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/memberships/subscribe', { tok: U.m1.token, body: { plan_code: freeCode } })));
      t('Q-011 same-plan retries are idempotent (no duplicate records or activity)', freeParallel.every((x) => x.status === 200) && (await count('user_memberships', 'user_id=$1', [U.m1.id])) === beforeDuplicateTotal && (await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1', [U.m1.id])) === beforeDuplicateActivity, freeParallel.map((x) => x.status));
      const newUserFree = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/memberships/subscribe', { tok: U.free.token, body: { plan_code: freeCode } })));
      t('Q-011 concurrent first-time Free subscribes create one row and one SUBSCRIBED event', newUserFree.filter((x) => x.status === 201).length === 1 && newUserFree.filter((x) => x.status === 200).length === 7 && (await count('user_memberships', 'user_id=$1 AND status=\'ACTIVE\'', [U.free.id])) === 1 && (await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1 AND a.activity_type=\'SUBSCRIBED\'', [U.free.id])) === 1, newUserFree.map((x) => x.status));
      const legacyFree = await api('POST', '/api/membership/subscribe', { tok: U.m2.token, body: { plan_code: freeCode } });
      const legacyDupesBefore = await count('user_subscriptions', 'user_id=$1', [U.m2.id]);
      const legacyFreeParallel = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/membership/subscribe', { tok: U.m2.token, body: { plan_code: freeCode } })));
      t('Q-011 legacy /api/membership duplicate Free requests share the same lock and active row', (legacyFree.status === 201 || legacyFree.status === 200) && legacyFreeParallel.every((x) => x.status === 200) && await count('user_subscriptions', 'user_id=$1', [U.m2.id]) === legacyDupesBefore && await count('user_subscriptions', 'user_id=$1 AND status=\'ACTIVE\'', [U.m2.id]) === 1, [legacyFree.status, legacyFreeParallel.map((x) => x.status)]);
      const legacyRenewals = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/membership/auto-renew', { tok: U.m2.token, body: { auto_renew: false } })));
      t('Q-011 legacy concurrent renewal changes serialize and remain session-owned', legacyRenewals.every((x) => x.status === 200) && (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.m2.id])).rows[0]?.auto_renew === false, legacyRenewals.map((x) => x.status));
      const legacyStringRenewal = await api('POST', '/api/membership/auto-renew', { tok: U.m2.token, body: { autoRenew: 'true' } });
      const legacyEventsBeforeInvalidRenewal = await count('subscription_billing_history', 'user_id=$1', [U.m2.id]);
      const legacyInvalidRenewal = await api('POST', '/api/membership/auto-renew', { tok: U.m2.token, body: { auto_renew: 'sometimes' } });
      t('Q-011 legacy renewal accepts explicit camelCase string true and rejects malformed input before mutation', legacyStringRenewal.status === 200 && (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.m2.id])).rows[0]?.auto_renew === true && legacyInvalidRenewal.status === 400 && (await pool.query(`SELECT auto_renew FROM user_subscriptions WHERE user_id=$1 AND status='ACTIVE'`, [U.m2.id])).rows[0]?.auto_renew === true && await count('subscription_billing_history', 'user_id=$1', [U.m2.id]) === legacyEventsBeforeInvalidRenewal, [legacyStringRenewal.status, legacyInvalidRenewal.status]);
      const legacyCancellations = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/membership/cancel', { tok: U.m2.token, body: { userId: U.m1.id } })));
      t('Q-011 legacy concurrent cancellation changes exactly one active row and ignores forged actor', legacyCancellations.filter((x) => x.status === 200).length === 1 && legacyCancellations.filter((x) => x.status === 404).length === 7 && await count('user_subscriptions', 'user_id=$1 AND status=\'ACTIVE\'', [U.m2.id]) === 0 && await count('user_subscriptions', 'user_id=$1 AND status=\'ACTIVE\'', [U.m1.id]) === 0, legacyCancellations.map((x) => x.status));
      const legacyGet = await Promise.all(Array.from({ length: 8 }, () => api('GET', '/api/subscription/user/me', { tok: U.other.token })));
      t('Q-011 concurrent legacy subscription reads initialize one default Free account row', legacyGet.every((x) => x.status === 200 && x.json?.subscription?.plan_code === 'free') && await count('user_subscriptions', 'user_id=$1', [U.other.id]) === 1 && await count('user_subscriptions', 'user_id=$1 AND status=\'ACTIVE\'', [U.other.id]) === 1, legacyGet.map((x) => [x.status, x.json?.subscription?.plan_code]));
      const membershipRenewals = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/memberships/renewal', { tok: U.m3.token, body: { auto_renew: false } })));
      const renewalEvents = await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1 AND a.activity_type=\'AUTO_RENEW_DISABLED\'', [U.m3.id]);
      t('Q-011 current membership concurrent renewal writes one state and one activity event', membershipRenewals.every((x) => x.status === 200) && await count('user_memberships', 'user_id=$1 AND status=\'ACTIVE\'', [U.m3.id]) === 1 && renewalEvents === 1, membershipRenewals.map((x) => x.status));
      const currentRenewalActivityBeforeBadInput = await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1', [U.m3.id]);
      const currentInvalidRenewal = await api('POST', '/api/memberships/renewal', { tok: U.m3.token, body: { auto_renew: 'sometimes' } });
      t('Q-011 current renewal rejects malformed auto_renew without activity or state mutation', currentInvalidRenewal.status === 400 && (await pool.query(`SELECT auto_renew FROM user_memberships WHERE user_id=$1 AND status='ACTIVE'`, [U.m3.id])).rows[0]?.auto_renew === false && await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1', [U.m3.id]) === currentRenewalActivityBeforeBadInput, [currentInvalidRenewal.status, currentRenewalActivityBeforeBadInput]);
      const membershipCancellations = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/api/memberships/cancel', { tok: U.m3.token })));
      t('Q-011 current membership concurrent cancellation is single-winner and audited once', membershipCancellations.filter((x) => x.status === 200).length === 1 && membershipCancellations.filter((x) => x.status === 404).length === 7 && await count('user_memberships', 'user_id=$1 AND status=\'ACTIVE\'', [U.m3.id]) === 0 && await count('membership_activity a JOIN user_memberships m ON m.id=a.user_membership_id', 'm.user_id=$1 AND a.activity_type=\'CANCELLED\'', [U.m3.id]) === 1, membershipCancellations.map((x) => x.status));
      const priorActive = (await pool.query(`SELECT id FROM user_memberships WHERE user_id=$1 AND status='ACTIVE' ORDER BY created_at DESC LIMIT 1`, [U.m1.id])).rows[0];
      const priorTotal = await count('user_memberships', 'user_id=$1', [U.m1.id]);
      const alternateFree = (await pool.query(`INSERT INTO membership_plans(plan_code,name,price,billing_cycle,benefits,is_active) VALUES($1,'SR03 alternate Free plan',0,'MONTHLY','[]'::jsonb,TRUE) RETURNING plan_code`, ['SR03_ALT_' + crypto.randomBytes(4).toString('hex').toUpperCase()])).rows[0].plan_code;
      const suffix = crypto.randomBytes(5).toString('hex');
      const failFunction = `sr03_fail_membership_activity_${suffix}`;
      const failTrigger = `sr03_fail_membership_activity_${suffix}`;
      try {
        await pool.query(`CREATE FUNCTION public.${failFunction}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected Q-011 activity failure'; END $$`);
        await pool.query(`CREATE TRIGGER ${failTrigger} BEFORE INSERT ON membership_activity FOR EACH ROW EXECUTE FUNCTION public.${failFunction}()`);
        const failedReplacement = await api('POST', '/api/memberships/subscribe', { tok: U.m1.token, body: { plan_code: alternateFree } });
        const currentActive = (await pool.query(`SELECT id FROM user_memberships WHERE user_id=$1 AND status='ACTIVE' ORDER BY created_at DESC LIMIT 1`, [U.m1.id])).rows[0];
        t('Q-011 activity-write failure rolls membership replacement back atomically', failedReplacement.status >= 500 && currentActive && Number(currentActive.id) === Number(priorActive.id) && await count('user_memberships', 'user_id=$1', [U.m1.id]) === priorTotal,
          { status: failedReplacement.status, activePreserved: Number(currentActive && currentActive.id) === Number(priorActive.id), totalPreserved: await count('user_memberships', 'user_id=$1', [U.m1.id]) === priorTotal });
      } finally {
        await pool.query(`DROP TRIGGER IF EXISTS ${failTrigger} ON membership_activity`).catch(() => {});
        await pool.query(`DROP FUNCTION IF EXISTS public.${failFunction}()`).catch(() => {});
      }
      const fr2 = await api('POST', '/api/membership/subscribe', { tok: U.m2.token, body: { plan_code: freeCode } });
      t(`F-2 free ${freeCode} still activates on /api/membership/subscribe`, fr2.status === 201 || fr2.status === 200, [fr2.status, fr2.text.slice(0, 120)]);
      const g = await api('GET', '/api/subscription/user/me', { tok: U.free.token });
      t('F-2 GET /api/subscription/user/me still provides default free member access', g.status === 200, g.status);
      const putFreeAfter = await api('GET', '/api/subscription/user/me', { tok: U.putfree.token });
      t('Q-011 legacy PUT Free is visible through the existing subscription read contract', putFreeAfter.status === 200 && putFreeAfter.json?.subscription?.plan_code === 'free', [putFreeAfter.status, putFreeAfter.json?.subscription?.plan_code]);
      for (const [ep, b] of [['/api/memberships/subscribe', { plan_code: paidCodes[0] }], ['/api/membership/subscribe', { plan_code: paidCodes[0] }]]) {
        const un = await api('POST', ep, { body: b }); const su = await api('POST', ep, { tok: U.susp.token, body: b });
        t(`F-2 ${ep}: unauthenticated and suspended refused`, un.status === 401 && su.status === 401, [un.status, su.status]);
      }
      const par = await Promise.all(Array.from({ length: 10 }, () => api('POST', '/api/memberships/subscribe', { tok: U.m1.token, body: { plan_code: paidCodes[0] } })));
      t('F-2 10 parallel paid activations all refused; the free membership is untouched', par.every((x) => x.status === 402) && (await count('user_memberships', `user_id=$1 AND status='ACTIVE'`, [U.m1.id])) === 1);
    });

    // ================= existing unpaid activations: reported, never changed
    let seeded = {};
    await section('report', async () => {
      const plan = (await pool.query(`SELECT id FROM howdi_connect_subscription_plans WHERE plan_code='sr03-gold'`)).rows[0];
      const cs = (await pool.query(`INSERT INTO howdi_connect_subscriptions(subscriber_user_id,creator_user_id,plan_id,billing_cycle,status,amount,currency) VALUES($1,$2,$3,'MONTHLY','ACTIVE',499,'INR') RETURNING id`, [U.fan2.id, U.creator.id, plan.id])).rows[0];
      const pm = (await pool.query(`SELECT id FROM membership_plans WHERE price>0 AND is_active=TRUE ORDER BY price DESC LIMIT 1`)).rows[0];
      const um = (await pool.query(`INSERT INTO user_memberships(user_id,plan_id,status,started_at,expires_at,auto_renew) VALUES($1,$2,'ACTIVE',NOW(),NOW()+INTERVAL '30 days',TRUE) RETURNING id`, [U.fan2.id, pm.id])).rows[0];
      seeded = { cs: cs.id, um: um.id };
    });
    // ================= F-3/F-4 without trusted proxies
    await section('F-3/F-4 untrusted', async () => {
      const lg = await api('POST', '/api/auth/login', { body: { email: U.fan.email, password: U.fan.password }, headers: { 'x-forwarded-for': '192.0.2.99' } });
      const ip = (await pool.query(`SELECT ip_address FROM user_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`, [U.fan.id])).rows[0].ip_address;
      t('F-4 forged X-Forwarded-For is not stored as the session IP', lg.status === 200 && ip === '127.0.0.1', [lg.status, ip]);
      await api('POST', '/api/admin/login', { body: { username: AU, password: 'wrong' }, headers: { 'x-forwarded-for': '192.0.2.98' } });
      await sleep(300);
      const aud = (await pool.query(`SELECT ip_address FROM howdi_admin_security_audit WHERE ip_address='192.0.2.98'`)).rows.length;
      t('F-4 forged X-Forwarded-For never reaches the admin security audit', aud === 0);
      const burst = async (p, n, hdr) => { const s = []; for (let i = 0; i < n; i++) s.push((await api('GET', p, { headers: hdr(i) })).status); return s; };
      const a = await burst('/api/connect/home', 61, (i) => ({ 'x-forwarded-for': `203.0.113.${(i % 200) + 1}` }));
      t('F-3 guest Connect Home: rotating forged addresses is limited at 60', a.slice(0, 60).every((s) => s === 200) && a[60] === 429, a.slice(55));
      const b = await burst('/api/platform/v166d/hardening/check', 61, (i) => ({ 'x-forwarded-for': `203.0.114.${(i % 200) + 1}` }));
      t('F-3 hardening check: rotating forged addresses is limited at 60', b[60] === 429 && b.slice(0, 60).every((s) => s === 200), b.slice(55));
    });
    await stop();

    // ================= boot 2: one trusted proxy + an invalid entry; existing unpaid rows reported, untouched
    t('server up (boot 2: HOWDI_TRUSTED_PROXIES=127.0.0.1/32,not-a-cidr)', await boot({ HOWDI_TRUSTED_PROXIES: '127.0.0.1/32,not-a-cidr' }), log.slice(-500));
    await section('report-check', async () => {
      t('start-up reports existing unpaid paid-entitlements (connect 1, memberships 1)', /SR-03 review: unpaid paid-entitlements — connect subscriptions 1, connect earnings rows 0, memberships 1/.test(log), (log.match(/SR-03 review[^\n]*/) || [''])[0]);
      t('the reported rows were not changed or deleted', (await pool.query(`SELECT status FROM howdi_connect_subscriptions WHERE id=$1`, [seeded.cs])).rows[0].status === 'ACTIVE' && (await pool.query(`SELECT status FROM user_memberships WHERE id=$1`, [seeded.um])).rows[0].status === 'ACTIVE');
      const rep = require('../../scripts/sr03-paid-entitlement-report.cjs'); const r = await rep.report(pool);
      t('read-only report lists the seeded rows by internal id', r.connect_paid_active.some((x) => Number(x.id) === Number(seeded.cs)) && r.memberships_paid_active.some((x) => Number(x.id) === Number(seeded.um)));
      t('invalid trust entry is reported and ignored', /trusted proxies 127\.0\.0\.1\/32; IGNORED invalid entries: not-a-cidr/.test(log), (log.match(/SR-03 client address[^\n]*/) || [''])[0]);
    });
    await section('F-3/F-4 trusted', async () => {
      const ipAfter = async (hdr) => { await api('POST', '/api/auth/login', { body: { email: U.fan2.email, password: U.fan2.password }, headers: hdr }); return (await pool.query(`SELECT ip_address FROM user_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`, [U.fan2.id])).rows[0].ip_address; };
      t('trusted peer: the forwarded client address is used', (await ipAfter({ 'x-forwarded-for': '198.51.100.20' })) === '198.51.100.20');
      t('trusted peer: right-most untrusted hop wins (left entries are client-controlled)', (await ipAfter({ 'x-forwarded-for': '6.6.6.6, 198.51.100.21' })) === '198.51.100.21');
      t('trusted peer: malformed header falls back to the peer', (await ipAfter({ 'x-forwarded-for': 'garbage' })) === '127.0.0.1');
      t('trusted peer: missing header falls back to the peer', (await ipAfter({})) === '127.0.0.1');
    });
    await stop();
    t('server up (boot 3: two trusted proxies 127.0.0.1/32,10.0.0.0/8)', await boot({ HOWDI_TRUSTED_PROXIES: '127.0.0.1/32,10.0.0.0/8' }), log.slice(-500));
    await section('F-3/F-4 multi-proxy', async () => {
      await api('POST', '/api/auth/login', { body: { email: U.fan2.email, password: U.fan2.password }, headers: { 'x-forwarded-for': '6.6.6.6, 198.51.100.22, 10.1.1.1' } });
      const ip = (await pool.query(`SELECT ip_address FROM user_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`, [U.fan2.id])).rows[0].ip_address;
      t('two trusted proxies: skips the inner proxy, uses the first untrusted hop', ip === '198.51.100.22', ip);
    });
    let egress = ''; try { egress = fs.readFileSync(EGRESS, 'utf8'); } catch { }
    t('no outbound request left the server under test', egress.trim() === '', egress.slice(0, 200));
  } catch (e) { fail++; console.log('CRASH', e && e.stack || e); }
  finally { await stop(); await pool.end().catch(() => { }); await admin.end().catch(() => { }); }
  console.log(`sr03-remediation: ${pass} passed, ${fail} failed (database ${db})`);
  process.exit(fail ? 1 : 0);
})();
