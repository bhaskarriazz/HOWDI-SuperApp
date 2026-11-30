'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { handleTransition } = require('../vendor-order-status-boundary.cjs');

function harness() {
  const calls = [];
  const responses = [];
  const client = {
    async query(sql) {
      const statement = String(sql).trim();
      calls.push(statement);
      assert.doesNotMatch(statement, /^\s*(UPDATE|INSERT|DELETE)\b/i, 'the decision boundary must not write order data');
      return { rows: [] };
    },
  };
  const sendJSON = (status, body) => {
    responses.push({ status, body });
    return responses.at(-1);
  };
  return { calls, responses, client, sendJSON };
}

test('settled and refund-in-flight cancellation requests return the refund refusal and roll back before any write', async (t) => {
  for (const payment_status of ['PAID', 'PARTIALLY_REFUNDED', 'REFUND_PENDING', 'REFUNDED']) {
    await t.test(payment_status, async () => {
      const h = harness();
      const result = await handleTransition({
        client: h.client,
        order: { order_status: 'PROCESSING', payment_method: 'UPI', payment_status, confirmation_state: 'CONFIRMED_PAID' },
        items: [{ fulfillment_status: 'ACCEPTED' }],
        requested: 'CANCELLED',
        sendJSON: h.sendJSON,
      });

      assert.equal(result.handled, true);
      assert.equal(result.transition.code, 'PAID_ORDER_REQUIRES_REFUND_WORKFLOW');
      assert.deepEqual(h.calls, ['ROLLBACK']);
      assert.deepEqual(h.responses, [{
        status: 409,
        body: {
          status: 'error',
          code: 'PAID_ORDER_REQUIRES_REFUND_WORKFLOW',
          message: `An order with payment ${payment_status} cannot be marked CANCELLED here; use the cancellation/refund workflow.`,
        },
      }]);
    });
  }
});

test('an already-cancelled settled-order replay is refused and rolls back', async () => {
  const h = harness();
  const result = await handleTransition({
    client: h.client,
    order: { order_status: 'CANCELLED', payment_method: 'UPI', payment_status: 'PAID', confirmation_state: 'CONFIRMED_PAID' },
    items: [{ fulfillment_status: 'CANCELLED' }],
    requested: 'CANCELLED',
    sendJSON: h.sendJSON,
  });

  assert.equal(result.handled, true);
  assert.equal(result.transition.code, 'PAID_ORDER_REQUIRES_REFUND_WORKFLOW');
  assert.deepEqual(h.calls, ['ROLLBACK']);
  assert.equal(h.responses[0].status, 409);
  assert.equal(h.responses[0].body.code, 'PAID_ORDER_REQUIRES_REFUND_WORKFLOW');
});

test('confirmed COD cancellation proceeds to the existing mutation path', async () => {
  const h = harness();
  const result = await handleTransition({
    client: h.client,
    order: { order_status: 'PROCESSING', payment_method: 'COD', payment_status: 'COD_CONFIRMED', confirmation_state: 'CONFIRMED_COD' },
    items: [{ fulfillment_status: 'ACCEPTED' }],
    requested: 'CANCELLED',
    sendJSON: h.sendJSON,
  });

  assert.equal(result.handled, false);
  assert.deepEqual(result.transition, { ok: true, idempotent: false });
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.responses, []);
});

test('eligible confirmed COD cancellation replay commits and returns the established idempotent success', async () => {
  const h = harness();
  const result = await handleTransition({
    client: h.client,
    order: { order_status: 'CANCELLED', payment_method: 'COD', payment_status: 'COD_CONFIRMED', confirmation_state: 'CONFIRMED_COD' },
    items: [{ fulfillment_status: 'CANCELLED' }],
    requested: 'CANCELLED',
    sendJSON: h.sendJSON,
  });

  assert.equal(result.handled, true);
  assert.deepEqual(h.calls, ['COMMIT']);
  assert.equal(h.responses[0].status, 200);
  assert.equal(h.responses[0].body.changed, false);
  assert.equal(h.responses[0].body.idempotent, true);
  assert.equal(h.responses[0].body.orderStatus, 'CANCELLED');
});

test('unconfirmed payment keeps the existing payment-confirmation refusal at the response boundary', async () => {
  const h = harness();
  const result = await handleTransition({
    client: h.client,
    order: { order_status: 'PLACED', payment_method: 'UPI', payment_status: 'PENDING', confirmation_state: 'PENDING' },
    items: [{ fulfillment_status: 'NEW' }],
    requested: 'ACCEPTED',
    sendJSON: h.sendJSON,
  });

  assert.equal(result.transition.code, 'ORDER_PAYMENT_NOT_CONFIRMED');
  assert.deepEqual(h.calls, ['ROLLBACK']);
  assert.equal(h.responses[0].status, 409);
  assert.equal(h.responses[0].body.code, 'ORDER_PAYMENT_NOT_CONFIRMED');
});

test('production status route calls the boundary after session authorization and locked reads, before any writes', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const status = source.slice(source.indexOf('const vendorOrderStatusMatch='), source.indexOf('if(req.method==="GET" && pathname==="/api/vendor/products")'));
  const authorization = status.indexOf('loadVendorOperationAccess(client,{vendorProfileId:vendor.id,userId:user.id,lock:true})');
  const orderLock = status.indexOf('FOR UPDATE OF o');
  const itemLock = status.indexOf('ORDER BY id FOR UPDATE');
  const boundary = status.indexOf('vendorOrderStatusBoundary.handleTransition');
  const shipmentRead = status.indexOf('SELECT s.id,s.order_id,s.status,s.delivery_method,s.awb_code');
  const itemWrite = status.indexOf('UPDATE order_items SET fulfillment_status');

  assert.ok(authorization >= 0 && authorization < orderLock, 'session-owned Vendor authorization remains before scoped row locks');
  assert.ok(orderLock < itemLock && itemLock < boundary, 'the boundary remains inside the existing order/item lock transaction');
  assert.ok(boundary < shipmentRead && shipmentRead < itemWrite, 'refusals return before shipment work or item writes');
  assert.match(status, /if\(boundary\.handled\)return boundary\.response/);
  assert.match(status, /oi\.vendor_profile_id=\$2/);
});
