'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAdminServices } = require('../admin-services.cjs');

function makeAdminServices() {
  const queries = [];
  let bodyReads = 0;
  const plans = [
    { plan_code: 'HOWDI_MEMBER', name: 'HOWDI Member', description: 'Foundation plan', billing_cycle: 'MONTHLY', benefits: ['Member profile badge'], sort_order: 10, is_active: true },
    { plan_code: 'HOWDI_PLUS', name: 'HOWDI Plus', description: 'Plus plan', billing_cycle: 'MONTHLY', benefits: ['Enhanced member benefits'], sort_order: 20, is_active: false },
    { plan_code: 'HOWDI_PREMIUM', name: 'HOWDI Premium', description: 'Premium plan', billing_cycle: 'MONTHLY', benefits: ['Premium member benefits'], sort_order: 30, is_active: false },
  ];
  const service = createAdminServices({
    pool: { async query(sql, params) {
      queries.push({ sql, params });
      if (/SELECT plan_code,name,description,billing_cycle,benefits,sort_order,is_active FROM membership_plans/.test(sql)) return { rows: plans };
      if (/FROM user_subscriptions s JOIN membership_plans p/.test(sql)) return { rows: [{ plan_code: 'HOWDI_MEMBER', status: 'ACTIVE', count: 2 }] };
      throw new Error(`Unexpected database query: ${sql}`);
    } },
    sendJSON: (res, status, body) => { res.status = status; res.body = body; },
    getBody: async () => { bodyReads++; throw new Error('The retired mutation route must not read request bodies.'); },
    audit: async () => { throw new Error('The retired mutation route must not audit a proposed write.'); },
    actorOf: () => 'staff:test',
  });
  const call = async (method, url) => {
    const req = { method, url };
    const res = {};
    const handled = await service.handle(req, res, new URL(url, 'http://howdi.test').pathname, { auth_method: 'staff' });
    return { handled, res, queries, get bodyReads() { return bodyReads; } };
  };
  return { call };
}

test('Admin subscriptions reads the canonical catalog and aggregate-only subscription counts', async () => {
  const h = makeAdminServices();
  const { handled, res, queries } = await h.call('GET', '/api/admin/subscriptions');
  assert.equal(handled, true);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.plans.map((plan) => plan.plan_code), ['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM']);
  assert.deepEqual(res.body.subscribers.counts, [{ plan_code: 'HOWDI_MEMBER', status: 'ACTIVE', count: 2 }]);
  assert.equal(res.body.organisation_access, false);
  assert.equal(res.body.billing_available, false);
  assert.equal(res.body.purchase_enabled, false);
  assert.equal(res.body.invoices.state, 'HOLD');
  assert.ok(!JSON.stringify(res.body).includes('user_id'));
  assert.ok(queries.every(({ sql }) => !/howdi_sub_(plans|features|matrix|applied)/i.test(sql)));
});

test('legacy subscription mutation routes fail closed before body parsing or database access', async () => {
  const h = makeAdminServices();
  for (const pathName of ['/api/admin/subscriptions/changes', '/api/admin/subscriptions/changes/42/apply']) {
    const { handled, res, queries, bodyReads } = await h.call('POST', pathName);
    assert.equal(handled, true);
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'CANONICAL_MEMBERSHIP_READ_ONLY');
    assert.equal(queries.length, 0);
    assert.equal(bodyReads, 0);
  }
});

test('Admin service startup no longer creates or seeds the retired duplicate subscription catalog', () => {
  const source = fs.readFileSync(path.join(__dirname, '../admin-services.cjs'), 'utf8');
  const ensureStart = source.indexOf('async function ensureSchema()');
  const ensureEnd = source.indexOf('// ---------------------------------------------------------------- Boost', ensureStart);
  assert.ok(ensureStart >= 0 && ensureEnd > ensureStart);
  assert.doesNotMatch(source.slice(ensureStart, ensureEnd), /howdi_sub_(plans|features|matrix|applied)/i);
});
