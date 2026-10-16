'use strict';
// V8 customer preview route policy — pure unit tests (no database, no server).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../v8-customer-gate.cjs');

const ON = { HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' };

test('preview opens only when every condition holds', () => {
  assert.equal(G.previewEnabled(ON, 'howdi_x_preview'), true);
  assert.equal(G.previewEnabled({ ...ON, NODE_ENV: undefined }, 'howdi_x_preview'), true);
  assert.equal(G.previewEnabled({ ...ON, NODE_ENV: 'production' }, 'howdi_x_preview'), false, 'production');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_V8_CUSTOMER_PREVIEW: undefined }, 'howdi_x_preview'), false, 'flag missing');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_V8_CUSTOMER_PREVIEW: 'true' }, 'howdi_x_preview'), false, 'flag must be exactly 1');
  assert.equal(G.previewEnabled({ ...ON, HOWDI_PREVIEW_SANDBOX: '0' }, 'howdi_x_preview'), false, 'sandbox flag');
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
