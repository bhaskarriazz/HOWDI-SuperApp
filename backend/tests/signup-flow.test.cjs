'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { handle, hashToken } = require('../signup-flow.cjs');

function fixture({ failAt } = {}) {
  const calls = [];
  const deliveries = [];
  let released = 0;
  const client = {
    async query(sql, params = []) {
      calls.push({ sql: String(sql).trim(), params });
      if (failAt && String(sql).includes(failAt)) throw new Error('injected database failure');
      return { rows: [], rowCount: 0 };
    },
    release() { released += 1; },
  };
  const deps = {
    pool: { async connect() { return client; } },
    sr04: { async issueOtp() { return '1234'; } },
    otpDelivery: { async deliver(item) { deliveries.push(item); } },
    env: {},
    getBody: async (req) => req.body,
    sendJSON(_res, status, body) { _res.response = { status, body }; },
  };
  return { calls, deliveries, released: () => released, deps };
}

function overlappingAttemptsFixture() {
  const rows = [];
  const calls = [];
  const deliveries = [];
  const verifyCalls = [];
  let nextId = 1;
  let otpConsumed = false;
  let issueCount = 0;
  const pool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const text = String(sql).trim(); calls.push({ sql: text, params });
          if (text.startsWith('UPDATE auth_signup_pending SET expires_at')) {
            for (const row of rows) if (row.phone === params[0] && !row.completed_at && new Date(row.expires_at).getTime() > Date.now()) row.expires_at = new Date(0);
          }
          if (text.startsWith('INSERT INTO auth_signup_pending')) rows.push({ id: nextId++, token_hash: params[0], phone: params[1], expires_at: new Date(Date.now() + 30 * 60_000), verified_at: null, completed_at: null });
          return { rows: [], rowCount: 1 };
        },
        release() {},
      };
    },
    async query(sql, params = []) {
      calls.push({ sql: String(sql).trim(), params });
      if (/SELECT \* FROM auth_signup_pending WHERE token_hash/.test(sql)) return { rows: rows.filter((r) => r.token_hash === params[0]).map((r) => ({ ...r })) };
      if (/UPDATE auth_signup_pending SET verified_at/.test(sql)) {
        const row = rows.find((r) => r.id === params[0] && !r.verified_at && !r.completed_at && new Date(r.expires_at).getTime() > Date.now());
        if (row) row.verified_at = new Date();
        return { rows: row ? [{ id: row.id }] : [], rowCount: row ? 1 : 0 };
      }
      throw new Error(`Unexpected pool query: ${sql}`);
    },
  };
  const deps = {
    pool,
    sr04: {
      async issueOtp(_pool, phone, purpose) { issueCount += 1; return issueCount === 1 && purpose === 'signup' ? '1234' : null; },
      async verifyOtp(_pool, phone, code, opts) { verifyCalls.push({ phone, code, purpose: opts.purpose }); if (code === '1234' && !otpConsumed) { otpConsumed = true; return { ok: true }; } return { ok: false, reason: 'wrong' }; },
    },
    otpDelivery: { async deliver(item) { deliveries.push(item); } },
    env: {}, getBody: async (req) => req.body,
    sendJSON(_res, status, body) { _res.response = { status, body }; },
  };
  return { rows, calls, deliveries, verifyCalls, deps };
}

