'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify } = require('../admin-route-policy.cjs');

test('Users & Accounts reads require masked permission; mutations retain manage permission', () => {
  assert.equal(classify('GET', '/api/admin/users').action, 'users.read.masked');
  assert.equal(classify('GET', '/api/admin/users/42').action, 'users.read.masked');
  assert.equal(classify('POST', '/api/admin/users/42').action, 'users.manage');
});
test('Organisation API reads and actions have distinct explicit permissions', () => {
  assert.equal(classify('GET', '/api/admin/v1/org/applications').action, 'verification.review');
  assert.equal(classify('GET', '/api/admin/v1/org/tenants/ORG-ABCDEF/audit').action, 'audit.read');
  assert.equal(classify('POST', '/api/admin/v1/org/tenants/ORG-ABCDEF/transitions').action, 'org.admin');
});
test('financial API remains classified as money-disabled', () => {
  assert.equal(classify('POST', '/api/shop/v162d/admin/refunds').kind, 'money');
});
test('Batch B Shop endpoints use separate read and write grants', () => {
  assert.equal(classify('GET', '/api/admin/batch-b/shop/products').action, 'catalog.read');
  assert.equal(classify('POST', '/api/admin/batch-b/shop/products/42/moderation').action, 'catalog.write');
  assert.equal(classify('GET', '/api/admin/batch-b/shop/orders').action, 'orders.read');
  assert.equal(classify('POST', '/api/admin/batch-b/shop/orders/42/refund').kind, 'money');
  assert.equal(classify('POST', '/api/shop/v162c/products/42/moderation').action, 'catalog.write');
  assert.equal(classify('POST', '/api/admin/v8/rides/cases/RC-12345678').kind, 'money');
  assert.equal(classify('GET', '/api/admin/batch-b/work/applications').action, 'works.read');
  assert.equal(classify('GET', '/api/admin/batch-b/work/jobs').action, 'works.read');
  assert.equal(classify('GET', '/api/admin/works/applications').action, 'works.manage');
});
