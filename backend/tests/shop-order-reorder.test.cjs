'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createShopOrderReorder } = require('../shop-order-reorder.cjs');

function fixture({
  customer = { id: 10 },
  orderOwner = 10,
  orderExists = true,
  sourceItems = [{ product_id: '81', variant_id: null, quantity: 2 }],
  existingCart = [],
  unavailableProducts = [],
  stockByProduct = {},
  maxCartLines = 30,
} = {}) {
  const state = { cart: existingCart.map(item => ({ ...item })), calls: [], releases: 0 };
  const unavailable = new Set(unavailableProducts);
  let response = null;
  const client = {
    async query(sql, params = []) {
      const statement = String(sql).trim().replace(/\s+/g, ' ');
      state.calls.push({ sql: statement, params });
      if (statement === 'BEGIN' || statement === 'COMMIT' || statement === 'ROLLBACK') return { rows: [] };
      if (statement === 'SELECT id FROM users WHERE id=$1 FOR UPDATE') return { rows: customer && String(params[0]) === String(customer.id) ? [{ id: params[0] }] : [] };
      if (statement === 'SELECT id FROM orders WHERE id=$1 AND user_id=$2 FOR SHARE') {
        return { rows: orderExists && String(params[1]) === String(orderOwner) ? [{ id: params[0] }] : [] };
      }
      if (statement.includes('FROM order_items') && statement.includes('FOR SHARE')) return { rows: sourceItems.map(item => ({ ...item })) };
      if (statement.includes('FROM howdi_shop_cart_items') && statement.includes('FOR UPDATE')) return { rows: state.cart.map(item => ({ ...item })) };
      if (statement.startsWith('INSERT INTO howdi_shop_cart_items')) {
        const [userId, productId, variantId, variantKey, quantity] = params;
        const key = String(productId) + ':' + String(variantKey);
        if (state.cart.some(item => String(item.product_id) + ':' + String(item.variant_key) === key)) return { rows: [] };
        const saved = { user_id: userId, product_id: productId, variant_id: variantId, variant_key: variantKey, quantity };
        state.cart.push(saved);
        return { rows: [{ product_id: productId, variant_key: variantKey, quantity }] };
      }
      throw new Error('Unexpected SQL in fixture: ' + statement);
    },
    release() { state.releases += 1; },
  };
  const api = createShopOrderReorder({
    pool: { connect: async () => client },
    getSessionUserFromRequest: async () => customer,
    sendJSON: (_res, status, body) => { response = { status, body }; return response; },
    loadPurchasable: async (_client, productId) => unavailable.has(String(productId)) ? null : ({ row: { id: productId }, variants: [] }),
    resolve: (row, _variants, { quantity }) => {
      const stock = Number(stockByProduct[String(row.id)] ?? 20);
      return quantity > stock
        ? { ok: false, code: 'INSUFFICIENT_STOCK', message: 'Only ' + stock + ' left in stock', available: stock }
        : { ok: true, stock };
    },
    maxCartLines,
    maxQuantity: 99,
  });
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; } };
  return {
    state,
    res,
    get response() { return response; },
    run: (method = 'POST', pathname = '/api/shop/cart/reorder/8ca9d9d1-b9bc-4ca7-8c65-47c847e6da31', url = new URL('http://local' + pathname)) =>
      api.handle({ method }, res, pathname, url),
  };
}