test('signup start atomically expires prior attempts and inserts only a token hash under a phone lock', async () => {
  const f = fixture();
  const res = {};
  assert.equal(await handle({ method: 'POST', body: { phone: '+91 98765 43234' }, headers: {} }, res, '/api/auth/signup/start', f.deps), true);
  assert.equal(res.response.status, 200);
  assert.equal(res.response.body.code_length, 4);
  assert.equal(res.response.body.masked_phone, '******34');
  assert.match(res.response.body.signup_token, /^howdi-signup-[A-Za-z0-9_-]{43}$/);
  assert.equal(Object.hasOwn(res.response.body, 'code'), false);
  assert.deepEqual(f.calls.map((x) => x.sql), [
    'BEGIN',
    `SELECT pg_advisory_xact_lock(hashtextextended('auth.signup:' || $1::text, 0))`,
    'UPDATE auth_signup_pending SET expires_at = NOW() WHERE phone = $1 AND completed_at IS NULL AND expires_at > NOW()',
    'INSERT INTO auth_signup_pending (token_hash, phone, expires_at) VALUES ($1, $2, NOW() + ($3::int * INTERVAL \'1 minute\'))',
    'COMMIT',
  ]);
  assert.deepEqual(f.calls[1].params, ['9876543234']);
  assert.equal(f.calls[3].params[0], hashToken(res.response.body.signup_token));
  assert.notEqual(f.calls[3].params[0], res.response.body.signup_token);
  assert.deepEqual(f.deliveries, [{ phone: '9876543234', code: '1234' }]);
  assert.equal(f.released(), 1);
});

test('signup start rolls back and does not deliver OTP when pending-attempt insert fails', async () => {
  const f = fixture({ failAt: 'INSERT INTO auth_signup_pending' });
  await assert.rejects(handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, {}, '/api/auth/signup/start', f.deps), /injected database failure/);
  assert.equal(f.calls.at(-1).sql, 'ROLLBACK');
  assert.equal(f.calls.some((x) => x.sql === 'COMMIT'), false);
  assert.deepEqual(f.deliveries, []);
  assert.equal(f.released(), 1);
});

test('signup start rejects invalid phone before opening a transaction', async () => {
  const f = fixture();
  const res = {};
  await handle({ method: 'POST', body: { phone: '123' }, headers: {} }, res, '/api/auth/signup/start', f.deps);
  assert.equal(res.response.status, 400);
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.deliveries, []);
});

test('a newer overlapping signup token invalidates the older token without discarding the phone OTP', async () => {
  const f = overlappingAttemptsFixture();
  const first = {};
  const second = {};
  await handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, first, '/api/auth/signup/start', f.deps);
  await handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, second, '/api/auth/signup/start', f.deps);
  const tokenA = first.response.body.signup_token;
  const tokenB = second.response.body.signup_token;
  assert.notEqual(tokenA, tokenB);

  const oldStatus = {};
  const newStatus = {};
  await handle({ method: 'GET', headers: { 'x-signup-token': tokenA } }, oldStatus, '/api/auth/signup/status', f.deps);
  await handle({ method: 'GET', headers: { 'x-signup-token': tokenB } }, newStatus, '/api/auth/signup/status', f.deps);
  assert.equal(oldStatus.response.body.stage, 'expired');
  assert.equal(newStatus.response.body.stage, 'code_pending');

  const oldVerify = {};
  const oldResend = {};
  await handle({ method: 'POST', body: { signup_token: tokenA, code: '1234' }, headers: {} }, oldVerify, '/api/auth/signup/verify', f.deps);
  await handle({ method: 'POST', body: { signup_token: tokenA }, headers: {} }, oldResend, '/api/auth/signup/resend', f.deps);
  assert.equal(oldVerify.response.status, 410);
  assert.equal(oldResend.response.status, 410);
  assert.equal(f.verifyCalls.length, 0, 'the expired attempt is rejected before OTP verification');

  const newVerify = {};
  await handle({ method: 'POST', body: { signup_token: tokenB, code: '1234' }, headers: {} }, newVerify, '/api/auth/signup/verify', f.deps);
  assert.equal(newVerify.response.status, 200, 'the phone-bound OTP remains usable for the current pending attempt');
  assert.equal(f.deliveries.length, 1, 'cooldown did not send a duplicate OTP');
  assert.equal(f.rows.filter((r) => new Date(r.expires_at).getTime() > Date.now() && !r.completed_at).length, 1);
});
