'use strict';

const ORDER_ROUTE = /^\/api\/orders\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/simulate-test-payment$/i;

function createShopTestPayment({ pool, getSessionUserFromRequest, getBody, sendJSON, enabled, notifyOrderVendors = null }) {
  if (!pool || typeof getSessionUserFromRequest !== 'function' || typeof getBody !== 'function' || typeof sendJSON !== 'function' || typeof enabled !== 'function') {
    throw new TypeError('Shop test payment dependencies are required');
  }
  async function handle(req, res, pathname) {
    const match = ORDER_ROUTE.exec(pathname);
    if (req.method !== 'POST' || !match) return false;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!enabled()) {
      sendJSON(res, 404, { status: 'error', code: 'SHOP_TEST_MODE_DISABLED', message: 'Shop test checkout is unavailable.' });
      return true;
    }
    let session;
    try { session = await getSessionUserFromRequest(req); }
    catch {
      sendJSON(res, 503, { status: 'error', code: 'SHOP_TEST_PAYMENT_UNAVAILABLE', message: 'Test payment could not be recorded.' });
      return true;
    }
    const userId = Number(session?.id);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      sendJSON(res, 401, { status: 'error', code: 'CUSTOMER_SESSION_REQUIRED', message: 'Customer session is missing or expired.' });
      return true;
    }
    let body;
    try { body = await getBody(req); }
    catch {
      sendJSON(res, 400, { status: 'error', code: 'TEST_RESULT_INVALID', message: 'Choose success or failure for the test simulation.' });
      return true;
    }
    const result = String(body?.result || '').toLowerCase();
    if (!['success', 'failure'].includes(result)) {
      sendJSON(res, 400, { status: 'error', code: 'TEST_RESULT_INVALID', message: 'Choose success or failure for the test simulation.' });
      return true;
    }
    let client;
    let open = false;
    let discardClient = false;
    let commitAttempted = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN'); open = true;
      const order = (await client.query(`SELECT id,order_number,user_id,status,payment_status,confirmation_state,grand_total,currency
        FROM orders WHERE id=$1 AND user_id=$2 FOR UPDATE`, [match[1], userId])).rows[0];
      if (!order) {
        await client.query('ROLLBACK'); open = false;
        sendJSON(res, 404, { status: 'error', code: 'ORDER_NOT_FOUND', message: 'Order not found.' }); return true;
      }
      if (String(order.payment_status).toUpperCase() === 'SIMULATED' && String(order.confirmation_state).toUpperCase() === 'CONFIRMED_SIMULATED') {
        commitAttempted = true; await client.query('COMMIT'); open = false;
        sendJSON(res, 200, { status: 'success', idempotent: true, simulation: { status: 'SIMULATED', outcome: 'success', realMoney: false, ledgerPosted: false } }); return true;
      }
      const attempt = (await client.query(`SELECT a.id,a.status,a.payment_kind,a.attempt_no,a.expected_amount,a.expected_currency,
              a.transaction_id,a.provider,a.failure_reason,t.status AS transaction_status,t.amount AS transaction_amount,
              t.currency AS transaction_currency,t.source AS transaction_source
          FROM commerce_payment_attempts a JOIN payment_transactions t ON t.id=a.transaction_id
         WHERE a.order_id=$1 AND a.customer_user_id=$2 AND t.order_id=$1 AND t.customer_user_id=$2 AND t.source='CHECKOUT'
         ORDER BY a.attempt_no DESC,a.created_at DESC LIMIT 1 FOR UPDATE OF a,t`, [order.id, userId])).rows[0];
      if (String(order.payment_status).toUpperCase() === 'FAILED'
          && String(order.confirmation_state).toUpperCase() === 'PAYMENT_FAILED'
          && result === 'failure' && String(attempt?.provider || '').toUpperCase() === 'HOWDI_TEST_SIMULATOR'
          && String(attempt?.failure_reason || '') === 'HOWDI_TEST_SIMULATED_FAILURE') {
        await client.query('COMMIT'); open = false;
        sendJSON(res, 200, { status: 'success', idempotent: true, simulation: { status: 'FAILED', outcome: 'failure', realMoney: false, ledgerPosted: false } }); return true;
      }
      if (String(order.status || '').toUpperCase() !== 'PLACED'
          || String(order.payment_status).toUpperCase() !== 'PENDING'
          || String(order.confirmation_state).toUpperCase() !== 'AWAITING_PAYMENT') {
        await client.query('ROLLBACK'); open = false;
        sendJSON(res, 409, { status: 'error', code: 'ORDER_NOT_AWAITING_TEST_PAYMENT', message: 'This order cannot accept a test payment result.' }); return true;
      }
      if (!attempt || String(attempt.payment_kind).toUpperCase() !== 'ONLINE' || String(attempt.status).toUpperCase() !== 'AWAITING_PROVIDER') {
        await client.query('ROLLBACK'); open = false;
        sendJSON(res, 409, { status: 'error', code: 'TEST_PAYMENT_ATTEMPT_UNAVAILABLE', message: 'An active online test attempt is required.' }); return true;
      }
      const toPaise = value => {
        const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? ''));
        return match ? (BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0') || '0')) : null;
      };
      const expectedPaise = toPaise(attempt.expected_amount);
      if (expectedPaise === null
          || expectedPaise !== toPaise(order.grand_total)
          || expectedPaise !== toPaise(attempt.transaction_amount)
          || String(attempt.expected_currency || '').toUpperCase() !== String(order.currency || '').toUpperCase()
          || String(attempt.expected_currency || '').toUpperCase() !== String(attempt.transaction_currency || '').toUpperCase()
          || String(order.currency || '').toUpperCase() !== 'INR'
          || String(attempt.transaction_status || '').toUpperCase() !== 'PENDING'
          || String(attempt.transaction_source || '').toUpperCase() !== 'CHECKOUT') {
        await client.query('ROLLBACK'); open = false;
        sendJSON(res, 409, { status: 'error', code: 'TEST_PAYMENT_BINDING_MISMATCH', message: 'The test attempt does not match this order.' }); return true;
      }
      if (result === 'failure') {
        await client.query(`UPDATE commerce_payment_attempts SET status='FAILED',failure_reason='HOWDI_TEST_SIMULATED_FAILURE',updated_at=NOW() WHERE id=$1`, [attempt.id]);
        await client.query(`UPDATE orders SET payment_status='FAILED',confirmation_state='PAYMENT_FAILED',updated_at=NOW() WHERE id=$1`, [order.id]);
      } else {
        await client.query(`UPDATE commerce_payment_attempts SET status='SIMULATED',provider='HOWDI_TEST_SIMULATOR',failure_reason=NULL,updated_at=NOW() WHERE id=$1`, [attempt.id]);
        await client.query(`UPDATE orders SET payment_status='SIMULATED',confirmation_state='CONFIRMED_SIMULATED',confirmed_at=COALESCE(confirmed_at,NOW()),updated_at=NOW() WHERE id=$1`, [order.id]);
      }
      await client.query(`INSERT INTO commerce_payment_lifecycle_events(order_id,attempt_id,transaction_id,event_type,from_status,to_status,actor,reason,metadata)
        VALUES($1,$2,$3,'TEST_PAYMENT_SIMULATED',$4,$5,$6,$7,$8::jsonb)`, [order.id, attempt.id, attempt.transaction_id, attempt.status,
        result === 'success' ? 'SIMULATED' : 'FAILED', String(userId), result === 'failure' ? 'HOWDI_TEST_SIMULATED_FAILURE' : null,
        JSON.stringify({ testMode: true, simulated: true, realMoney: false, financialLedgerChanged: false })]);
      if (result === 'success' && typeof notifyOrderVendors === 'function') {
        await notifyOrderVendors(client, { orderId: order.id, confirmationKind: 'TEST_SIMULATED' });
      }
      commitAttempted = true; await client.query('COMMIT'); open = false;
      sendJSON(res, 200, { status: 'success', orderReference: order.order_number,
        simulation: { status: result === 'success' ? 'SIMULATED' : 'FAILED', outcome: result,
          amount: Number(attempt.expected_amount), currency: attempt.expected_currency || 'INR', realMoney: false, ledgerPosted: false } });
      return true;
    } catch {
      if (commitAttempted) discardClient = true;
      if (open) {
        try { await client.query('ROLLBACK'); }
        catch { discardClient = true; }
      }
      sendJSON(res, 503, { status: 'error', code: 'SHOP_TEST_PAYMENT_UNAVAILABLE', message: 'Test payment could not be recorded.' });
      return true;
    } finally { if (client) client.release(discardClient ? new Error('Test payment transaction cleanup failed') : undefined); }
  }
  return { handle };
}

module.exports = { createShopTestPayment };
