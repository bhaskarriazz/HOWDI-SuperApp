'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createShopTestPayment } = require('../shop-test-payment.cjs');

const PATH = '/api/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/simulate-test-payment';

function fixture({ enabled = true, user = { id: 42 }, order = null, attempt = null, throwOn = null, rollbackFails = false } = {}) {
  const state = {
    order: order || { id: PATH.split('/')[3], order_number: 'HOWDI-TEST-1', user_id: 42, status: 'PLACED',
      payment_status: 'PENDING', confirmation_state: 'AWAITING_PAYMENT', grand_total: '123.45', currency: 'INR' },
    attempt: attempt || { id: 'attempt-1', status: 'AWAITING_PROVIDER', payment_kind: 'ONLINE', attempt_no: 1,
      expected_amount: '123.45', expected_currency: 'INR', transaction_id: 9001, provider: 'HOWDI', failure_reason: null,
      transaction_status: 'PENDING', transaction_amount: '123.45', transaction_currency: 'INR', transaction_source: 'CHECKOUT' },
  };
  const calls = []; const output = []; const notifications = []; let releasedWith = null;
  const client = { async query(sql, values = []) {
    calls.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), values });
    if (throwOn && String(sql).includes(throwOn)) throw new Error('synthetic database failure');
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      if (sql === 'ROLLBACK' && rollbackFails) throw new Error('connection failed during rollback');
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('FROM orders WHERE id=$1 AND user_id=$2')) {
      if (!state.order || Number(state.order.user_id) !== Number(values[1]) || state.order.id !== values[0]) return { rows: [] };
      return { rows: [{ ...state.order }] };
    }
    if (sql.includes('FROM commerce_payment_attempts a JOIN payment_transactions t')) {
      return { rows: state.attempt ? [{ ...state.attempt }] : [] };
    }
    if (sql.startsWith('UPDATE commerce_payment_attempts')) {
      if (values[0] !== state.attempt.id) throw new Error('wrong attempt owner');
      if (sql.includes("status='SIMULATED'")) Object.assign(state.attempt, { status: 'SIMULATED', provider: 'HOWDI_TEST_SIMULATOR', failure_reason: null });
      else Object.assign(state.attempt, { status: 'FAILED', provider: 'HOWDI_TEST_SIMULATOR', failure_reason: 'HOWDI_TEST_SIMULATED_FAILURE' });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('UPDATE orders')) {
      if (values[0] !== state.order.id) throw new Error('wrong order owner');
      if (sql.includes("payment_status='SIMULATED'")) Object.assign(state.order, { payment_status: 'SIMULATED', confirmation_state: 'CONFIRMED_SIMULATED' });
      else Object.assign(state.order, { payment_status: 'FAILED', confirmation_state: 'PAYMENT_FAILED' });
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith('INSERT INTO commerce_payment_lifecycle_events')) return { rows: [], rowCount: 1 };
    if (/UPDATE\s+payment_transactions/i.test(sql)) throw new Error('test simulation must not update a transaction row');
    throw new Error(`unexpected SQL: ${sql}`);
  }, release(error) { releasedWith = error || null; } };
  const api = createShopTestPayment({
    pool: { connect: async () => client }, getSessionUserFromRequest: async () => user,
    getBody: async req => req.body || {}, sendJSON: (_res, status, body) => { output.push({ status, body }); }, enabled: () => enabled,
    notifyOrderVendors: async (_client, input) => { notifications.push(input); },
  });
  const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
  return { api, state, calls, output, notifications, res, get releasedWith() { return releasedWith; } };
}

test('disabled route never reads session or opens a database connection', async () => {
  let sessions = 0, connects = 0; const out = [];
  const api = createShopTestPayment({ pool: { connect: async () => { connects++; } },
    getSessionUserFromRequest: async () => { sessions++; return { id: 1 }; }, getBody: async () => ({}),
    sendJSON: (_r, status, body) => out.push({ status, body }), enabled: () => false });
  assert.equal(await api.handle({ method: 'POST' }, { setHeader() {} }, PATH), true);
  assert.equal(out[0].status, 404); assert.equal(sessions, 0); assert.equal(connects, 0);
});

