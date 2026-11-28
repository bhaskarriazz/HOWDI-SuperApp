'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createVendorOrderReport } = require('../vendor-order-report.cjs');

function fixture({ user = { id: 10 }, vendor = { id: 70 }, throwDb = false } = {}) {
  const queries = []; const sent = [];
  const api = createVendorOrderReport({
    pool: { query: async (sql, values) => { queries.push({ sql, values }); if (throwDb) throw new Error('db');
      if (queries.length === 1) return { rows: [{ application_status: 'approved', profile_status: 'active', profile_documents_verified: true,
        business_status: 'active', business_documents_verified: true, business_active: true, catalogue_access: true,
        documents_verified: true, account_active: true, capability_active: true }] };
      return queries.length === 2 ? { rows: [{ orders: 2, cancelled_orders: 1, exception_orders: 0, units: 3, placed_line_total: '45.00', recorded_platform_commission: '4.50', items_with_policy_snapshot: 1, active_items: 1, provider_confirmed_orders: 0, shipment_exception_orders: 0, fulfilment_counts: { NEW: 1 } }] }
        : { rows: [{ published_products: 4, low_stock_products: 1, out_of_stock_products: 1 }] }; } },
    getSessionUserFromRequest: async () => user, getVendorForUser: async () => vendor,
    sendJSON: (_res, status, body) => sent.push({ status, body }),
  });
  return { api, queries, sent };
}

function request(path = '/api/vendor/reports/orders?period=week') {
  return { method: 'GET', url: path };
}

test('report is session and vendor scoped and only queries the session-selected vendor', async () => {
  const f = fixture(); const req = request(); const res = { setHeader(k, v) { (this.headers ||= {})[k] = v; } };
  assert.equal(await f.api.handle(req, res, new URL(req.url, 'http://local')), true);
  assert.equal(f.sent[0].status, 200); assert.equal(f.queries[0].values[0], 70); assert.equal(f.queries[1].values[0], 70); assert.equal(f.queries[2].values[0], 70);
  assert.match(f.queries[1].sql, /WITH report_window AS/);
  assert.equal((f.queries[1].sql.match(/CROSS JOIN report_window w/g) || []).length, 2);
  assert.doesNotMatch(f.queries[1].sql, /WITH window AS/);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.equal(f.sent[0].body.orders.total, 2); assert.equal(f.sent[0].body.inventory.lowStockProducts, 1);
  assert.equal(f.sent[0].body.sales.expectedVendorNetBeforeProviderFeesTaxRefunds, 40.5);
  assert.equal(f.sent[0].body.sales.providerFeeStatus, 'NOT_DEDUCTED_UNLESS_CONFIGURED');
  assert.equal(f.sent[0].body.sales.expectedVendorNetDefinition, 'vendor order-item line totals less recorded item commission; excludes order-level tax/discounts, shipping, packaging, provider fees, refunds, and settlement');
  assert.equal(f.sent[0].body.financialInputStatus.tax, 'ORDER_LEVEL_TAX_NOT_ALLOCATED_TO_VENDOR');
  assert.equal(f.sent[0].body.financialInputStatus.shipping, 'SHIPMENT_CHARGES_NOT_ALLOCATED_TO_VENDOR_REPORT');
  assert.equal(f.sent[0].body.financialInputStatus.packaging, 'NOT_CONFIGURED');
});

test('report refuses signed-out, unlinked and invalid-period requests before database access', async () => {
  for (const [opts, path, status] of [[{ user: null }, '/api/vendor/reports/orders', 401], [{ vendor: null }, '/api/vendor/reports/orders', 403], [{}, '/api/vendor/reports/orders?period=quarter', 400]]) {
    const f = fixture(opts); const req = request(path); const res = { setHeader() {} };
    await f.api.handle(req, res, new URL(req.url, 'http://local'));
    assert.equal(f.sent[0].status, status); assert.equal(f.queries.length, 0);
  }
});

test('missing commercial snapshots suppress estimated net; database failures fail closed', async () => {
  const f = fixture();
  f.api = createVendorOrderReport({ pool: { query: async (_sql, values) => { f.queries.push(values);
    if (f.queries.length === 1) return { rows: [{ application_status: 'approved', profile_status: 'active', profile_documents_verified: true,
      business_status: 'active', business_documents_verified: true, business_active: true, catalogue_access: true,
      documents_verified: true, account_active: true, capability_active: true }] };
    if (f.queries.length === 2) return { rows: [{ orders: 1, cancelled_orders: 0, exception_orders: 0, units: 1, placed_line_total: 10, recorded_platform_commission: 0, items_with_policy_snapshot: 0, active_items: 1, provider_confirmed_orders: 0, shipment_exception_orders: 0, fulfilment_counts: {} }] };
    return { rows: [{ published_products: 0, low_stock_products: 0, out_of_stock_products: 0 }] };
  } }, getSessionUserFromRequest: async () => ({ id: 10 }), getVendorForUser: async () => ({ id: 70 }), sendJSON: (_r, status, body) => f.sent.push({ status, body }) });
  const req = request(); await f.api.handle(req, { setHeader() {} }, new URL(req.url, 'http://local'));
  assert.equal(f.sent[0].body.sales.expectedVendorNetBeforeProviderFeesTaxRefunds, null);
  const broken = fixture({ throwDb: true }); const req2 = request(); await broken.api.handle(req2, { setHeader() {} }, new URL(req2.url, 'http://local'));
  assert.equal(broken.sent[0].status, 503); assert.equal(broken.sent[0].body.code, 'VENDOR_CAPABILITY_UNAVAILABLE');
});

test('inactive or unverified capability cannot read vendor reports', async () => {
  const f = fixture();
  f.queries.length = 0;
  f.api = createVendorOrderReport({ pool: { query: async () => ({ rows: [{ application_status: 'approved', profile_status: 'active', profile_documents_verified: true,
    business_status: 'active', business_documents_verified: true, business_active: true, catalogue_access: true,
    documents_verified: true, account_active: true, capability_active: false }] }) }, getSessionUserFromRequest: async () => ({ id: 10 }),
    getVendorForUser: async () => ({ id: 70 }), sendJSON: (_r, status, body) => f.sent.push({ status, body }) });
  const req = request(); await f.api.handle(req, { setHeader() {} }, new URL(req.url, 'http://local'));
  assert.equal(f.sent[0].status, 403); assert.equal(f.sent[0].body.code, 'VENDOR_CAPABILITY_INACTIVE');
});
