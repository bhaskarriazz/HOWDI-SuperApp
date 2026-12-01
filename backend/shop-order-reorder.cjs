'use strict';

const ORDER_ROUTE = /^\/api\/shop\/cart\/reorder\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/?$/i;
const MAX_BIGINT_ID = 9223372036854775807n;

function normalizeBigintId(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const text = String(value ?? '');
  if (!/^[1-9]\d{0,18}$/.test(text)) return null;
  try { return BigInt(text) <= MAX_BIGINT_ID ? text : null; }
  catch { return null; }
}

function createShopOrderReorder({
  pool,
  getSessionUserFromRequest,
  sendJSON,
  loadPurchasable,
  resolve,
  maxCartLines = 30,
  maxQuantity = 99,
}) {
  if (!pool || typeof getSessionUserFromRequest !== 'function' || typeof sendJSON !== 'function'
      || typeof loadPurchasable !== 'function' || typeof resolve !== 'function'
      || !Number.isInteger(maxCartLines) || maxCartLines < 1
      || !Number.isInteger(maxQuantity) || maxQuantity < 1) {
    throw new TypeError('Shop order reorder dependencies are required');
  }

  async function handle(req, res, pathname, url) {
    if (req.method !== 'POST') return false;
    const match = ORDER_ROUTE.exec(pathname);
    if (!match) return false;
    res.setHeader('Cache-Control', 'private, no-store');
    if (url && [...url.searchParams.keys()].length) {
      sendJSON(res, 400, { status: 'error', code: 'REORDER_QUERY_UNSUPPORTED', message: 'This action does not accept query parameters.' });
      return true;
    }

    let customer;
    try { customer = await getSessionUserFromRequest(req); }
    catch {
      sendJSON(res, 503, { status: 'error', code: 'SHOP_REORDER_UNAVAILABLE', message: 'Order items could not be added to your cart.' });
      return true;
    }
    const userId = normalizeBigintId(customer && customer.id);
    if (!userId) {
      sendJSON(res, 401, { status: 'error', code: 'CUSTOMER_SESSION_REQUIRED', message: 'Sign in to restore this order to your cart.' });
      return true;
    }

    let client;
    let transactionOpen = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;

      const owner = (await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId])).rows[0];
      if (!owner) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        sendJSON(res, 401, { status: 'error', code: 'CUSTOMER_SESSION_REQUIRED', message: 'Sign in to restore this order to your cart.' });
        return true;
      }

      const order = (await client.query(
        'SELECT id FROM orders WHERE id=$1 AND user_id=$2 FOR SHARE',
        [match[1], userId],
      )).rows[0];
      if (!order) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        sendJSON(res, 404, { status: 'error', code: 'ORDER_NOT_FOUND', message: 'Order not found.' });
        return true;
      }

      const sourceItems = (await client.query(
        'SELECT product_id,variant_id,quantity FROM order_items WHERE order_id=$1 ORDER BY id FOR SHARE',
        [order.id],
      )).rows;
      if (!sourceItems.length) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        sendJSON(res, 409, { status: 'error', code: 'ORDER_HAS_NO_REORDERABLE_ITEMS', message: 'This order has no items to restore.' });
        return true;
      }

      const outcomes = [];
      const grouped = new Map();
      for (const item of sourceItems) {
        const productId = normalizeBigintId(item.product_id);
        const variantId = item.variant_id == null ? null : normalizeBigintId(item.variant_id);
        const quantity = Number(item.quantity);
        if (!productId || (item.variant_id != null && !variantId)
            || !Number.isInteger(quantity) || quantity < 1) {
          outcomes.push({
            productId,
            variantId,
            quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : null,
            status: 'unavailable',
            code: 'ORDER_ITEM_NOT_REORDERABLE',
          });
          continue;
        }
        const key = productId + ':' + (variantId === null ? '0' : variantId);
        const prior = grouped.get(key);
        if (prior) prior.quantity += quantity;
        else grouped.set(key, { key, productId, variantId, quantity });
      }

      const productIds = [...new Set([...grouped.values()].map(line => line.productId))]
        .sort((a, b) => BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0);
      const purchasableByProduct = new Map();
      for (const productId of productIds) {
        purchasableByProduct.set(productId, await loadPurchasable(client, productId, { lock: true }));
      }

      const existingRows = (await client.query(
        'SELECT product_id,variant_key,quantity FROM howdi_shop_cart_items WHERE user_id=$1 ORDER BY product_id,variant_key FOR UPDATE',
        [userId],
      )).rows;
      const existing = new Map(existingRows.map(row => [String(row.product_id) + ':' + String(row.variant_key || '0'), row]));
      let lineCount = existingRows.length;

      for (const line of grouped.values()) {
        const result = { productId: line.productId, variantId: line.variantId, quantity: line.quantity };
        if (line.quantity > maxQuantity) {
          outcomes.push({ ...result, status: 'unavailable', code: 'CART_QUANTITY_LIMIT' });
          continue;
        }

        const loaded = purchasableByProduct.get(line.productId);
        if (!loaded) {
          outcomes.push({ ...result, status: 'unavailable', code: 'PRODUCT_UNAVAILABLE' });
          continue;
        }
        const availability = resolve(loaded.row, loaded.variants, { variantId: line.variantId, quantity: line.quantity });
        if (!availability.ok) {
          outcomes.push({ ...result, status: 'unavailable', code: availability.code || 'PRODUCT_UNAVAILABLE',
            message: availability.message || 'This product is unavailable.' });
          continue;
        }

        const variantKey = line.variantId === null ? '0' : line.variantId;
        if (existing.has(line.key)) {
          outcomes.push({ ...result, status: 'already_in_cart' });
          continue;
        }
        if (lineCount >= maxCartLines) {
          outcomes.push({ ...result, status: 'cart_full', code: 'CART_LINE_LIMIT' });
          continue;
        }

        const saved = (await client.query(
          'INSERT INTO howdi_shop_cart_items(user_id,product_id,variant_id,variant_key,quantity) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,product_id,variant_key) DO NOTHING RETURNING product_id,variant_key,quantity',
          [userId, line.productId, line.variantId, variantKey, line.quantity],
        )).rows[0];
        if (saved) {
          existing.set(line.key, saved);
          lineCount += 1;
          outcomes.push({ ...result, status: 'added' });
        } else {
          outcomes.push({ ...result, status: 'already_in_cart' });
        }
      }

      await client.query('COMMIT');
      transactionOpen = false;
      const count = status => outcomes.filter(item => item.status === status).length;
      sendJSON(res, 200, {
        status: 'success',
        mode: 'add_missing_order_items',
        checkout_enabled: false,
        summary: {
          sourceLines: sourceItems.length,
          added: count('added'),
          alreadyInCart: count('already_in_cart'),
          unavailable: count('unavailable'),
          cartFull: count('cart_full'),
        },
        items: outcomes,
      });
      return true;
    } catch {
      if (transactionOpen) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      sendJSON(res, 503, { status: 'error', code: 'SHOP_REORDER_UNAVAILABLE', message: 'Order items could not be added to your cart.' });
      return true;
    } finally {
      if (client) client.release();
    }
  }

  return { handle };
}

module.exports = { createShopOrderReorder, ORDER_ROUTE };
