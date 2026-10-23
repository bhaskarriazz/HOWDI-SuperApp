const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../server.js'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('// ---- persisted Shop S2 cart (CB-01 B');
const end = source.indexOf('// ---- end persisted Shop S2 cart (CB-01 B) ----', start);
assert.notEqual(start, -1); assert.notEqual(end, -1);
const routes = source.slice(start, end);

async function run({ method = 'GET', path = '/api/shop/cart', session = { id: 42, is_active: true }, body = null, rows = [], writeResult = null, query = '' } = {}) {
  const effects = { db: [], bodyReads: 0, connect: 0 };
  const res = { statusCode: 200, payload: null };
  const client = { query: async (sql, params) => {
    effects.db.push({ sql: String(sql).trim(), params });
    const q = String(sql).trim();
    if (q === 'SELECT id FROM users WHERE id=$1 FOR UPDATE') return { rows: [{ id: params[0] }] };
    if (q.startsWith('SELECT quantity FROM howdi_shop_cart_items')) return { rows: writeResult?.existing ? [{ quantity: writeResult.existing }] : [] };
    if (q.startsWith('SELECT COUNT(*)::int n FROM howdi_shop_cart_items')) return { rows: [{ n: writeResult?.count || 0 }] };
    if (q.startsWith('INSERT INTO howdi_shop_cart_items')) return { rows: [writeResult?.saved || { product_id: 81, variant_id: null, quantity: params[4], created_at: 'now', updated_at: 'now' }] };
    return { rows: [], rowCount: 0 };
  }, release() {} };
  const context = {
    req: { method }, res, pathname: path, url: new URL(`http://local${path}${query}`),
    requireCustomerSessionV152X: async () => session,
    getBody: async () => { effects.bodyReads++; return body; },
    pool: {
      query: async (sql, params) => { effects.db.push({ sql: String(sql).trim(), params }); if (String(sql).includes('FROM howdi_shop_cart_items WHERE user_id=$1 ORDER BY')) return { rows }; return { rows: [], rowCount: 0 }; },
      connect: async () => { effects.connect++; return client; },
    },
    loadShopS1Rows: async () => ({ rows: [], variantsByProduct: new Map() }),
    shopS2LoadPurchasable: async () => ({ row: { id: 81 }, variants: [] }),
    shopS2Resolve: (_row, _variants, opts) => writeResult?.resolve || ({ ok: true, stock: 10, variant: null }),
    shopS2CartLine: line => ({ ...line, status: 'ok', lineTotal: 125, unitPrice: 125 }),
    parseShopCartValidate: value => {
      if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.items) || value.items.length !== 1) return { error: 'Invalid cart item' };
      const x = value.items[0];
      if (!x || Object.keys(x).some(k => !['productId', 'variantId', 'quantity'].includes(k))) return { error: 'Unsupported field' };
      if (!/^\d{1,18}$/.test(String(x.productId ?? ''))) return { error: 'Invalid product id' };
      if (x.variantId != null && x.variantId !== '' && !/^\d{1,18}$/.test(String(x.variantId))) return { error: 'Invalid variant id' };
      if (!Number.isInteger(Number(x.quantity)) || Number(x.quantity) < 1 || Number(x.quantity) > 99) return { error: 'Invalid quantity' };
      return { lines: [{ productId: String(x.productId), variantId: x.variantId == null || x.variantId === '' ? null : String(x.variantId), quantity: Number(x.quantity) }] };
    },
    SHOP_S2_MAX_CART_LINES: 30, SHOP_S2_MAX_QTY: 99, SHOP_S2_ID: /^\d{1,18}$/,
    shopS1Money: Number, Number, String, Math, console,
    sendJSON: (response, status, payload) => { response.statusCode = status; response.payload = payload; return response; },
  };
  await vm.runInNewContext(`(async()=>{${routes}\n})()`, context, { timeout: 1000 });
  return { status: res.statusCode, payload: res.payload, effects };
}

test('cart read is scoped only to the authenticated owner and returns checkout disabled', async () => {
  const result = await run({ rows: [{ product_id: 81, variant_id: null, quantity: 2 }] });
  assert.equal(result.status, 200); assert.equal(result.payload.checkout_enabled, false);
  assert.equal(result.effects.db[0].params[0], 42);
  assert.equal(result.payload.summary.itemCount, 2);
});

test('unauthenticated cart read/write fails before database or body access', async () => {
  const get = await run({ session: null });
  assert.equal(get.status, 401); assert.equal(get.effects.db.length, 0);
  const post = await run({ method: 'POST', path: '/api/shop/cart/items', session: null, body: { productId: '81', quantity: 1 } });
  assert.equal(post.status, 401); assert.equal(post.effects.bodyReads, 0); assert.equal(post.effects.db.length, 0);
});

