'use strict';
// V8 customer preview route policy — pure unit tests (no database, no server).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../v8-customer-gate.cjs');

const TEST_DB = 'howdi_x_preview';
const ON = { HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development', HOWDI_PREVIEW_DB_ALLOWLIST: TEST_DB };

test('preview opens only when every condition holds', () => {
  assert.equal(G.previewEnabled(ON, TEST_DB), true);
  assert.equal(G.previewEnabled({ ...ON, NODE_ENV: undefined }, TEST_DB), false, 'environment must be explicitly non-production');
  assert.equal(G.previewEnabled({ ...ON, NODE_ENV: 'production' }, TEST_DB), false, 'production');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_V8_CUSTOMER_PREVIEW: undefined }, TEST_DB), false, 'flag missing');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_V8_CUSTOMER_PREVIEW: 'true' }, TEST_DB), false, 'flag must be exactly 1');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_PREVIEW_SANDBOX: '0' }, TEST_DB), false, 'sandbox flag');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_PREVIEW_DB_ALLOWLIST: undefined }, TEST_DB), false, 'exact DB allowlist required');
  assert.equal(G.previewEnabled(ON, 'howdi_unlisted_preview'), false, 'suffix does not authorize DB');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_PREVIEW_DB_ALLOWLIST: 'howdi_b0_preview' }, 'howdi_b0_preview'), false, 'persistent preview DB blocked');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_PREVIEW_DB_ALLOWLIST: 'cw2_q004_wave5_20261115_preview' }, 'cw2_q004_wave5_20261115_preview'), false, 'preserved Wave 5 DB blocked');
  assert.equal(G.previewEnabled(ON, 'howdi'), false, 'non-preview database');
  assert.equal(G.previewEnabled(ON, 'howdi_preview_main'), false, 'suffix only');
  assert.equal(G.previewEnabled(ON, ''), false);
  assert.equal(G.previewEnabled(undefined, 'howdi_x_preview'), false);
});

test('HPay is always refused, preview on or off', () => {
  for (const on of [true, false]) {
    for (const p of ['/api/v8/hpay', '/api/v8/hpay/', '/api/v8/hpay/pin', '/api/v8/hpay/qr/pay', '/api/v8/hpay/utilities/orders/X/pay']) {
      assert.deepEqual(G.route(p, on), { refuse: G.REFUSE_HPAY }, `${p} on=${on}`);
    }
  }
  assert.deepEqual([...G.REFUSE_HPAY], [503, 'HPAY_UNAVAILABLE', 'HPay isn’t available yet.']);
});

test('Learn and role routes are served only when the preview is on', () => {
  for (const p of ['/api/v8/learn', '/api/v8/learn/courses', '/api/v8/learn/me/', '/api/v8/roles/teacher/application', '/api/v8/roles/startup/application/submit']) {
    assert.deepEqual(G.route(p, true), { module: 'learn' }, p);
    assert.deepEqual(G.route(p, false), { refuse: G.REFUSE_PREVIEW }, p);
    assert.deepEqual(G.route(p, 'yes'), { refuse: G.REFUSE_PREVIEW }, 'only boolean true opens');
  }
  assert.deepEqual([...G.REFUSE_PREVIEW], [404, 'V8_CUSTOMER_PREVIEW_DISABLED', 'This feature isn’t available yet.']);
});

test('My HOWDI profile, family and size are served only when the preview is on', () => {
  for (const p of ['/api/v8/me/profile', '/api/v8/me/family', '/api/v8/me/family/invite', '/api/v8/me/family/respond', '/api/v8/me/size', '/api/v8/me/size/']) {
    assert.deepEqual(G.route(p, true), { module: 'me' }, p);
    assert.deepEqual(G.route(p, false), { refuse: G.REFUSE_PREVIEW }, p);
  }
});

