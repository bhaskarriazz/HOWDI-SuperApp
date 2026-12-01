'use strict';

const vendorOrderAccess = require('./vendor-order-access.cjs');

async function handleTransition({ client, order, items, requested, testMode = false, sendJSON }) {
  const transition = vendorOrderAccess.transitionDecision(order, items, requested, { testMode });
  if (!transition.ok) {
    await client.query('ROLLBACK');
    return {
      handled: true,
      transition,
      response: sendJSON(409, {
        status: 'error',
        code: transition.code,
        message: transition.message || 'The requested Vendor action is not valid for the current order state.',
      }),
    };
  }

  if (!transition.idempotent) return { handled: false, transition };

  const capabilities = vendorOrderAccess.vendorOrderCapabilities(order, items, { testMode });
  await client.query('COMMIT');
  return {
    handled: true,
    transition,
    response: sendJSON(200, {
      status: 'success',
      changed: false,
      idempotent: true,
      message: `Order already ${String(requested).trim().toLowerCase()}`,
      fulfillmentStatus: String(requested).trim().toUpperCase(),
      orderStatus: order.order_status,
      capabilities,
    }),
  };
}

module.exports = { handleTransition };
