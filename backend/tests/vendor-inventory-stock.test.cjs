'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createVendorInventoryStock, productEditRequestsInventoryChange, reconcileProductEditStock } = require('../vendor-inventory-stock.cjs');

function fixture({
  user = { id: '50' },
  vendor = { id: '70' },
  product = { id: '81', vendor_profile_id: '70', status: 'published', stock: 4 },
  variants = [],
  body = { stock: 9 },
  operationAccess = { eligible: true },
  operationAccessError = null,
} = {}) {
  const state = { product: { ...product }, variants: variants.map(row => ({ ...row })), calls: [], accessCalls: [], connects: 0, releases: 0 };
  let snapshot = null;
  let response = null;
  const client = {
    async query(sql, params = []) {
      const statement = String(sql).trim().replace(/\s+/g, ' ');
      state.calls.push({ sql: statement, params });
      if (statement === 'BEGIN') {
        snapshot = { product: { ...state.product }, variants: state.variants.map(row => ({ ...row })) };
        return { rows: [] };
      }
      if (statement === 'COMMIT') { snapshot = null; return { rows: [] }; }
      if (statement === 'ROLLBACK') {
        if (snapshot) {
          state.product = snapshot.product;
          state.variants = snapshot.variants;
          snapshot = null;
        }
        return { rows: [] };
      }
      if (statement.startsWith('SELECT * FROM vendor_products WHERE id=$1')) {
        return { rows: String(params[0]) === String(state.product.id)
          && String(params[1]) === String(state.product.vendor_profile_id)
          && state.product.status !== 'archived' ? [{ ...state.product }] : [] };
      }
      if (statement.startsWith('SELECT * FROM vendor_product_variants WHERE product_id=$1')) {
        return { rows: state.variants.filter(row => String(row.product_id) === String(params[0])
          && String(row.vendor_profile_id) === String(params[1])).map(row => ({ ...row })) };
      }
      if (statement.startsWith('UPDATE vendor_product_variants SET stock=$1')) {
        const row = state.variants.find(item => String(item.id) === String(params[1])
          && String(item.product_id) === String(params[2])
          && String(item.vendor_profile_id) === String(params[3]));
        if (!row) return { rows: [] };
        row.stock = params[0];
        return { rows: [{ id: row.id, status: row.status, stock: row.stock }] };
      }
      if (statement.startsWith('SELECT COALESCE(SUM(stock),0)::text AS total')) {
        const total = state.variants.filter(row => String(row.product_id) === String(params[0])
          && String(row.vendor_profile_id) === String(params[1]) && row.status === 'active')
          .reduce((sum, row) => sum + BigInt(row.stock), 0n);
        return { rows: [{ total: String(total) }] };
      }
      if (statement.startsWith('UPDATE vendor_products SET stock=$1')) {
        if (String(params[1]) !== String(state.product.id)
            || String(params[2]) !== String(state.product.vendor_profile_id)
            || state.product.status === 'archived') return { rows: [] };
        state.product.stock = params[0];
        return { rows: [{ ...state.product }] };
      }
      throw new Error('Unexpected SQL in fixture: ' + statement);
    },
    release() { state.releases += 1; },
  };
  state.client = client;
  const api = createVendorInventoryStock({
    pool: { connect: async () => { state.connects += 1; return client; } },
    getSessionUserFromRequest: async () => user,
    getVendorForUser: async () => vendor,
    getBody: async () => body,
    sendJSON: (_res, status, payload) => { response = { status, payload }; },
    productPayload: row => ({ id: String(row.id), stock: Number(row.stock), variantMatrix: row.variant_matrix || [] }),
    loadVendorOperationAccess: async (db, identity) => {
      state.accessCalls.push({ db, identity, queryCountAtCheck: state.calls.length });
      if (operationAccessError) throw operationAccessError;
      return operationAccess;
    },
  });
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; } };
  return {
    state,
    res,
    get response() { return response; },
    run: (method = 'PUT', pathname = '/api/vendor/products/81/stock') => api.handle({ method }, res, pathname),
  };
}

test('simple product stock updates remain owner-scoped and transactional', async () => {
  const f = fixture({ body: { stock: '9' } });
  assert.equal(await f.run(), true);
  assert.equal(f.response.status, 200);
  assert.equal(f.response.payload.mode, 'product');
  assert.equal(f.response.payload.product.stock, 9);
  assert.equal(f.state.product.stock, 9);
  assert.equal(f.state.accessCalls.length, 1);
  assert.equal(f.state.accessCalls[0].db, f.state.client);
  assert.deepEqual(f.state.accessCalls[0].identity, { vendorProfileId: '70', userId: '50', lock: true });
  assert.equal(f.state.accessCalls[0].queryCountAtCheck, 1);
  assert.equal(f.state.calls[0].sql, 'BEGIN');
  assert.ok(f.state.calls.findIndex(call => call.sql === 'BEGIN') < f.state.calls.findIndex(call => call.sql.startsWith('SELECT * FROM vendor_products')));
  assert.ok(f.state.calls.some(call => call.sql === 'COMMIT'));
  assert.equal(f.state.releases, 1);
});