test('My HOWDI deletion, export and rewards are always refused', () => {
  for (const on of [true, false]) {
    for (const p of ['/api/v8/me/deletion', '/api/v8/me/export', '/api/v8/me/rewards', '/api/v8/me/rewards/redeem', '/api/v8/me/rewards/seller-setting']) {
      assert.deepEqual(G.route(p, on), { refuse: G.REFUSE_ME }, `${p} on=${on}`);
    }
  }
  assert.deepEqual([...G.REFUSE_ME], [404, 'ME_FEATURE_DISABLED', 'This part of My HOWDI isn’t available yet.']);
});

test('Shop S3 closure: every /api/v8/shop and /api/v8/vendor path is refused in every mode', () => {
  const paths = ['/api/v8/shop', '/api/v8/shop/', '/api/v8/shop///', '/api/v8/shop/products/PRD-0123456789AB', '/api/v8/shop/products/PRD-0123456789AB/reviews',
    '/api/v8/shop/cart', '/api/v8/shop/wishlist', '/api/v8/shop/addresses', '/api/v8/shop/addresses/abc/default', '/api/v8/shop/checkout', '/api/v8/shop/checkout/quote',
    '/api/v8/shop/orders', '/api/v8/shop/orders/ORD-0123456789AB/cancel', '/api/v8/shop/orders/ORD-0123456789AB/return', '/api/v8/shop//cart', '/api/v8//shop/cart',
    '/api/v8/vendor', '/api/v8/vendor/', '/api/v8/vendor/orders', '/api/v8/vendor/orders/ORD-0123456789AB/accept', '/api/v8/vendor/returns/RTN-0123456789AB/approve',
    '/api/v8/vendor/application', '/api/v8/vendor/application/submit', '/api/v8/vendor/products', '/api/v8/vendor/store'];
  for (const on of [true, false, undefined, 'yes']) for (const p of paths) assert.deepEqual(G.route(p, on), { refuse: G.REFUSE_SHOP }, `${p} on=${on}`);
  assert.deepEqual([...G.REFUSE_SHOP], [404, 'SHOP_FEATURE_DISABLED', 'Shop features aren’t available here yet.']);
});

test('Shop S3 closure: the legacy Shop S1 catalogue and look-alike paths are untouched (not routed here)', () => {
  for (const p of ['/api/shop/catalogue', '/api/shop/catalogue/products', '/api/shop/catalogue/products/PRD-0123456789AB', '/api/shop/catalogue/products/6601', '/api/shop/products',
    '/api/products/most-purchased', '/api/shop/wishlist', '/api/shop/cart/validate', '/api/addresses/me', '/api/v8/shopping', '/api/v8/shop-x', '/api/v8/vendors', '/api/v8/vendor-x', '/api/v8/shopify/cart',
    '/api/v9/shop', '/api/shop/v8/cart', '/shop/products/PRD-0123456789AB']) {
    assert.equal(G.route(p, true), null, p);
    assert.equal(G.route(p, false), null, p);
  }
});

test('normalizePath collapses repeated slashes and strips trailing slashes', () => {
  assert.equal(G.normalizePath('/api/v8//shop///cart//'), '/api/v8/shop/cart');
  assert.equal(G.normalizePath('/'), '/');
  assert.equal(G.normalizePath(''), '/');
  assert.equal(G.normalizePath(undefined), '/');
});

test('privileged, other-module and look-alike paths are not routed here', () => {
  for (const p of ['/api/admin/v8/roles/applications', '/api/admin/v8/roles/RAP-0123456789AB/approve', '/api/admin/v8/reviews/queue', '/api/admin/v8/vendors/applications', '/api/admin/shop/review',
    '/api/v8/me', '/api/v8/me/roles', '/api/v8/me/avatar', '/api/v8/me/watch-history', '/api/v8/me/profiles', '/api/v8/me/sizes', '/api/v8/works', '/api/v8/rides/quote', '/api/v8/learner', '/api/v8/rolesx',
    '/api/v8/hpayment', '/api/learn/courses', '/', '']) {
    assert.equal(G.route(p, true), null, p);
    assert.equal(G.route(p, false), null, p);
  }
});

