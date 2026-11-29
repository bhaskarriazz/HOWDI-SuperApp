'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createShopCustomerReceipt } = require('../shop-customer-receipt.cjs');

const PATH = '/api/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/confirm-receipt';

function fixture({ enabled = true, customer = { id: 42 }, order = null, shipments = [{ id: 'ship-1', status: 'DELIVERED' }, { id: 'ship-2', status: 'DELIVERED' }] } = {}) {
  const state = { order: order || { id: PATH.split('/')[3], status: 'DELIVERED', user_id: 42 }, shipments: shipments.map(x => ({ ...x })), events: [] };
  const calls = []; const output = [];
  const client = { async query(sql, values = []) {
    calls.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), values });
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
    if (sql.includes('FROM orders WHERE id=$1 AND user_id=$2')) {
      return state.order && state.order.id === values[0] && Number(state.order.user_id) === Number(values[1]) ? { rows: [{ ...state.order }] } : { rows: [] };
    }
    if (sql.includes('FROM order_shipments WHERE order_id=$1')) return { rows: state.shipments.map(x => ({ ...x })) };
    if (sql.includes("FROM commerce_fulfillment_events")) {
      return { rows: state.events.some(e => e.orderId === values[0] && e.shipmentId === values[1] && e.actorReference === values[2]) ? [{ '?column?': 1 }] : [] };
    }
    if (sql.startsWith('INSERT INTO commerce_fulfillment_events')) {
      state.events.push({ orderId: values[1], shipmentId: values[0], actorReference: values[2] }); return { rows: [], rowCount: 1 };
    }
    throw new Error(`unexpected SQL: ${sql}`);
  }, release() {} };
  const api = createShopCustomerReceipt({ pool: { connect: async () => client }, requireCustomerSession: async () => customer,
    sendJSON: (_r, status, body) => output.push({ status, body }), enabled: () => enabled });
  const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
  return { api, state, calls, output, res };
}

test('receipt route stays unmounted when TEST MODE is off', async () => {
  let auth = 0, connect = 0; const out = [];
  const api = createShopCustomerReceipt({ pool: { connect: async () => { connect++; } }, requireCustomerSession: async () => { auth++; return { id: 1 }; },
    sendJSON: (_r, status, body) => out.push({ status, body }), enabled: () => false });
  await api.handle({ method: 'POST' }, { setHeader() {} }, PATH);
  assert.equal(out[0].status, 404); assert.equal(auth, 0); assert.equal(connect, 0);
});

test('receipt requires an owner session and hides foreign order references', async () => {
  const signedOut = fixture({ customer: null });
  await signedOut.api.handle({ method: 'POST' }, signedOut.res, PATH);
  assert.equal(signedOut.output[0].status, 401); assert.equal(signedOut.calls.length, 0);
  const foreign = fixture({ order: { id: PATH.split('/')[3], status: 'DELIVERED', user_id: 99 } });
  await foreign.api.handle({ method: 'POST' }, foreign.res, PATH);
  assert.equal(foreign.output[0].status, 404); assert.equal(foreign.state.events.length, 0);
});

test('customer acknowledgement records an idempotent event only after every provider-confirmed shipment is delivered', async () => {
  const pending = fixture({ shipments: [{ id: 'ship-1', status: 'DELIVERED' }, { id: 'ship-2', status: 'OUT_FOR_DELIVERY' }] });
  await pending.api.handle({ method: 'POST' }, pending.res, PATH);
  assert.equal(pending.output[0].status, 409); assert.equal(pending.state.events.length, 0);
  const f = fixture();
  await f.api.handle({ method: 'POST' }, f.res, PATH);
  assert.equal(f.output[0].status, 200); assert.equal(f.output[0].body.receipt.status, 'CUSTOMER_CONFIRMED');
  assert.equal(f.state.events.length, 2); assert.equal(f.calls.some(x => /^UPDATE /.test(x.sql)), false);
  await f.api.handle({ method: 'POST' }, f.res, PATH);
  assert.equal(f.output[1].status, 200); assert.equal(f.output[1].body.idempotent, true); assert.equal(f.state.events.length, 2);
  assert.equal(f.res.headers['Cache-Control'], 'private, no-store');
});