test('variant stock updates the selected variant and synchronizes the active parent aggregate', async () => {
  const f = fixture({
    product: { id: '9223372036854775807', vendor_profile_id: '70', status: 'published', stock: 24 },
    variants: [
      { id: '9007199254740993', product_id: '9223372036854775807', vendor_profile_id: '70', status: 'active', stock: 4, sku: 'A' },
      { id: '22', product_id: '9223372036854775807', vendor_profile_id: '70', status: 'inactive', stock: 20, sku: 'B' },
    ],
    body: { stock: 9, variantId: '9007199254740993' },
  });
  await f.run('PUT', '/api/vendor/products/9223372036854775807/stock');
  assert.equal(f.response.status, 200);
  assert.equal(f.response.payload.mode, 'variant');
  assert.equal(f.response.payload.variant.id, '9007199254740993');
  assert.equal(f.response.payload.variant.stock, 9);
  assert.equal(f.response.payload.product.id, '9223372036854775807');
  assert.equal(f.response.payload.product.stock, 9);
  assert.equal(f.state.variants[0].stock, 9);
  assert.equal(f.state.product.stock, 9);
  const productLock = f.state.calls.find(call => call.sql.startsWith('SELECT * FROM vendor_products WHERE id=$1'));
  assert.equal(productLock.params[0], '9223372036854775807');
  assert.ok(f.state.calls.some(call => call.sql === 'COMMIT'));
  assert.equal(f.res.headers['Cache-Control'], 'private, no-store');
});

