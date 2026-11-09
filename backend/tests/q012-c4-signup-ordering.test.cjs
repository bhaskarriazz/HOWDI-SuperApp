'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { handle } = require('../signup-flow.cjs');

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

function fixture() {
  const rows = [];
  const deliveries = [];
  const issued = [];
  let nextId = 1;
  let issueNo = 0;
  let latestCode = null;
  let releaseFirstDelivery;
  const firstDeliveryBlocked = new Promise((resolve) => { releaseFirstDelivery = resolve; });

  const pool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const text = String(sql).trim();
          if (text.startsWith('UPDATE auth_signup_pending SET expires_at')) {
            for (const row of rows) {
              if (row.phone === params[0] && !row.completed_at && row.expires_at > Date.now()) row.expires_at = 0;
            }
          } else if (text.startsWith('INSERT INTO auth_signup_pending')) {
            rows.push({ id: nextId++, token_hash: params[0], phone: params[1], expires_at: Date.now() + 30 * 60_000, verified_at: null, completed_at: null });
          }
          return { rows: [], rowCount: 1 };
        },
        release() {},
      };
    },
    async query(sql, params = []) {
      const text = String(sql).trim();
      if (text.includes('SELECT * FROM auth_signup_pending WHERE token_hash')) {
        return { rows: rows.filter((r) => r.token_hash === params[0]).map((r) => ({ ...r })) };
      }
      if (text.includes('UPDATE auth_signup_pending SET verified_at')) {
        const row = rows.find((r) => r.id === params[0] && !r.verified_at && !r.completed_at && r.expires_at > Date.now());
        if (row) row.verified_at = Date.now();
        return { rows: row ? [{ id: row.id }] : [], rowCount: row ? 1 : 0 };
      }
      throw new Error(`Unexpected query: ${text}`);
    },
  };

  const deps = {
    pool,
    sr04: {
      async issueOtp(_pool, phone, purpose) {
        assert.equal(purpose, 'signup');
        issueNo += 1;
        const code = issueNo === 1 ? '1111' : '2222';
        latestCode = code;
        issued.push({ phone, code });
        return code;
      },
      async verifyOtp(_pool, phone, code) {
        return code === latestCode && issued.some((x) => x.phone === phone)
          ? { ok: true }
          : { ok: false, reason: 'wrong' };
      },
    },
    otpDelivery: {
      async deliver(item) {
        deliveries.push({ ...item });
        if (item.code === '1111') await firstDeliveryBlocked;
      },
    },
    env: {},
    getBody: async (req) => req.body,
    sendJSON(_res, status, body) { _res.response = { status, body }; },
  };

  return { rows, deliveries, issued, deps, releaseFirstDelivery };
}

test('overlapping starts keep only the newest token live even when older OTP delivery is delayed', async () => {
  const f = fixture();
  const first = {};
  const firstStart = handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, first, '/api/auth/signup/start', f.deps);
  while (f.deliveries.length !== 1) await new Promise((resolve) => setImmediate(resolve));

  const second = {};
  const secondStart = handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, second, '/api/auth/signup/start', f.deps);
  await secondStart;
  f.releaseFirstDelivery();
  await firstStart;

  const oldToken = first.response.body.signup_token;
  const newToken = second.response.body.signup_token;
  assert.notEqual(oldToken, newToken);
  assert.equal(f.rows.filter((r) => r.expires_at > Date.now() && !r.completed_at).length, 1);
  assert.equal(f.deliveries.map((x) => x.code).join(','), '1111,2222');

  const staleVerify = {};
  await handle({ method: 'POST', body: { signup_token: oldToken, code: '1111' }, headers: {} }, staleVerify, '/api/auth/signup/verify', f.deps);
  assert.equal(staleVerify.response.status, 410);

  const wrongCurrentCode = {};
  await handle({ method: 'POST', body: { signup_token: newToken, code: '1111' }, headers: {} }, wrongCurrentCode, '/api/auth/signup/verify', f.deps);
  assert.equal(wrongCurrentCode.response.status, 400);

  const currentVerify = {};
  await handle({ method: 'POST', body: { signup_token: newToken, code: '2222' }, headers: {} }, currentVerify, '/api/auth/signup/verify', f.deps);
  assert.equal(currentVerify.response.status, 200);
});

test('resend does not reactivate an expired token or issue a cross-token verification', async () => {
  const f = fixture();
  const first = {};
  const second = {};
  const firstStart = handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, first, '/api/auth/signup/start', f.deps);
  while (f.deliveries.length !== 1) await new Promise((resolve) => setImmediate(resolve));
  f.releaseFirstDelivery();
  await firstStart;
  await handle({ method: 'POST', body: { phone: '9876543234' }, headers: {} }, second, '/api/auth/signup/start', f.deps);
  const staleResend = {};
  await handle({ method: 'POST', body: { signup_token: first.response.body.signup_token }, headers: {} }, staleResend, '/api/auth/signup/resend', f.deps);
  assert.equal(staleResend.response.status, 410);
  const currentResend = {};
  await handle({ method: 'POST', body: { signup_token: second.response.body.signup_token }, headers: {} }, currentResend, '/api/auth/signup/resend', f.deps);
  assert.equal(currentResend.response.status, 200);
});
