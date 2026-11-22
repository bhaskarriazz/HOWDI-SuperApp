'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createQ004PrivateContracts, CANONICAL_PLANS } = require('../q004-private-contracts.cjs');

function harness() {
  const calls = [];
  const rows = [
    { id: 10, plan_code: 'HOWDI_MEMBER', name: 'HOWDI Member', description: 'Foundation membership.', price: '0.00', billing_cycle: 'MONTHLY', benefits: ['Member benefits'], sort_order: 10, is_active: true },
    { id: 11, plan_code: 'HOWDI_PLUS', name: 'HOWDI Plus', description: 'Plus membership.', price: '199.00', billing_cycle: 'MONTHLY', benefits: ['Plus benefits'], sort_order: 20, is_active: true },
    { id: 12, plan_code: 'HOWDI_PREMIUM', name: 'HOWDI Premium', description: 'Premium membership.', price: '499.00', billing_cycle: 'MONTHLY', benefits: ['Premium benefits'], sort_order: 30, is_active: true },
  ];
  const handler = createQ004PrivateContracts({
    pool: { async query(sql, params) { calls.push({ sql, params }); return { rows }; } },
    getBody: async (req) => req.body || {},
    requireSelf: async () => 123,
    sendJSON: (res, status, body) => { res.status = status; res.body = body; },
  });
  const call = async (method, path, body = {}) => {
    const req = { method, url: path, body };
    const res = { headers: {}, setHeader(name, value) { this.headers[name] = value; } };
    const handled = await handler.handle(req, res, new URL(path, 'http://howdi.test'));
    return { handled, res };
  };
  return { calls, call };
}

test('public catalog preserves canonical identifiers but withholds unapproved paid prices and activation', async () => {
  assert.deepEqual(CANONICAL_PLANS, ['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM']);
  const h = harness();
  const { handled, res } = await h.call('GET', '/api/memberships/plans');
  assert.equal(handled, true);
  assert.equal(res.status, 200);
  assert.equal(res.body.organisation_access, false);
  assert.equal(res.body.billing_available, false);
  assert.deepEqual(res.body.plans.map((plan) => plan.plan_code), CANONICAL_PLANS);
  assert.deepEqual(res.body.plans.map((plan) => plan.catalog_status), ['AVAILABLE', 'PRICING_NOT_FINAL', 'PRICING_NOT_FINAL']);
  assert.deepEqual(res.body.plans.map((plan) => plan.price), [0, null, null]);
  assert.ok(res.body.plans.every((plan) => plan.purchase_enabled === false));
  const wire = JSON.stringify(res.body);
  for (const secret of ['"id"', '199.00', '499.00']) assert.ok(!wire.includes(secret), `catalog exposed ${secret}`);
  assert.deepEqual(h.calls[0].params, [CANONICAL_PLANS]);
  assert.match(h.calls[0].sql, /WHERE plan_code=ANY/);
  assert.doesNotMatch(h.calls[0].sql, /SELECT\s+id|SELECT\s+.*price/i);
});

test('membership activation remains disabled even for canonical plans and makes no database call', async () => {
  const h = harness();
  const { res } = await h.call('POST', '/api/memberships/subscribe', { plan_code: 'HOWDI_PREMIUM' });
  assert.equal(res.status, 503);
  assert.equal(res.body.code, 'MONEY_DISABLED');
  assert.equal(h.calls.length, 0);
});

test('startup has one canonical seed and does not activate unpriced Plus/Premium tiers', () => {
  const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
  const inserts = [...source.matchAll(/INSERT INTO membership_plans/gi)];
  assert.equal(inserts.length, 1, 'one authoritative membership seed remains');
  const start = inserts[0].index;
  const end = source.indexOf('ON CONFLICT(plan_code) DO NOTHING', start);
  assert.ok(end > start);
  const seed = source.slice(start, end);
  assert.match(seed, /\('HOWDI_MEMBER','HOWDI Member'[^]*?,0,'MONTHLY'[^]*?,10,TRUE\)/);
  assert.match(seed, /\('HOWDI_PLUS','HOWDI Plus'[^]*?,0,'MONTHLY'[^]*?,20,FALSE\)/);
  assert.match(seed, /\('HOWDI_PREMIUM','HOWDI Premium'[^]*?,0,'MONTHLY'[^]*?,30,FALSE\)/);
});

test('both Customer membership cards hide unapproved price and disable activation controls', () => {
  const source = fs.readFileSync(require.resolve('../../apps/customer/src/App.jsx'), 'utf8');
  assert.equal((source.match(/plan\.catalog_status === "PRICING_NOT_FINAL" \? "Pricing not finalized"/g) || []).length, 2);
  assert.equal((source.match(/plan\.purchase_enabled !== true/g) || []).length, 7);
  assert.equal((source.match(/"Membership changes disabled"/g) || []).length, 2);
});
