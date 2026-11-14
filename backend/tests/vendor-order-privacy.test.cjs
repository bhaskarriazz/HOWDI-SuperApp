'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { vendorOrderCustomerDisplay } = require('../vendor-order-privacy.cjs');

test('vendor customer display exposes only a public discoverable handle', () => {
  assert.equal(vendorOrderCustomerDisplay({ public_username: 'Asha_Maker', private_profile: false, discoverable: true }), '@asha_maker');
});

test('private, undiscoverable, missing, and malformed profiles use a generic label', () => {
  assert.equal(vendorOrderCustomerDisplay({ public_username: 'asha_maker', private_profile: true, discoverable: true }), 'Customer');
  assert.equal(vendorOrderCustomerDisplay({ public_username: 'asha_maker', private_profile: false, discoverable: false }), 'Customer');
  assert.equal(vendorOrderCustomerDisplay({ public_username: null, private_profile: false, discoverable: true }), 'Customer');
  assert.equal(vendorOrderCustomerDisplay({ public_username: '1234567', private_profile: false, discoverable: true }), 'Customer');
  assert.equal(vendorOrderCustomerDisplay({ public_username: 'asha_maker' }), 'Customer');
});

test('vendor order query and DTO do not select or serialize internal customer identity fields', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = source.indexOf('if(req.method==="GET" && pathname==="/api/vendor/orders"){');
  const end = source.indexOf('const vendorOrderStatusMatch=', start);
  assert.notEqual(start, -1, 'vendor order list route exists');
  assert.notEqual(end, -1, 'vendor order list route has a bounded end');
  const route = source.slice(start, end);
  assert.doesNotMatch(route, /u\.howdi_id|customerId\s*:|howdiId\s*:|customerEmail\s*:|customerPhone\s*:/);
  assert.match(route, /cp\.public_username\s+AS\s+customer_username/i);
  assert.match(route, /customerName\s*:\s*vendorOrderCustomerDisplay\(r\)/);
});