test('authentication and ownership failures are private and indistinguishable for foreign orders', async () => {
  const signedOut = fixture({ user: null });
  await signedOut.api.handle({ method: 'POST', body: { result: 'success' } }, signedOut.res, PATH);
  assert.equal(signedOut.output[0].status, 401); assert.equal(signedOut.calls.length, 0);
  const foreign = fixture({ order: { id: PATH.split('/')[3], order_number: 'HOWDI-TEST-1', user_id: 99, status: 'PLACED',
    payment_status: 'PENDING', confirmation_state: 'AWAITING_PAYMENT', grand_total: '123.45', currency: 'INR' } });
  await foreign.api.handle({ method: 'POST', body: { result: 'success' } }, foreign.res, PATH);
  assert.equal(foreign.output[0].status, 404); assert.equal(foreign.calls.some(x => x.sql.startsWith('UPDATE')), false);
  assert.equal(foreign.res.headers['Cache-Control'], 'private, no-store');
});

test('owner success simulation is amount-bound, idempotent, and never marks a payment transaction paid', async () => {
  const f = fixture(); const req = { method: 'POST', body: { result: 'success' } };
  await f.api.handle(req, f.res, PATH);
  assert.equal(f.output[0].status, 200);
  assert.deepEqual(f.output[0].body.simulation, { status: 'SIMULATED', outcome: 'success', amount: 123.45, currency: 'INR', realMoney: false, ledgerPosted: false });
  assert.equal(f.state.order.payment_status, 'SIMULATED'); assert.equal(f.state.order.confirmation_state, 'CONFIRMED_SIMULATED');
  assert.equal(f.state.attempt.status, 'SIMULATED'); assert.equal(f.state.attempt.provider, 'HOWDI_TEST_SIMULATOR');
  assert.equal(f.calls.some(x => /UPDATE\s+payment_transactions/i.test(x.sql)), false);
  assert.equal(f.calls.some(x => x.sql.startsWith('INSERT INTO commerce_payment_lifecycle_events')), true);
  assert.deepEqual(f.notifications, [{ orderId: f.state.order.id, confirmationKind: 'TEST_SIMULATED' }]);
  await f.api.handle(req, f.res, PATH);
  assert.equal(f.output[1].status, 200); assert.equal(f.output[1].body.idempotent, true);
  assert.equal(f.calls.filter(x => x.sql.startsWith('UPDATE')).length, 2);
  assert.equal(f.notifications.length, 1);
});

test('failure simulation is idempotent and does not open retries or report a charge', async () => {
  const f = fixture(); const req = { method: 'POST', body: { result: 'failure' } };
  await f.api.handle(req, f.res, PATH);
  assert.equal(f.output[0].status, 200); assert.equal(f.output[0].body.simulation.status, 'FAILED');
  assert.equal(f.state.order.payment_status, 'FAILED'); assert.equal(f.state.order.confirmation_state, 'PAYMENT_FAILED');
  assert.equal(f.state.attempt.status, 'FAILED'); assert.equal(f.state.attempt.provider, 'HOWDI_TEST_SIMULATOR');
  assert.equal(f.notifications.length, 0);
  await f.api.handle(req, f.res, PATH);
  assert.equal(f.output[1].body.idempotent, true); assert.equal(f.output[1].body.simulation.outcome, 'failure');
});

test('malformed results and mismatched amount/currency fail before writes', async () => {
  const invalid = fixture(); await invalid.api.handle({ method: 'POST', body: {} }, invalid.res, PATH);
  assert.equal(invalid.output[0].status, 400); assert.equal(invalid.calls.length, 0);
  const mismatch = fixture({ attempt: { ...fixture().state.attempt, expected_amount: '123.46' } });
  await mismatch.api.handle({ method: 'POST', body: { result: 'success' } }, mismatch.res, PATH);
  assert.equal(mismatch.output[0].status, 409); assert.equal(mismatch.output[0].body.code, 'TEST_PAYMENT_BINDING_MISMATCH');
  assert.equal(mismatch.calls.some(x => x.sql.startsWith('UPDATE')), false);
});

test('rollback failure discards the pooled client and reports an unavailable result', async () => {
  const f = fixture({ throwOn: 'UPDATE commerce_payment_attempts', rollbackFails: true });
  await f.api.handle({ method: 'POST', body: { result: 'success' } }, f.res, PATH);
  assert.equal(f.output.at(-1).status, 503); assert.ok(f.releasedWith instanceof Error);
});