test('cart writes reject client-supplied owner ids and unsupported fields', async () => {
  // CB-01: a foreign userId is a spoof -> 403; the session guard's own stamp (userId === session id) is tolerated and dropped.
  const result = await run({ method: 'POST', path: '/api/shop/cart/items', body: { productId: '81', quantity: 1, userId: 99 } });
  assert.equal(result.status, 403); assert.equal(result.effects.connect, 0);
  assert.equal(result.effects.db.length, 0);
  const extra = await run({ method: 'POST', path: '/api/shop/cart/items', body: { productId: '81', quantity: 1, ownerId: 99 } });
  assert.equal(extra.status, 400); assert.equal(extra.effects.connect, 0);
  const stamped = await run({ method: 'POST', path: '/api/shop/cart/items', body: { productId: '81', quantity: 1, userId: 42, user_id: 42 } });
  assert.equal(stamped.status, 200);
});

test('POST adds quantity while PUT sets quantity, both bound to the session user', async () => {
  const add = await run({ method: 'POST', path: '/api/shop/cart/items', body: { productId: '81', quantity: 2 }, writeResult: { existing: 3 } });
  assert.equal(add.status, 200);
  const insert = add.effects.db.find(x => x.sql.startsWith('INSERT INTO howdi_shop_cart_items'));
  assert.equal(insert.params[0], 42); assert.equal(insert.params[4], 5);
  assert.ok(add.effects.db.some(x => x.sql === 'SELECT id FROM users WHERE id=$1 FOR UPDATE'), 'per-owner lock serializes line-limit checks');
  const set = await run({ method: 'PUT', path: '/api/shop/cart/items', body: { productId: '81', quantity: 2 } });
  assert.equal(set.status, 200);
  assert.equal(set.effects.db.find(x => x.sql.startsWith('INSERT INTO howdi_shop_cart_items')).params[4], 2);
  const other = await run({ method: 'PUT', path: '/api/shop/cart/items', session: { id: 78 }, body: { productId: '81', quantity: 2 } });
  assert.equal(other.effects.db.find(x => x.sql.startsWith('INSERT INTO howdi_shop_cart_items')).params[0], 78);
});

test('DELETE is session-scoped and variant-specific', async () => {
  const result = await run({ method: 'DELETE', path: '/api/shop/cart/items/81', session: { id: 78 }, query: '?variantId=12' });
  assert.equal(result.status, 200);
  const deletion = result.effects.db.find(x => x.sql.startsWith('DELETE FROM howdi_shop_cart_items'));
  assert.deepEqual(JSON.parse(JSON.stringify(deletion.params)), [78, '81', '12']);
});

test('BIGINT variant identity is preserved as decimal text through cart writes and deletes', async () => {
  const variantId = '9007199254740993';
  const added = await run({ method: 'POST', path: '/api/shop/cart/items', body: { productId: '81', variantId, quantity: 1 } });
  assert.equal(added.status, 200);
  const insert = added.effects.db.find(x => x.sql.startsWith('INSERT INTO howdi_shop_cart_items'));
  assert.equal(insert.params[2], variantId);
  assert.equal(insert.params[3], variantId);

  const removed = await run({ method: 'DELETE', path: '/api/shop/cart/items/81', query: `?variantId=${variantId}` });
  assert.equal(removed.status, 200);
  const deletion = removed.effects.db.find(x => x.sql.startsWith('DELETE FROM howdi_shop_cart_items'));
  assert.equal(deletion.params[2], variantId);
});

test('cart add rolls back when resulting quantity exceeds available stock', async () => {
  const result = await run({ method: 'POST', path: '/api/shop/cart/items', body: { productId: '81', quantity: 2 }, writeResult: { existing: 9 } });
  assert.equal(result.status, 409); assert.equal(result.payload.code, 'INSUFFICIENT_STOCK');
  assert.ok(result.effects.db.some(x => x.sql === 'ROLLBACK'));
  assert.equal(result.effects.db.some(x => x.sql.startsWith('INSERT INTO howdi_shop_cart_items')), false);
});

test('cart schema is owner-scoped, bounded and separate from checkout/payment tables', () => {
  assert.match(source, /CREATE TABLE IF NOT EXISTS howdi_shop_cart_items[\s\S]*user_id BIGINT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE[\s\S]*quantity INTEGER NOT NULL CHECK\(quantity BETWEEN 1 AND 99\)/);
  assert.match(source, /howdi_shop_cart_items_owner_product_variant_uq[\s\S]*ON howdi_shop_cart_items\(user_id,product_id,variant_key\)/);
  assert.doesNotMatch(routes, /\/api\/shop\/(?:checkout|orders)|(?:INSERT|UPDATE|DELETE)\s+(?:INTO\s+)?(?:orders|payment_transactions)/i);
});
