'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { databaseAllowed, environmentAllowed } = require('../phase3-preview-gate.cjs');

test('sandbox provider remains limited to development/test, disabled-money and disposable databases', () => {
  const env = { NODE_ENV: 'test', MONEY_DISABLED: 'true', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_SANDBOX_CHECKOUT: '1' };
  assert.equal(environmentAllowed(env, 'HOWDI_SANDBOX_CHECKOUT'), true);
  assert.equal(environmentAllowed({ ...env, NODE_ENV: 'production' }, 'HOWDI_SANDBOX_CHECKOUT'), false);
  assert.equal(environmentAllowed({ ...env, MONEY_DISABLED: 'false' }, 'HOWDI_SANDBOX_CHECKOUT'), false);
  assert.equal(databaseAllowed('howdi_disposable_preview'), true);
  assert.equal(databaseAllowed('howdi_b0_preview'), false);
  assert.equal(databaseAllowed('howdi_b0_runtime'), false);
});

test('server wires only the existing guarded provider adapter and leaves HPay gate separate', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /createSandboxPaymentProviders\(/);
  assert.match(source, /HOWDI-SYNTHETIC-TEST-ITEM/);
  const dispatch = source.indexOf('if (/^\\/api\\/v8\\/sandbox\\/checkout');
  const gate = source.indexOf('const v8c = v8CustomerGate.route');
  assert.ok(dispatch > 0 && gate > dispatch, 'sandbox route must be dispatched before the closed v8 gate');
  const sandboxEnd = source.indexOf('// Shop reviews:', dispatch);
  const sandboxDispatch = source.slice(dispatch, sandboxEnd);
  assert.match(sandboxDispatch, /await sandboxPaymentProvidersInst\.initialize\(\)/);
  assert.match(sandboxDispatch, /sandboxPaymentProvidersInst\.handle\(req, res, url\)/);
  assert.match(sandboxDispatch, /sandboxPaymentProvidersInst\.capabilities\(\)/);
  assert.doesNotMatch(sandboxDispatch, /process\.env\.[A-Z0-9_]+\s*=/);
});
