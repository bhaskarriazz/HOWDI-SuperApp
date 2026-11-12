'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify } = require('../admin-route-policy.cjs');

test('Shop review moderation remains an individual staff, global-grant admin action', () => {
  for (const [method, path] of [
    ['GET', '/api/admin/shop/reviews'],
    ['POST', '/api/admin/shop/reviews/REV-0123456789ABCDEF01234567/decision'],
  ]) {
    const rule = classify(method, path);
    assert.deepEqual({ kind: rule.kind, action: rule.action, staffOnly: rule.staffOnly, platformOnly: rule.platformOnly }, {
      kind: 'action', action: 'shop.moderate', staffOnly: true, platformOnly: true,
    });
  }
  assert.equal(classify('GET', '/api/shop/reviews').kind, 'unclassified');
});
