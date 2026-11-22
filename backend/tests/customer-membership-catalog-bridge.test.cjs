'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCustomerBridge } = require('../customer-bridge.cjs');

test('legacy Spark plans route is a read-only alias of the canonical HOWDI membership catalog', async () => {
  const queries = [];
  const pool = { async query(sql, params) {
    queries.push({ sql, params });
    assert.match(sql, /FROM membership_plans/);
    return { rows: [
      { plan_code: 'HOWDI_MEMBER', name: 'HOWDI Member', description: 'Member', billing_cycle: 'MONTHLY', benefits: ['Member profile badge'], sort_order: 10, is_active: true },
      { plan_code: 'HOWDI_PLUS', name: 'HOWDI Plus', description: 'Plus', billing_cycle: 'MONTHLY', benefits: ['Enhanced benefits'], sort_order: 20, is_active: false },
      { plan_code: 'HOWDI_PREMIUM', name: 'HOWDI Premium', description: 'Premium', billing_cycle: 'MONTHLY', benefits: ['Premium benefits'], sort_order: 30, is_active: false },
    ] };
  } };
  const bridge = createCustomerBridge({
    pool,
    sendJSON: (res, status, body) => { res.status = status; res.body = body; },
    getBody: async () => ({}),
    getSessionUserFromRequest: async () => ({ id: 7, is_active: true, account_status: 'ACTIVE' }),
  });
  const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
  const handled = await bridge.handle({ method: 'GET' }, res, new URL('/api/v8/subscriptions/plans', 'http://howdi.test'));
  assert.equal(handled, true);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.plans.map((plan) => plan.plan_code), ['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM']);
  assert.equal(res.body.billing_available, false);
  assert.equal(res.body.organisation_access, false);
  assert.ok(res.body.plans.every((plan) => plan.purchase_enabled === false));
  assert.match(res.body.note, /organisation access requires authenticated membership and server-verified capabilities/i);
  assert.ok(queries.every(({ sql }) => !/howdi_sub_(plans|features|matrix|applied)/i.test(sql)));
  assert.equal(res.headers['Cache-Control'], 'no-store');
});
