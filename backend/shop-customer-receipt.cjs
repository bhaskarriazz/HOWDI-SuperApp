'use strict';

const ORDER_ROUTE = /^\/api\/orders\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/confirm-receipt$/i;

function createShopCustomerReceipt({ pool, requireCustomerSession, sendJSON, enabled }) {
  if (!pool || typeof requireCustomerSession !== 'function' || typeof sendJSON !== 'function' || typeof enabled !== 'function') {
    throw new TypeError('Shop customer receipt dependencies are required');
  }

  async function handle(req, res, pathname) {
    const match = ORDER_ROUTE.exec(pathname);
    if (req.method !== 'POST' || !match) return false;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!enabled()) {
      sendJSON(res, 404, { status: 'error', code: 'SHOP_TEST_MODE_DISABLED', message: 'Shop test checkout is unavailable.' });
      return true;
    }
    let customer;
    try { customer = await requireCustomerSession(req); }
    catch {
      sendJSON(res, 503, { status: 'error', code: 'CUSTOMER_RECEIPT_UNAVAILABLE', message: 'Receipt confirmation could not be recorded.' });
      return true;
    }
    const userId = Number(customer?.id);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      sendJSON(res, 401, { status: 'error', code: 'CUSTOMER_SESSION_REQUIRED', message: 'Customer session is missing or expired.' });
      return true;
    }

    let client;
    let open = false;
    let discardClient = false;
    let commitAttempted = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN'); open = true;
      const order = (await client.query(`SELECT id,status FROM orders WHERE id=$1 AND user_id=$2 FOR UPDATE`, [match[1], userId])).rows[0];
      if (!order) {
        await client.query('ROLLBACK'); open = false;
        sendJSON(res, 404, { status: 'error', code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
        return true;
      }
      const shipments = (await client.query(`SELECT id,status FROM order_shipments WHERE order_id=$1 ORDER BY id FOR UPDATE`, [order.id])).rows;
      if (!shipments.length || shipments.some(s => String(s.status || '').toUpperCase() !== 'DELIVERED')) {
        await client.query('ROLLBACK'); open = false;
        sendJSON(res, 409, { status: 'error', code: 'DELIVERY_NOT_CONFIRMED', message: 'The order is not fully delivered yet.' });
        return true;
      }
      let inserted = 0;
      for (const shipment of shipments) {
        const existing = (await client.query(`SELECT 1 FROM commerce_fulfillment_events
          WHERE order_id=$1 AND shipment_id=$2 AND event_type='CUSTOMER_RECEIPT_CONFIRMED'
            AND actor_type='customer' AND actor_reference=$3 LIMIT 1`, [order.id, shipment.id, String(userId)])).rows[0];
        if (existing) continue;
        await client.query(`INSERT INTO commerce_fulfillment_events(
            shipment_id,order_id,event_type,from_status,to_status,actor_type,actor_reference,customer_visible,note,metadata)
          VALUES($1,$2,'CUSTOMER_RECEIPT_CONFIRMED','DELIVERED','DELIVERED','customer',$3,TRUE,'Customer confirmed receipt',$4::jsonb)`,
        [shipment.id, order.id, String(userId), JSON.stringify({ testMode: true, nonFinancial: true })]);
        inserted++;
      }
      commitAttempted = true; await client.query('COMMIT'); open = false;
      sendJSON(res, 200, { status: 'success', idempotent: inserted === 0, receipt: { status: 'CUSTOMER_CONFIRMED', shipmentCount: shipments.length } });
      return true;
    } catch {
      if (commitAttempted) discardClient = true;
      if (open) {
        try { await client.query('ROLLBACK'); }
        catch { discardClient = true; }
      }
      sendJSON(res, 503, { status: 'error', code: 'CUSTOMER_RECEIPT_UNAVAILABLE', message: 'Receipt confirmation could not be recorded.' });
      return true;
    } finally { if (client) client.release(discardClient ? new Error('Receipt transaction cleanup failed') : undefined); }
  }

  return { handle };
}

module.exports = { createShopCustomerReceipt };
