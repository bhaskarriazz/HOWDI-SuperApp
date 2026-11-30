'use strict';
// SR-02 policy unit tests (hermetic: no database, no network).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const sr02 = require('../security-sr02.cjs');

test('money hold: unknown financial writes are held, reads and non-financial writes pass', () => {
  const held = (m, p, h) => sr02.financialWriteDecision(m, p, h || {});
  for (const [m, p] of [['POST', '/api/wallet/withdraw'], ['POST', '/api/payouts'], ['PUT', '/api/wallet/me'], ['DELETE', '/api/gifts/redeem'],
    ['POST', '/api/hpay/v164b/merchants'], ['POST', '/api/hpay/v164b/mandates'], ['POST', '//api//wallet//withdraw/'],
    ['POST', '/api/%77allet/withdraw'], ['POST', '/API/WALLET/WITHDRAW'], ['POST', '/api\\wallet\\withdraw'], ['POST', '/api/new-module/settlements/run']]) {
    const d = held(m, p);
    assert.ok(d && d.status === 403 && d.body.code === 'MONEY_WRITES_HELD', `${m} ${p}`);
  }
  assert.equal(held('GET', '/api/wallet/withdraw', { 'x-http-method-override': 'POST' }).body.code, 'MONEY_WRITES_HELD');
  for (const [m, p] of [['GET', '/api/wallet/me'], ['HEAD', '/api/payouts'], ['POST', '/api/connect/posts'], ['POST', '/api/auth/login'], ['POST', '/api/learning/progress'],
    ['POST', '/api/admin/hpay/settings'], ['PATCH', '/api/v1/vibes/admin/commerce/payout-request/x/status']]) {
    assert.equal(held(m, p), null, `${m} ${p}`);
  }
});

test('money hold: reviewed routes pass only with their reviewed method', () => {
  assert.equal(sr02.financialWriteDecision('POST', '/api/wallet/credit', {}), null);
  assert.equal(sr02.financialWriteDecision('POST', '/api/gifts/redeem', {}), null);
  assert.equal(sr02.financialWriteDecision('POST', '/api/works/customer/bookings/HOWDI-WORK-12/pay', {}), null);
  assert.equal(sr02.financialWriteDecision('DELETE', '/api/works/customer/bookings/HOWDI-WORK-12/pay', {}).body.code, 'MONEY_WRITES_HELD');
  assert.equal(sr02.financialWriteDecision('POST', '/api/connect/creator-payouts/5/status', {}).body.code, 'MONEY_WRITES_HELD');
  assert.equal(sr02.financialWriteDecision('POST', '/api/shop/v162b/checkout/1/payment-intent', {}), null); // retired by the Shop V16.2 guard
  const testPayment='/api/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/simulate-test-payment';
  assert.equal(sr02.financialWriteDecision('POST', testPayment, {}), null); // route itself remains gated by C29 TEST MODE + exact disposable DB
  assert.equal(sr02.financialWriteDecision('PUT', testPayment, {}).body.code, 'MONEY_WRITES_HELD');
  assert.equal(sr02.financialWriteDecision('POST', '/api/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/simulate-payment', {}).body.code, 'MONEY_WRITES_HELD');
  assert.equal(sr02.financialWriteDecision('POST', '/api/shop/v162d/admin/refunds', {}).body.code, 'MONEY_WRITES_HELD');
  for (const r of sr02.REVIEWED_FINANCIAL_ROUTES) assert.ok(typeof r.why === 'string' && r.why.length > 10);
});

test('referral completion is closed for every spelling', () => {
  for (const p of ['/api/referrals/12/complete', '/api/referrals/12/complete/', '//api/referrals/12//complete', '/api/referrals/12/%63omplete', '/API/Referrals/12/COMPLETE']) {
    assert.equal(sr02.financialWriteDecision('POST', p, {}).body.code, 'REFERRAL_COMPLETION_CLOSED', p);
  }
});

