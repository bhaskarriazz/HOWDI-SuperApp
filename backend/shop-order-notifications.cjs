'use strict';

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function createOrderNotification(client, { userId, orderId, title, message, actionLabel = 'View order' } = {}) {
  if (!client || (typeof client.query !== 'function' && typeof client.connect !== 'function')) {
    throw new TypeError('A PostgreSQL client or pool is required');
  }
  if (!Number.isSafeInteger(Number(userId)) || Number(userId) <= 0 || !ORDER_ID.test(String(orderId || ''))
      || !String(title || '').trim() || !String(message || '').trim()) return false;
  const safeTitle = String(title).trim().slice(0, 220);
  const safeMessage = String(message).trim().slice(0, 5000);
  const safeActionLabel = String(actionLabel).trim().slice(0, 100);

  // Callers in the delivery reconciler may supply a Pool rather than a transaction
  // client. Use a short transaction so the advisory lock and existence check share
  // one connection and concurrent retries cannot insert duplicate notification rows.
  if (typeof client.connect === 'function' && typeof client.release !== 'function') {
    const connection = await client.connect();
    let released = false;
    let commitAttempted = false;
    try {
      await connection.query('BEGIN');
      const inserted = await createOrderNotification(connection, { userId, orderId, title: safeTitle, message: safeMessage, actionLabel: safeActionLabel });
      commitAttempted = true;
      await connection.query('COMMIT');
      return inserted;
    } catch (error) {
      let discard = commitAttempted;
      try { await connection.query('ROLLBACK'); } catch { discard = true; }
      if (discard) {
        connection.release(new Error('Order notification transaction cleanup failed'));
        released = true;
      }
      throw error;
    } finally {
      if (!released) connection.release();
    }
  }

  // customer_notifications is the table served by the authenticated /api/notifications/me contract.
  // user_notifications has several historical incompatible definitions; do not write into that schema.
  const notificationKey = `howdi:shop-order-notification:${Number(userId)}:${orderId}:${safeTitle}:${safeMessage}`;
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [notificationKey]);
  const inserted = await client.query(`
    INSERT INTO customer_notifications(
      user_id,notification_type,title,message,action_label,action_path,reference_type,reference_id
    )
    SELECT $1::bigint,'ORDER',$2::varchar,$3::text,$4::varchar,$5::varchar,'SHOP_ORDER',$6::varchar
    WHERE NOT EXISTS (
      SELECT 1 FROM customer_notifications
      WHERE user_id=$1::bigint AND reference_type='SHOP_ORDER' AND reference_id=$6::varchar
        AND title=$2::varchar AND message=$3::text
    )
    RETURNING id
  `, [Number(userId), safeTitle, safeMessage, safeActionLabel, `/shop/orders/${orderId}`, String(orderId)]);
  return Boolean(inserted.rows?.[0]);
}

async function notifyVendorsOfConfirmedOrder(client, { orderId, confirmationKind } = {}) {
  if (!client || typeof client.query !== 'function') throw new TypeError('A transaction client is required');
  if (!ORDER_ID.test(String(orderId || ''))) return { notified: 0 };

  const order = (await client.query(`
    SELECT id,order_number,payment_status,confirmation_state
    FROM orders WHERE id=$1 FOR SHARE
  `, [orderId])).rows?.[0];
  if (!order) return { notified: 0 };

  const kind = String(confirmationKind || '').toUpperCase();
  const state = String(order.confirmation_state || '').toUpperCase();
  const payment = String(order.payment_status || '').toUpperCase();
  const allowed = (kind === 'TEST_SIMULATED' && payment === 'SIMULATED' && state === 'CONFIRMED_SIMULATED')
    || (kind === 'PROVIDER_VERIFIED' && payment === 'PAID' && state === 'CONFIRMED_PAID')
    || (kind === 'TEST_COD' && state === 'CONFIRMED_COD' && payment !== 'PAID');
  if (!allowed) return { notified: 0 };

  const vendors = (await client.query(`
    SELECT DISTINCT vp.user_id
    FROM order_items oi JOIN vendor_profiles vp ON vp.id=oi.vendor_profile_id
    WHERE oi.order_id=$1 AND vp.user_id IS NOT NULL
    ORDER BY vp.user_id
  `, [order.id])).rows || [];
  let notified = 0;
  for (const vendor of vendors) {
    let title = 'New order ready for fulfilment';
    let message = `Order ${order.order_number} is ready in your vendor inbox after verified payment.`;
    if (kind === 'TEST_SIMULATED') {
      title = 'Test order ready';
      message = `TEST ONLY: order ${order.order_number} is ready for the demonstration. No real payment was collected.`;
    } else if (kind === 'TEST_COD') {
      title = 'Test COD order ready';
      message = `TEST ONLY: order ${order.order_number} is ready for the simulated COD journey. No real cash was collected.`;
    }
    if (await createOrderNotification(client, { userId: vendor.user_id, orderId: order.id, title, message })) notified++;
  }
  return { notified };
}

module.exports = { createOrderNotification, notifyVendorsOfConfirmedOrder };
