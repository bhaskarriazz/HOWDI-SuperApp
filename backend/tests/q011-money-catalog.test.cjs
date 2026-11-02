'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogueResponse } = require('../q011-money-catalog.cjs');

test('Q-011 catalogue distinguishes products and keeps all financial actions unavailable', () => {
  const result = catalogueResponse();
  assert.equal(result.status, 'success');
  assert.equal(result.version, 'Q011-CATALOG-1');
  assert.equal(result.currency, 'INR');
  assert.equal(result.purchase_enabled, false);
  assert.deepEqual(result.products.map((p) => p.code), [
    'HOWDI_PLUS', 'HOWDI_PRO', 'HOWDI_BOOST', 'CREATOR_TIP', 'HPAY_WALLET',
  ]);
  assert.ok(result.products.every((p) => p.price === null));
  assert.ok(result.products.every((p) => p.availability !== 'available'));
  assert.equal(result.products.find((p) => p.code === 'CREATOR_TIP').availability, 'creation_held');
  assert.equal(result.products.find((p) => p.code === 'HPAY_WALLET').availability, 'compliance_review_required');
  assert.match(result.message, /No payment was made/);
});

test('catalogue responses cannot mutate the shared product definitions', () => {
  const first = catalogueResponse();
  first.products[0].price = { amount_minor: 1 };
  first.products.push({ code: 'UNAPPROVED' });
  const second = catalogueResponse();
  assert.equal(second.products.length, 5);
  assert.equal(second.products[0].price, null);
});
