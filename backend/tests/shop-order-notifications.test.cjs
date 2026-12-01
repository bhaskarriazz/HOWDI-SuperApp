'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrderNotification, notifyVendorsOfConfirmedOrder } = require('../shop-order-notifications.cjs');

const ORDER = '2e9c01c2-9845-4d2d-a5fc-d57d26f2779b';

test('notification uses authenticated customer notification storage and public order reference, never legacy user_notifications', async () => {
  const calls = [];
  const client = { async query(sql, values) { calls.push({ sql: String(sql), values }); return { rows: [{ id: 7 }] }; } };
  assert.equal(await createOrderNotification(client, { userId: 9201, orderId: ORDER, title: 'Test order', message: 'No real payment.' }), true);
  assert.match(calls[0].sql, /pg_advisory_xact_lock\(hashtextextended\(\$1,0\)\)/);
  assert.match(calls[1].sql, /INSERT INTO customer_notifications/);
  assert.match(calls[1].sql, /WHERE NOT EXISTS/);
  assert.doesNotMatch(calls[1].sql, /user_notifications/);
  assert.deepEqual(calls[1].values.slice(0, 3), [9201, 'Test order', 'No real payment.']);
  assert.equal(calls[1].values[5], ORDER);
  assert.match(calls[1].values[4], new RegExp(ORDER));
});

test('pool callers get a transaction-scoped idempotency lock on one checked-out connection', async () => {
  const calls = []; let released = 0;
  const connection = { async query(sql) {
    calls.push(String(sql).trim());
    return { rows: sql.includes('INSERT INTO customer_notifications') ? [{ id: 8 }] : [] };
  }, release() { released++; } };
  const pool = { async connect() { return connection; }, async query() { throw new Error('Pool.query must not split the lock transaction'); } };
  assert.equal(await createOrderNotification(pool, { userId: 9201, orderId: ORDER, title: 'Delivery update', message: 'Test' }), true);
  assert.deepEqual(calls.map(x => x.split(/\s+/)[0]), ['BEGIN', 'SELECT', 'INSERT', 'COMMIT']);
  assert.equal(released, 1);
});

test('invalid references and recipients fail closed without database writes', async () => {
  let calls = 0;
  const client = { async query() { calls++; return { rows: [] }; } };
  assert.equal(await createOrderNotification(client, { userId: 0, orderId: ORDER, title: 'x', message: 'y' }), false);
  assert.equal(await createOrderNotification(client, { userId: 1, orderId: 'not-a-uuid', title: 'x', message: 'y' }), false);
  assert.deepEqual(await notifyVendorsOfConfirmedOrder(client, { orderId: 'not-a-uuid', confirmationKind: 'TEST_SIMULATED' }), { notified: 0 });
  assert.equal(calls, 0);
});

test('only verified provider, isolated simulated payment, or explicitly simulated COD states notify vendors', async () => {
  for (const [kind, payment, confirmation, expected] of [
    ['PROVIDER_VERIFIED', 'PAID', 'CONFIRMED_PAID', 2],
    ['TEST_SIMULATED', 'SIMULATED', 'CONFIRMED_SIMULATED', 2],
    ['TEST_COD', 'PENDING', 'CONFIRMED_COD', 2],
    ['PROVIDER_VERIFIED', 'PENDING', 'CONFIRMED_PAID', 0],
    ['TEST_SIMULATED', 'PAID', 'CONFIRMED_SIMULATED', 0],
  ]) {
    const calls = [];
    const client = { async query(sql, values) {
      const text = String(sql).replace(/\s+/g, ' ').trim(); calls.push({ text, values });
      if (text.startsWith('SELECT id,order_number,payment_status,confirmation_state'))
        return { rows: [{ id: ORDER, order_number: 'HOWDI-TEST-7', payment_status: payment, confirmation_state: confirmation }] };
      if (text.startsWith('SELECT DISTINCT vp.user_id')) return { rows: [{ user_id: 41 }, { user_id: 42 }] };
      if (text.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [{ pg_advisory_xact_lock: null }] };
      if (text.startsWith('INSERT INTO customer_notifications')) return { rows: [{ id: calls.length }] };
      throw new Error(`Unexpected query: ${text}`);
    } };
    const result = await notifyVendorsOfConfirmedOrder(client, { orderId: ORDER, confirmationKind: kind });
    assert.equal(result.notified, expected === 2 ? 2 : 0, `${kind}/${payment}/${confirmation}`);
    assert.equal(calls.filter(x => x.text.startsWith('INSERT INTO customer_notifications')).length, expected);
    assert.equal(calls.some(x => /email|sms|push|http/i.test(x.text)), false);
  }
});