test('reorder is session-bound and refuses foreign orders without exposing whether they exist', async () => {
  const signedOut = fixture({ customer: null });
  await signedOut.run();
  assert.equal(signedOut.response.status, 401);
  assert.equal(signedOut.state.calls.length, 0);

  const foreign = fixture({ orderOwner: 11 });
  await foreign.run();
  assert.equal(foreign.response.status, 404);
  assert.equal(foreign.response.body.code, 'ORDER_NOT_FOUND');
  assert.ok(foreign.state.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(foreign.state.calls.some(call => call.sql.startsWith('INSERT INTO howdi_shop_cart_items')), false);
});

test('reorder adds current purchasable lines and a repeated request does not duplicate quantities', async () => {
  const f = fixture({
    sourceItems: [
      { product_id: '9007199254740993', variant_id: '9007199254740994', quantity: 2 },
      { product_id: '81', variant_id: null, quantity: 1 },
    ],
  });
  await f.run();
  assert.equal(f.response.status, 200);
  assert.equal(f.response.body.mode, 'add_missing_order_items');
  assert.equal(f.response.body.checkout_enabled, false);
  assert.equal(f.response.body.summary.added, 2);
  assert.equal(f.state.cart[0].product_id, '9007199254740993');
  assert.equal(f.state.cart[0].variant_id, '9007199254740994');

  await f.run();
  assert.equal(f.response.body.summary.added, 0);
  assert.equal(f.response.body.summary.alreadyInCart, 2);
  assert.equal(f.state.cart.length, 2);
  assert.equal(f.state.cart[0].quantity, 2);
  assert.equal(f.state.calls.filter(call => call.sql.startsWith('INSERT INTO howdi_shop_cart_items')).length, 2);
  assert.equal(f.state.calls.filter(call => call.sql === 'COMMIT').length, 2);
});

test('reorder preserves PostgreSQL BIGINT identity values as decimal strings', async () => {
  const f = fixture({
    customer: { id: '9007199254740993' },
    orderOwner: '9007199254740993',
    sourceItems: [{ product_id: '9223372036854775807', variant_id: '9007199254740994', quantity: 1 }],
  });
  await f.run();
  assert.equal(f.response.status, 200);
  assert.equal(f.state.calls.find(call => call.sql === 'SELECT id FROM users WHERE id=$1 FOR UPDATE').params[0], '9007199254740993');
  assert.equal(f.state.cart[0].product_id, '9223372036854775807');
  assert.equal(f.state.cart[0].variant_id, '9007199254740994');

  const unsafeNumber = fixture({ customer: { id: 9007199254740992 } });
  await unsafeNumber.run();
  assert.equal(unsafeNumber.response.status, 401);
  assert.equal(unsafeNumber.state.calls.length, 0);
});

test('reorder rejects identifiers outside PostgreSQL BIGINT range without writing', async () => {
  const f = fixture({ sourceItems: [{ product_id: '9223372036854775808', variant_id: null, quantity: 1 }] });
  await f.run();
  assert.equal(f.response.status, 200);
  assert.equal(f.response.body.summary.unavailable, 1);
  assert.equal(f.response.body.items[0].code, 'ORDER_ITEM_NOT_REORDERABLE');
  assert.equal(f.state.calls.some(call => call.sql.startsWith('INSERT INTO howdi_shop_cart_items')), false);
});

test('reorder reports hidden or out-of-stock items and preserves the existing cart', async () => {
  const f = fixture({
    sourceItems: [
      { product_id: '81', variant_id: null, quantity: 2 },
      { product_id: '82', variant_id: null, quantity: 1 },
      { product_id: '83', variant_id: null, quantity: 4 },
    ],
    unavailableProducts: ['82'],
    stockByProduct: { '83': 1 },
  });
  await f.run();
  assert.equal(f.response.status, 200);
  assert.equal(f.response.body.summary.added, 1);
  assert.equal(f.response.body.summary.unavailable, 2);
  assert.equal(f.state.cart.length, 1);
  assert.deepEqual(f.response.body.items.filter(item => item.status === 'unavailable').map(item => item.code), ['PRODUCT_UNAVAILABLE', 'INSUFFICIENT_STOCK']);
});

test('reorder respects the existing cart line limit and keeps existing quantities unchanged', async () => {
  const f = fixture({
    sourceItems: [{ product_id: '81', variant_id: null, quantity: 2 }],
    existingCart: [{ product_id: '50', variant_id: null, variant_key: '0', quantity: 5 }],
    maxCartLines: 1,
  });
  await f.run();
  assert.equal(f.response.body.summary.cartFull, 1);
  assert.equal(f.state.cart.length, 1);
  assert.equal(f.state.cart[0].quantity, 5);
  assert.equal(f.state.calls.some(call => call.sql.startsWith('INSERT INTO howdi_shop_cart_items')), false);
});

test('reorder rejects unsupported query parameters and malformed routes before database access', async () => {
  const query = fixture();
  await query.run('POST', '/api/shop/cart/reorder/8ca9d9d1-b9bc-4ca7-8c65-47c847e6da31', new URL('http://local/api/shop/cart/reorder/8ca9d9d1-b9bc-4ca7-8c65-47c847e6da31?userId=11'));
  assert.equal(query.response.status, 400);
  assert.equal(query.state.calls.length, 0);

  const malformed = fixture();
  assert.equal(await malformed.run('POST', '/api/shop/cart/reorder/not-a-uuid'), false);
  assert.equal(malformed.state.calls.length, 0);
  assert.equal(await malformed.run('GET'), false);
});

test('server mounts the reorder action on the session-bound cart and keeps it separate from checkout', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const marker = '// ---- end persisted Shop S2 cart (CB-01 B) ----';
  const start = source.indexOf(marker);
  assert.notEqual(start, -1);
  const route = source.slice(start, source.indexOf('if(req.method==="GET" && pathname==="/api/shop/products")', start));
  assert.match(route, /shop-order-reorder\.cjs/);
  assert.match(route, /shopS2OrderReorder\.handle\(req,res,pathname,url\)/);
  assert.match(route, /requireCustomerSessionV152X/);
  assert.doesNotMatch(route, /INSERT INTO orders|UPDATE orders|payment_transactions|commerce_payment_attempts/);
});
