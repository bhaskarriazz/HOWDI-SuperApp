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

test('only exact quote, order, test-result and vendor-status paths are allowed in test mode', () => {
  const allowed = [
    ['POST', '/api/orders/pricing-quote'],
    ['POST', '/api/orders'],
    ['POST', `${order}/simulate-test-payment`],
    ['POST', `${order}/confirm-receipt`],
    ['PUT', '/api/vendor/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/status'],
    ['PATCH', '/api/vendor/orders/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/status'],
  ];
  for (const [method, path] of allowed) assert.equal(policy.allowsMutation(method, path, {}, true), true, `${method} ${path}`);
  for (const [method, path] of [
    ['POST', '/api/orders/payment-provider-event'],
    ['POST', `${order}/payment-retry`],
    ['POST', `${order}/cancel`],
    ['POST', '/api/vendor/returns'],
    ['POST', '/api/vendor/shipments/2e9c01c2-9845-4d2d-a5fc-d57d26f2779b/shiprocket'],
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
