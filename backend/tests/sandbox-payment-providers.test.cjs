'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSandboxPaymentProviders } = require('../sandbox-payment-providers.cjs');

const ENV = {
  NODE_ENV: 'test', MONEY_DISABLED: 'true', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_SANDBOX_CHECKOUT: '1',
  HOWDI_SANDBOX_RAZORPAY_TEST: '1', HOWDI_RAZORPAY_TEST_KEY_ID: 'rzp_test_12345678',
  HOWDI_RAZORPAY_TEST_KEY_SECRET: 'test-secret-never-logged',
  HOWDI_RAZORPAY_TEST_WEBHOOK_SECRET: 'test-webhook-never-logged',
};
const catalogue = [{ sku: 'TEST-TOTE', name: 'Synthetic tote', unit_paise: 45000 }];
const request = (key = 'synthetic-order-key-0001') => ({
  method: 'POST', headers: { 'idempotency-key': key },
  body: { synthetic_preview: true, payment_method: 'razorpay_test', items: [{ sku: 'TEST-TOTE', quantity: 1 }] },
});

function fixture(fetchImpl) {
  let order = null;
  let calls = 0;
  const query = async (sql, values = []) => {
    if (sql === 'SELECT current_database() AS name') return { rows: [{ name: 'howdi_disposable_preview' }] };
    if (sql.includes("obj_description(pg_catalog.to_regclass('public.howdi_sandbox_provider_orders'")) return { rows: [{ ready: true }] };
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET state=')) {
      if (order && order.code === values[0] && order.state === 'creating') {
        order = { ...order, state: values[1], provider_order_id: values[2], payment_session_id: values[3] };
      }
      return { rows: [], rowCount: order?.code === values[0] ? 1 : 0 };
    }
    if (sql.startsWith('UPDATE public.howdi_sandbox_provider_orders SET')) {
      if (order && order.code === values[0] && order.user_id === values[3] && order.state === 'creating') {
        order = { ...order, provider_order_id: values[1], payment_session_id: values[2], state: 'pending' };
        return { rows: [order] };
      }
      return { rows: [] };
    }
    throw new Error('Unexpected pool query in isolated test fixture');
  };
  const client = { query: async (sql, values = []) => {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
    if (sql.includes('FROM public.howdi_sandbox_provider_orders WHERE user_id=$1 AND request_key=$2')) {
      return { rows: order && order.user_id === values[0] && order.request_key === values[1] ? [order] : [] };
    }
    if (sql.includes('count(*)::int AS count')) return { rows: [{ count: 0 }] };
    if (sql.includes('SELECT id FROM public.users')) return { rows: [{ id: values[0] }] };
    if (sql.startsWith('INSERT INTO public.howdi_sandbox_provider_orders')) {
      order = { code: values[0], user_id: values[1], request_key: values[2], request_hash: values[3],
        provider: values[4], items: JSON.parse(values[5]), total_paise: values[6], currency: 'INR',
        state: 'creating', provider_order_id: null, payment_session_id: null,
        created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 900000).toISOString() };
      return { rows: [order] };
    }
    throw new Error('Unexpected transaction query in isolated test fixture');
  }, release() {} };
  const pool = { query, connect: async () => client };
  const service = createSandboxPaymentProviders({ pool, catalogue, env: { ...ENV }, fetchImpl,
    getSessionUserFromRequest: async () => ({ id: 77, is_active: true, account_status: 'ACTIVE' }),
    getBody: async req => req.body,
    sendJSON: (res, status, payload) => { res.status = status; res.payload = payload; },
  });
  return { service, get order() { return order; }, get calls() { return calls; }, countCall() { calls += 1; } };
}

test('Razorpay sandbox creation uses server pricing and omits all customer PII', async () => {
  let sent;
  const f = fixture(async (url, options) => {
    sent = { url, options };
    return Response.json({ id: 'order_test123', amount: 45000, currency: 'INR', receipt: JSON.parse(options.body).receipt });
  });
  assert.equal(await f.service.initialize(), true);
  const res = { setHeader() {} };
  await f.service.handle(request(), res, new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(res.status, 201);
  assert.equal(res.payload.order.total_paise, 45000);
  assert.equal(res.payload.order.sandbox, true);
  assert.equal(res.payload.order.real_money, false);
  assert.match(sent.url, /^https:\/\/api\.razorpay\.com\/v1\/orders$/);
  assert.doesNotMatch(sent.options.body, /email|phone|password|test-secret-never-logged/i);
  assert.match(sent.options.headers.authorization, /^Basic /);
});

test('unknown provider outcome is marked uncertain and blocks a second provider call', async () => {
  const f = fixture(async () => { f.countCall(); throw new Error('simulated timeout'); });
  assert.equal(await f.service.initialize(), true);
  const first = { setHeader() {} };
  await f.service.handle(request(), first, new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(first.status, 503);
  assert.equal(first.payload.code, 'PROVIDER_OUTCOME_UNCERTAIN');
  assert.equal(f.order.state, 'uncertain');
  const second = { setHeader() {} };
  await f.service.handle(request(), second, new URL('http://local/api/v8/sandbox/checkout/provider-orders'));
  assert.equal(second.status, 409);
  assert.equal(second.payload.code, 'PROVIDER_RECONCILIATION_REQUIRED');
  assert.equal(f.calls, 1);
  assert.equal(second.payload.order, undefined);
});