test('passwords: salted scrypt, legacy SHA-256 accepted in constant time and flagged for upgrade, unknown refused', async () => {
  const h1 = await sr02.hashPassword('Correct Horse 1!');
  const h2 = await sr02.hashPassword('Correct Horse 1!');
  assert.match(h1, /^scrypt\$16384\$8\$1\$/);
  assert.notEqual(h1, h2);
  assert.deepEqual(await sr02.verifyPassword(h1, 'Correct Horse 1!'), { ok: true, scheme: 'scrypt', needsRehash: false });
  assert.equal((await sr02.verifyPassword(h1, 'wrong')).ok, false);
  const legacy = crypto.createHash('sha256').update('Legacy Pass 9').digest('hex');
  assert.deepEqual(await sr02.verifyPassword(legacy, 'Legacy Pass 9'), { ok: true, scheme: 'legacy-sha256', needsRehash: true });
  assert.equal((await sr02.verifyPassword(legacy.toUpperCase(), 'Legacy Pass 9')).ok, true);
  assert.equal((await sr02.verifyPassword(legacy, 'nope')).ok, false);
  for (const bad of [null, '', 'plain', '$2b$10$abcdefghijklmnopqrstuv', 'scrypt$1$1$1$AAAA$BBBB', 'scrypt$99999999$8$1$AAAAAAAAAAAA$' + 'A'.repeat(88)]) {
    assert.equal((await sr02.verifyPassword(bad, 'x')).ok, false, String(bad));
  }
  const weaker = `scrypt$1024$8$1$${crypto.randomBytes(16).toString('base64')}$`;
  const salt = Buffer.from(weaker.split('$')[4], 'base64');
  const key = crypto.scryptSync('p', salt, 64, { N: 1024, r: 8, p: 1 });
  assert.deepEqual(await sr02.verifyPassword(weaker + key.toString('base64'), 'p'), { ok: true, scheme: 'scrypt', needsRehash: true });
});

test('verifyUserPassword upgrades a legacy hash with compare-and-swap and never fails the sign-in', async () => {
  const legacy = crypto.createHash('sha256').update('pw').digest('hex');
  const calls = [];
  const pool = { query: async (sql, args) => { calls.push([sql, args]); return { rowCount: 1 }; } };
  assert.equal(await sr02.verifyUserPassword(pool, { id: 7, password_hash: legacy }, 'pw'), true);
  assert.match(calls[0][0], /WHERE id=\$2 AND password_hash=\$3/);
  assert.equal(calls[0][1][2], legacy);
  assert.match(calls[0][1][0], /^scrypt\$/);
  const boom = { query: async () => { throw new Error('db down'); } };
  assert.equal(await sr02.verifyUserPassword(boom, { id: 7, password_hash: legacy }, 'pw'), true);
  assert.equal(await sr02.verifyUserPassword(pool, null, 'pw'), false);
});

test('token redaction keeps a fingerprint and leaves other text alone', () => {
  const a = 'howdi-admin-' + 'ab'.repeat(32);
  const s = 'howdi-session-' + Buffer.from('1:2:' + 'cd'.repeat(18)).toString('base64url');
  const out = sr02.redactTokens({ actor: a, nested: [`x ${s} y`], n: 3, keep: 'admin:shared#1234' });
  const fp = crypto.createHash('sha256').update(a).digest('hex').slice(0, 16);
  assert.equal(out.actor, `[REDACTED-TOKEN sha256:${fp}]`);
  assert.ok(!out.nested[0].includes(s) && out.nested[0].startsWith('x [REDACTED-TOKEN sha256:'));
  assert.equal(out.n, 3);
  assert.equal(out.keep, 'admin:shared#1234');
});

test('throttle address trusts X-Forwarded-For only for declared proxy hops', () => {
  const req = { socket: { remoteAddress: '10.0.0.5' }, headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' } };
  assert.equal(sr02.clientAddress(req, 0), '10.0.0.5');
  assert.equal(sr02.clientAddress(req, 1), '3.3.3.3');
  assert.equal(sr02.clientAddress(req, 2), '2.2.2.2');
  assert.equal(sr02.clientAddress({ socket: { remoteAddress: '10.0.0.5' }, headers: {} }, 2), '10.0.0.5');
  assert.equal(sr02.clientAddress(req, -1), '10.0.0.5');
});

test('throttle limits are bounded', () => {
  for (const [k, v] of Object.entries(sr02.THROTTLE_LIMITS)) {
    assert.ok(v.max >= 1 && v.max <= 100 && v.windowMs <= 3600000 && v.lockMs <= 3600000, k);
  }
});
