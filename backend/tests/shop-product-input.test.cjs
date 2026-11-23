'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateProductMutation } = require('../shop-product-input.cjs');

test('Shop blocks pharmacy and medicine listing classifications on create', () => {
  for (const row of [
    { name: 'Pain medicine', category: 'Health' },
    { name: 'Amoxicillin 500mg', category: 'Wellness' },
    { name: 'Bandage', category: 'Pharmacy' },
    { name: 'Cough syrup', category: 'Home' },
    { name: 'Paracetamol', category: 'Household' },
  ]) assert.match(validateProductMutation(row), /Pharmacy and medicine listings are not allowed/);
});

test('Shop edits retain old category/type checks when a partial mutation omits them', () => {
  assert.match(validateProductMutation({ name: 'Renamed item' }, { category: 'Pharmacy' }), /Pharmacy and medicine listings are not allowed/);
  assert.match(validateProductMutation({ name: 'Renamed item' }, { product_type: 'Prescription' }), /Pharmacy and medicine listings are not allowed/);
  assert.equal(validateProductMutation({ name: 'Handwoven cotton bag', category: 'Crochet & Handmade', price: 20 }), null);
});
