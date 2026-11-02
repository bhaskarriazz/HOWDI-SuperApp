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
