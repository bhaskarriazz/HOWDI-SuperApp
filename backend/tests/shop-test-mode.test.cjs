'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../shop-test-mode.cjs');

const baseEnv = Object.freeze({
  MONEY_DISABLED: 'true',
  HOWDI_SHOP_TEST_MODE: '1',
  HOWDI_V8_CUSTOMER_PREVIEW: '1',
  HOWDI_PREVIEW_SANDBOX: '1',
  HOWDI_PREVIEW_DB_ALLOWLIST: 'howdi_shop_b1_disposable_preview',
  NODE_ENV: 'test',
});
const order = '/api/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b';

test('TEST MODE requires money hold, explicit test flag, non-production sandbox, and exact disposable database allowlist', () => {
  assert.equal(policy.enabled(baseEnv, 'howdi_shop_b1_disposable_preview'), true);
  for (const [env, db] of [
    [{ ...baseEnv, MONEY_DISABLED: 'false' }, 'howdi_shop_b1_disposable_preview'],
    [{ ...baseEnv, HOWDI_SHOP_TEST_MODE: '0' }, 'howdi_shop_b1_disposable_preview'],
    [{ ...baseEnv, NODE_ENV: 'production' }, 'howdi_shop_b1_disposable_preview'],
    [{ ...baseEnv, HOWDI_PREVIEW_DB_ALLOWLIST: '' }, 'howdi_shop_b1_disposable_preview'],
    [baseEnv, 'howdi_b0_preview'],
    [baseEnv, 'shared_preview'],
  ]) assert.equal(policy.enabled(env, db), false);
});

test('only exact quote, order, test-result, vendor-status, delivery-selection and synthetic carrier paths are allowed in test mode', () => {
  const allowed = [
    ['POST', '/api/orders/pricing-quote'],
    ['POST', '/api/orders'],
    ['POST', `${order}/simulate-test-payment`],
    ['POST', `${order}/confirm-receipt`],
    ['POST', `${order}/cancel`],
    ['POST', `${order}/returns/items`],
    ['PUT', '/api/vendor/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/status'],
    ['PATCH', '/api/vendor/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/status'],
    ['PUT', '/api/vendor/shipments/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/delivery-method'],
    ['POST', '/api/vendor/shipments/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/simulate-test-carrier-event'],
  ];
  for (const [method, path] of allowed) assert.equal(policy.allowsMutation(method, path, {}, true), true, `${method} ${path}`);
  for (const [method, path] of [
    ['POST', '/api/orders/payment-provider-event'],
    ['POST', `${order}/payment-retry`],
    ['POST', '/api/vendor/returns'],
    ['POST', '/api/vendor/shipments/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/shiprocket'],
    ['POST', '/api/vendor/shipments/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/simulate-test-carrier-event/extra'],
    ['PUT', '/api/vendor/shipments/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/delivery-method/extra'],
    ['DELETE', '/api/orders'],
    ['GET', '/api/orders'],
    ['POST', '/api/orders/%2fpricing-quote'],
    ['POST', '//api//orders'],
  ]) assert.equal(policy.allowsMutation(method, path, {}, true), false, `${method} ${path}`);
  assert.equal(policy.allowsMutation('POST', '/api/orders', {}, false), false);
});

test('method override headers cannot lift the test-mode route allowlist', () => {
  for (const name of ['x-http-method-override', 'x-http-method', 'x-method-override']) {
    assert.equal(policy.allowsMutation('POST', '/api/orders', { [name]: 'POST' }, true), false, name);
  }
});

test('TEST MODE cancellation and returns accept only recognized unpaid or explicitly simulated order states', () => {
  for (const order of [
    { payment_status: 'PENDING', confirmation_state: 'AWAITING_PAYMENT' },
    { payment_status: 'PENDING', confirmation_state: 'CONFIRMED_COD' },
    { payment_status: 'FAILED', confirmation_state: 'PAYMENT_FAILED' },
    { payment_status: 'SIMULATED', confirmation_state: 'CONFIRMED_SIMULATED' },
  ]) assert.equal(policy.isNonPaidShopTestOrder(order), true);
  for (const order of [
    { payment_status: 'PAID', confirmation_state: 'CONFIRMED_PAID' },
    { payment_status: 'REFUND_PENDING', confirmation_state: 'CONFIRMED_PAID' },
    { payment_status: 'SIMULATED', confirmation_state: 'CONFIRMED_PAID' },
    { payment_status: 'PENDING', confirmation_state: 'UNKNOWN' },
  ]) assert.equal(policy.isNonPaidShopTestOrder(order), false);
});

test('server enables the Shop exception only after reading the connected DB identity and checks both path forms', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const identity = source.indexOf('SELECT current_database() AS name');
  const enable = source.indexOf('shopOrderTestModeOn = require("./shop-test-mode.cjs").enabled(process.env, dbName)');
  assert.ok(identity >= 0 && enable > identity);
  const close = source.indexOf('const closed = v8CustomerGate.legacyOrderWrite(req.method, parsedPath, req.headers)');
  const bypass = source.indexOf('const testModeAllowed = shopOrderTestModeOn', close);
  assert.ok(close >= 0 && bypass > close);
  assert.match(source, /allowsMutation\(req\.method, parsedPath, req\.headers, true\)/);
  assert.match(source, /allowsMutation\(req\.method, rawPath, req\.headers, true\)/);
  assert.match(source, /enabled:\(\)=>shopOrderTestModeOn&&require\("\.\/shop-test-mode\.cjs"\)\.enabled\(process\.env,v8CustomerPreviewDbName\)/);
});

test('COD and vendor order notifications remain isolated, test-labelled, and use the notification API storage contract', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /if\(paymentMethod==='COD'&&!shopTestModeActive\)[\s\S]{0,300}COD_TEST_MODE_ONLY/);
  assert.match(source, /confirmationKind:'TEST_COD'/);
  assert.match(source, /notifyVendorsOfConfirmedOrder\(client,\{orderId:result\.transaction\.order_id,confirmationKind:'PROVIDER_VERIFIED'\}\)/);
  assert.match(source, /TEST_ORDER_REQUIRED/);
  assert.match(source, /refundState:'NOT_REQUESTED'/);
  assert.match(source, /sandbox:\{mode:'TEST_ONLY',realMoneyMoved:false,providerContacted:false\}/);
  assert.match(source, /INSERT INTO customer_notifications\(/);
  assert.doesNotMatch(source.match(/async function pushHowdiOrderNotification[\s\S]{0,700}/)?.[0] || '', /INSERT INTO user_notifications/);
  assert.match(source, /shop-order-notifications\.cjs/);
});
