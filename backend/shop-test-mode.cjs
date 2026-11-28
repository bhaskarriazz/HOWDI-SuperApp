'use strict';

const previewDbGate = require('./preview-db-gate.cjs');
const { normalizePath } = require('./v8-customer-gate.cjs');
const ORDER_REF = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const ALLOWED = Object.freeze([
  { method: 'POST', path: /^\/api\/orders\/pricing-quote$/ },
  { method: 'POST', path: /^\/api\/orders$/ },
  { method: 'POST', path: new RegExp(`^/api/orders/${ORDER_REF}/simulate-test-payment$`, 'i') },
  { method: 'POST', path: new RegExp(`^/api/orders/${ORDER_REF}/confirm-receipt$`, 'i') },
  { method: 'POST', path: new RegExp(`^/api/orders/${ORDER_REF}/cancel$`, 'i') },
  { method: 'POST', path: new RegExp(`^/api/orders/${ORDER_REF}/returns/items$`, 'i') },
  { method: 'PUT', path: new RegExp(`^/api/vendor/orders/${ORDER_REF}/status$`, 'i') },
  { method: 'PATCH', path: new RegExp(`^/api/vendor/orders/${ORDER_REF}/status$`, 'i') },
  { method: 'PUT', path: new RegExp(`^/api/vendor/shipments/${ORDER_REF}/delivery-method$`, 'i') },
  { method: 'POST', path: new RegExp(`^/api/vendor/shipments/${ORDER_REF}/simulate-test-carrier-event$`, 'i') },
]);

function enabled(env, databaseName) {
  const e = env || {};
  return e.MONEY_DISABLED === 'true'
    && e.HOWDI_SHOP_TEST_MODE === '1'
    && previewDbGate.previewFeatureEnabled(e, databaseName, 'HOWDI_V8_CUSTOMER_PREVIEW');
}

function hasMethodOverride(headers) {
  const h = headers || {};
  return ['x-http-method-override', 'x-http-method', 'x-method-override']
    .some(name => h[name] != null && String(Array.isArray(h[name]) ? h[name].join(',') : h[name]).trim() !== '');
}

function allowsMutation(method, pathname, headers, testModeOn) {
  if (testModeOn !== true || hasMethodOverride(headers)) return false;
  const path = String(pathname || '');
  // Require the received spelling to be canonical. Encoded, slash-normalized or
  // path-parameter variants stay closed by the existing outer gate.
  if (!path || normalizePath(path) !== path || /[%\\;?#]/.test(path)) return false;
  const verb = String(method || '').toUpperCase();
  return ALLOWED.some(rule => rule.method === verb && rule.path.test(path));
}

function isNonPaidShopTestOrder(order) {
  const payment = String(order?.payment_status || '').toUpperCase();
  const confirmation = String(order?.confirmation_state || '').toUpperCase();
  return (payment === 'PENDING' && ['AWAITING_PAYMENT', 'CONFIRMED_COD'].includes(confirmation))
    || (payment === 'FAILED' && confirmation === 'PAYMENT_FAILED')
    || (payment === 'SIMULATED' && confirmation === 'CONFIRMED_SIMULATED');
}

module.exports = { enabled, allowsMutation, isNonPaidShopTestOrder };