test('parent-only stock update refuses variant products without writing', async () => {
  const f = fixture({
    variants: [{ id: '11', product_id: '81', vendor_profile_id: '70', status: 'active', stock: 4 }],
    body: { stock: 9 },
  });
  await f.run();
  assert.equal(f.response.status, 409);
  assert.equal(f.response.payload.code, 'VARIANT_ID_REQUIRED');
  assert.equal(f.state.product.stock, 4);
  assert.equal(f.state.variants[0].stock, 4);
  assert.ok(f.state.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(f.state.calls.some(call => call.sql.startsWith('UPDATE ')), false);
});

test('a variant id must belong to the requested product and vendor', async () => {
  const f = fixture({
    variants: [{ id: '12', product_id: '82', vendor_profile_id: '70', status: 'active', stock: 3 }],
    body: { stock: 8, variantId: '12' },
  });
  await f.run();
  assert.equal(f.response.status, 404);
  assert.equal(f.response.payload.code, 'VARIANT_NOT_FOUND');
  assert.equal(f.state.product.stock, 4);
  assert.ok(f.state.calls.some(call => call.sql === 'ROLLBACK'));
});

test('active aggregate overflow rolls back the variant and parent stock writes', async () => {
  const f = fixture({
    variants: [
      { id: '11', product_id: '81', vendor_profile_id: '70', status: 'active', stock: 1 },
      { id: '12', product_id: '81', vendor_profile_id: '70', status: 'active', stock: 2147483647 },
    ],
    body: { stock: 2, variantId: '11' },
  });
  await f.run();
  assert.equal(f.response.status, 409);
  assert.equal(f.response.payload.code, 'AGGREGATE_STOCK_LIMIT');
  assert.equal(f.state.variants[0].stock, 1);
  assert.equal(f.state.product.stock, 4);
  assert.ok(f.state.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(f.state.calls.some(call => call.sql.startsWith('UPDATE vendor_products')), false);
});

test('invalid stock and unsafe identifiers fail before opening a transaction', async () => {
  for (const stock of [-1, 1.5, 2147483648, '']) {
    const f = fixture({ body: { stock } });
    await f.run();
    assert.equal(f.response.status, 400);
    assert.equal(f.state.connects, 0);
  }
  const badVariant = fixture({ body: { stock: 1, variantId: 9223372036854776000 } });
  await badVariant.run();
  assert.equal(badVariant.response.status, 400);
  assert.equal(badVariant.response.payload.code, 'INVALID_VARIANT_ID');
  assert.equal(badVariant.state.connects, 0);

  const badProduct = fixture();
  await badProduct.run('PUT', '/api/vendor/products/9223372036854775808/stock');
  assert.equal(badProduct.response.status, 400);
  assert.equal(badProduct.response.payload.code, 'INVALID_PRODUCT_ID');
  assert.equal(badProduct.state.connects, 0);
});

test('unauthenticated writes stop before body or database access', async () => {
  const f = fixture({ user: null });
  await f.run();
  assert.equal(f.response.status, 401);
  assert.equal(f.state.connects, 0);
  assert.equal(f.state.accessCalls.length, 0);
});

test('inactive and revoked Vendor capabilities are refused before inventory writes', async () => {
  for (const [label, activation] of [
    ['suspended profile', { eligible: false, activation: { profile_status: 'suspended' } }],
    ['revoked Vendor role', { eligible: false, activation: { capability_active: false } }],
  ]) {
    const f = fixture({
      variants: [{ id: '11', product_id: '81', vendor_profile_id: '70', status: 'active', stock: 4 }],
      body: { stock: 9, variantId: '11' },
      operationAccess: activation,
    });
    await f.run();
    assert.equal(f.response.status, 403, label);
    assert.equal(f.response.payload.code, 'VENDOR_CAPABILITY_INACTIVE', label);
    assert.equal(f.state.product.stock, 4, label);
    assert.equal(f.state.variants[0].stock, 4, label);
    assert.ok(f.state.calls.some(call => call.sql === 'ROLLBACK'), label);
    assert.equal(f.state.calls.some(call => call.sql.startsWith('UPDATE ')), false, label);
    assert.deepEqual(f.state.accessCalls[0].identity, { vendorProfileId: '70', userId: '50', lock: true }, label);
  }
});

test('capability verification outage fails closed without inventory writes', async () => {
  const f = fixture({ operationAccessError: new Error('synthetic access database outage') });
  await f.run();
  assert.equal(f.response.status, 503);
  assert.equal(f.response.payload.code, 'VENDOR_CAPABILITY_UNAVAILABLE');
  assert.equal(f.state.product.stock, 4);
  assert.ok(f.state.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(f.state.calls.some(call => call.sql.startsWith('UPDATE ')), false);
});

test('authorized foreign Vendor is refused by product ownership before any stock write', async () => {
  const f = fixture({ vendor: { id: '99' }, body: { stock: 9 } });
  await f.run();
  assert.equal(f.response.status, 404);
  assert.equal(f.state.product.stock, 4);
  assert.ok(f.state.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(f.state.calls.some(call => call.sql.startsWith('UPDATE ')), false);
});

function editStockClient({ variants = [], productExists = true } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      const statement = String(sql).trim().replace(/\s+/g, ' ');
      calls.push({ sql: statement, params });
      if (statement.startsWith('SELECT id FROM vendor_products WHERE id=$1')) {
        return { rows: productExists ? [{ id: params[0] }] : [] };
      }
      if (statement.startsWith('SELECT id,status,stock FROM vendor_product_variants')) return { rows: variants.map(row => ({ ...row })) };
      if (statement.startsWith('UPDATE vendor_products SET stock=$1')) return { rows: [{ id: params[1], stock: params[0] }] };
      throw new Error('Unexpected SQL in edit stock fixture: ' + statement);
    },
  };
}

test('full product edit repairs a stale parent aggregate while preserving active variant stock', async () => {
  const client = editStockClient({ variants: [
    { id: '11', status: 'active', stock: 2 },
    { id: '12', status: 'active', stock: 3 },
    { id: '13', status: 'inactive', stock: 100 },
  ] });
  const result = await reconcileProductEditStock(client, {
    productId: '81', vendorId: '70', requestedStock: 8, previousStock: 8,
  });
  assert.deepEqual(result, { ok: true, mode: 'variant_aggregate', stock: 5 });
  assert.deepEqual(client.calls.find(call => call.sql.startsWith('UPDATE vendor_products')).params, [5, '81', '70']);
  assert.match(client.calls[0].sql, /vendor_profile_id=\$2.*FOR UPDATE/);
  assert.ok(client.calls[1].sql.endsWith('FOR UPDATE'));
});

test('full product edit rejects a new parent-only stock value that disagrees with active variants', async () => {
  const client = editStockClient({ variants: [
    { id: '11', status: 'active', stock: 2 },
    { id: '12', status: 'active', stock: 3 },
  ] });
  const result = await reconcileProductEditStock(client, {
    productId: '81', vendorId: '70', requestedStock: 9, previousStock: 8,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.code, 'VARIANT_ID_REQUIRED');
  assert.equal(client.calls.some(call => call.sql.startsWith('UPDATE vendor_products')), false);
});

test('full product edit stops when the locked product is outside the vendor scope', async () => {
  const client = editStockClient({ productExists: false, variants: [{ id: '11', status: 'active', stock: 2 }] });
  const result = await reconcileProductEditStock(client, {
    productId: '81', vendorId: '99', requestedStock: 2, previousStock: 2,
  });
  assert.deepEqual(result, { ok: false, status: 404, code: 'PRODUCT_NOT_FOUND', message: 'Product not found.' });
  assert.equal(client.calls.length, 1);
  assert.match(client.calls[0].sql, /vendor_profile_id=\$2.*FOR UPDATE/);
  assert.equal(client.calls.some(call => call.sql.startsWith('UPDATE vendor_products')), false);
});

test('draft metadata edits do not require an active inventory capability unless stock configuration changes', () => {
  const existing = { stock: 4, low_stock_threshold: 5 };
  assert.equal(productEditRequestsInventoryChange({ description: 'draft metadata' }, existing, { stock: 4, lowStock: 5 }), false);
  assert.equal(productEditRequestsInventoryChange({ description: 'draft metadata', stock: 4 }, existing, { stock: 4, lowStock: 5 }), false);
  assert.equal(productEditRequestsInventoryChange({ stock: null, lowStockThreshold: null }, existing, { stock: 4, lowStock: 5 }), false);
  assert.equal(productEditRequestsInventoryChange({ stock: 6 }, existing, { stock: 6, lowStock: 5 }), true);
  assert.equal(productEditRequestsInventoryChange({ lowStockThreshold: 2 }, existing, { stock: 4, lowStock: 2 }), true);
  assert.equal(productEditRequestsInventoryChange({ variantMatrix: [] }, existing, { stock: 4, lowStock: 5 }), true);
});

test('full product edit accepts the active aggregate and preserves simple-product stock semantics', async () => {
  const variantClient = editStockClient({ variants: [
    { id: '11', status: 'active', stock: 2 },
    { id: '12', status: 'active', stock: 3 },
  ] });
  const variantResult = await reconcileProductEditStock(variantClient, {
    productId: '81', vendorId: '70', requestedStock: 5, previousStock: 8,
  });
  assert.deepEqual(variantResult, { ok: true, mode: 'variant_aggregate', stock: 5 });

  const simpleClient = editStockClient();
  const simpleResult = await reconcileProductEditStock(simpleClient, {
    productId: '81', vendorId: '70', requestedStock: 7, previousStock: 5,
  });
  assert.deepEqual(simpleResult, { ok: true, mode: 'product', stock: 7 });
  assert.equal(simpleClient.calls.some(call => call.sql.startsWith('UPDATE vendor_products')), false);
});

test('full product edit aggregates replacement variants and rolls back on aggregate overflow', async () => {
  const client = editStockClient({ variants: [
    { id: '11', status: 'active', stock: 2147483647 },
    { id: '12', status: 'active', stock: 1 },
  ] });
  const result = await reconcileProductEditStock(client, {
    productId: '81', vendorId: '70', requestedStock: 0, previousStock: 5, variantMatrixProvided: true,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.code, 'AGGREGATE_STOCK_LIMIT');
  assert.equal(client.calls.some(call => call.sql.startsWith('UPDATE vendor_products')), false);
});

test('server mounts the focused stock handler on the existing Vendor product route', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /vendor-inventory-stock\.cjs/);
  assert.match(source, /vendorInventoryStock\.handle\(req,res,pathname\)/);
  const replaceMatrix = source.indexOf('await replaceVendorVariantMatrix(client,vendorProductId,vendor.id,body)');
  const reconcileStock = source.indexOf('inventoryStock(client,{', replaceMatrix);
  const commitProduct = source.indexOf("await client.query('COMMIT')", reconcileStock);
  assert.ok(replaceMatrix >= 0 && reconcileStock > replaceMatrix && commitProduct > reconcileStock);

  const editStart = source.indexOf('if(vendorProductId && (req.method==="PUT" || req.method==="PATCH"))');
  const editEnd = source.indexOf('if(vendorProductId && req.method==="DELETE")', editStart);
  const editRoute = source.slice(editStart, editEnd);
  const inventoryIntent = editRoute.indexOf('const inventoryMutationRequested=');
  const activeGate = editRoute.indexOf('requireVendorOperationAccess(client,vendorOrderAccess.loadVendorOperationAccess');
  const lockedProduct = editRoute.indexOf('SELECT id,stock,low_stock_threshold FROM vendor_products');
  const transactionBegin = editRoute.indexOf("await client.query('BEGIN')");
  const productWrite = editRoute.indexOf('UPDATE vendor_products SET name=');
  assert.ok(activeGate > transactionBegin && lockedProduct > activeGate && inventoryIntent > lockedProduct && productWrite > inventoryIntent);
  assert.match(editRoute, /if\(inventoryMutationRequested&&!operationAccess\.ok\)/);
  assert.match(editRoute, /productEditRequestsInventoryChange\(body,lockedExisting/);
  assert.match(editRoute, /requireActiveVendorOperationAccess/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'vendor-inventory-stock.cjs'), 'utf8'), /code: 'VENDOR_CAPABILITY_INACTIVE'/);
  assert.match(editRoute, /if\(inventoryMutationRequested&&!operationAccess\.ok\)\{await client\.query\('ROLLBACK'\)/);
});