// ---- Shop S3 closure: legacy order writes (founder direction 2026-10-21, Option 2) ----
const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE', 'PROPFIND', 'post', 'MKCOL'];
const ORDER_WRITE_PATHS = ['/api/orders', '/api/orders/pricing-quote', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/cancel', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/cancel-paid',
  '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/cancellation-refund-retry', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/returns/items',
  '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/returns/items/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/refund-retry', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/replacement-cancel',
  '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/delivery-exceptions/7/action', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/payment-retry', '/api/orders/anything-added-later'];

test('legacy order closure: every write method on every /api/orders/** write path is refused (404 SHOP_FEATURE_DISABLED)', () => {
  for (const p of ORDER_WRITE_PATHS) for (const m of WRITE) assert.deepEqual(G.legacyOrderWrite(m, p), { refuse: G.REFUSE_SHOP }, `${m} ${p}`);
});

test('legacy order closure: path spellings cannot bypass it', () => {
  const base = '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/cancel';
  for (const p of [base + '/', base + '//', '//api//orders//0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b//cancel', base.toUpperCase(), '/Api/Orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/cancel',
    '/api/%6frders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/cancel', '/api%2forders%2f0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b%2fcancel', '/api/%256frders/x/cancel',
    '/api/shop/../orders/x/cancel', '/api/./orders/x', '/api/%2e/orders/x', '\\api\\orders\\x\\cancel', '/api/orders%2f./x', '/api/orders;x=1/x/cancel', '/api/orders;']) {
    const r = G.legacyOrderWrite('POST', p);
    assert.ok(r && r.refuse && r.refuse[1] === 'SHOP_FEATURE_DISABLED', p);
  }
  assert.doesNotThrow(() => G.legacyOrderWrite('POST', '/api/orders/%zz/x')); // undecodable: judged as received, never throws
  assert.ok(G.legacyOrderWrite('POST', '/api/orders/%zz/x'));
});

test('legacy order closure: reads are not handled here (GET, HEAD, OPTIONS fall through to the existing handlers)', () => {
  for (const m of ['GET', 'HEAD', 'OPTIONS', 'get']) for (const p of ['/api/orders/me', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/action-policy', '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/returns/status'])
    assert.equal(G.legacyOrderWrite(m, p, {}), null, `${m} ${p}`);
});

test('legacy order closure: a method-override header naming a write verb closes a read; one naming a read verb does not', () => {
  const p = '/api/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b';
  for (const h of ['x-http-method-override', 'x-http-method', 'x-method-override']) {
    assert.deepEqual(G.legacyOrderWrite('GET', p, { [h]: 'POST' }), { refuse: G.REFUSE_SHOP }, h);
    assert.deepEqual(G.legacyOrderWrite('GET', p, { [h]: 'get, delete' }), { refuse: G.REFUSE_SHOP }, h + ' list');
    assert.equal(G.legacyOrderWrite('GET', p, { [h]: 'GET' }), null, h + ' read');
  }
});

test('legacy order closure: the payment-provider event answers 503 + Retry-After (existing disabled status class), never 200', () => {
  for (const p of ['/api/orders/payment-provider-event', '/api/orders/payment-provider-event/', '/API/ORDERS/PAYMENT-PROVIDER-EVENT', '/api//orders//payment-provider-event', '/api/orders%2f./payment-provider-event']) {
    const r = G.legacyOrderWrite('POST', p);
    assert.deepEqual(r.refuse, [503, 'SHOP_FEATURE_DISABLED', 'Shop features aren’t available here yet.'], p);
    assert.equal(r.retryAfter, G.PAYMENT_EVENT_RETRY_AFTER_SECONDS);
  }
});

test('legacy order closure: look-alike paths and the S1 catalogue are untouched', () => {
  for (const p of ['/api/ordersx', '/api/order', '/api/shop/catalogue', '/api/shop/cart/validate', '/api/orders-export', '/api/admin/orders/x', '/api/v8/shopping', '/']) assert.equal(G.legacyOrderWrite('POST', p), null, p);
});

// ---- S3 extended closure (2026-10-21): Vibes checkout state + vendor order/return/shipment writes ----
const EXT_CLOSED = [
  '/api/v1/vibes/commerce/checkout-journey/start', '/api/v1/vibes/commerce/checkout-journey/complete', '/api/v1/vibes/commerce/cart-checkout-start',
  '/api/v1/vibes/commerce/direct-checkout/issue', '/api/v1/vibes/commerce/direct-checkout/link-order', '/api/v1/vibes/commerce/selection/validate',
  '/api/v1/vibes/commerce/selection/consume', '/api/v1/vibes/commerce/live/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/checkout-start',
  '/api/vendor/orders/0b8e6c1e-5d1f-4a7b-9a0e-1c2d3e4f5a6b/return', '/api/vendor/orders/abc/status', '/api/vendor/returns', '/api/vendor/shipments/abc/shiprocket/create', '/api/vendor/shipments/abc/fulfillment',
];
test('extended closure: every identified checkout/order/return mutation is refused for every write method and spelling', () => {
  for (const p of EXT_CLOSED) for (const m of ['POST', 'PUT', 'PATCH', 'DELETE', 'PROPFIND']) {
    for (const v of [p, p + '/', p.toUpperCase(), p.replace(/\//g, '//'), p.replace('/api/', '/api%2f'), p.replace(/\//g, '%2f').replace('%2f', '/'), p + '?x=1'.split('?')[0], '/x/../' + p.slice(1), p.replace('/api/v1', '/api/v1/./')]) {
      const r = G.commerceWrite(m, v, {});
      assert.deepEqual(r, { refuse: G.REFUSE_SHOP }, `${m} ${v}`);
    }
  }
});
test('extended closure: reads and method-override rules', () => {
  for (const p of EXT_CLOSED) for (const m of ['GET', 'HEAD', 'OPTIONS']) assert.equal(G.commerceWrite(m, p, {}), null, `${m} ${p}`);
  assert.deepEqual(G.commerceWrite('GET', '/api/vendor/returns', { 'x-http-method-override': 'POST' }), { refuse: G.REFUSE_SHOP });
  assert.equal(G.commerceWrite('GET', '/api/vendor/returns', { 'x-http-method-override': 'GET' }), null);
});
test('extended closure: classified read-only / non-checkout paths and look-alikes are NOT closed', () => {
  for (const p of ['/api/v1/vibes/commerce/cart-sync', '/api/v1/vibes/commerce/save-for-later', '/api/v1/vibes/commerce/conversion', '/api/v1/vibes/commerce/post-purchase-event',
    '/api/v1/vibes/commerce/order-experience/event', '/api/v1/vibes/commerce/bundle-event', '/api/v1/vibes/commerce/live/abc/cart/add', '/api/shop/cart/validate',
    '/api/vendorx/orders', '/api/vendor/ordersx', '/api/vendor/payout-setup', '/api/vendor/products', '/api/connect/feed', '/api/learning/course-purchases', '/api/v1/vibes/commerce/checkout-journeys']) {
    assert.equal(G.commerceWrite('POST', p, {}), null, p);
  }
  assert.doesNotThrow(() => G.commerceWrite('POST', '/api/vendor/orders/%zz/x'));
  assert.ok(G.commerceWrite('POST', '/api/vendor/orders/%zz/x'));
});

test('X20 verified skills: Learn module when the preview is on, refused otherwise; siblings stay closed', () => {
  for (const p of ['/api/v8/me/skills/verified', '/api/v8/me/skills/verified/', '//api/v8/me/skills//verified']) {
    assert.deepEqual(G.route(p, true), { module: 'learn' }, p);
    assert.deepEqual(G.route(p, false), { refuse: G.REFUSE_PREVIEW }, p);
    assert.deepEqual(G.route(p, 'yes'), { refuse: G.REFUSE_PREVIEW }, 'only boolean true opens');
  }
  assert.equal(G.route('/api/v8/me/skills', true), null);            // no other /me/skills route is opened
  assert.equal(G.route('/api/v8/me/skills/other', true), null);
  assert.deepEqual(G.route('/api/v8/me/export', true), { refuse: G.REFUSE_ME }); // closed routes unchanged
});
