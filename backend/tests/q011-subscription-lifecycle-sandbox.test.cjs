'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { CANONICAL_PLANS } = require('../q004-private-contracts.cjs');
const { CATALOG_VERSION, createQ011SubscriptionSandbox, runQ011SubscriptionLifecycleSandbox } = require('../q011-subscription-lifecycle-sandbox.cjs');

const input = {
  planCode: 'HOWDI_PLUS', customerRef: 'sandbox:customer:A', idempotencyKey: 'sandbox:subscription:test:01',
  effectiveAt: '2026-11-15T00:00:00.000Z', expiresAt: '2026-12-15T00:00:00.000Z',
};

test('synthetic subscription intent uses only canonical identifiers, effective date, and idempotency', () => {
  const sandbox = createQ011SubscriptionSandbox({ secret: Buffer.alloc(32, 7) });
  const first = sandbox.createIntent(input);
  const replay = sandbox.createIntent(input);
  const accountB = sandbox.createIntent({ ...input, customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:subscription:test:B' });
  assert.deepEqual(CANONICAL_PLANS, ['HOWDI_MEMBER', 'HOWDI_PLUS', 'HOWDI_PREMIUM']);
  assert.equal(first.intent.test_only, true);
  assert.equal(first.intent.catalog_version, CATALOG_VERSION);
  assert.equal(first.intent.state, 'TEST_INTENT_PENDING');
  assert.equal(replay.duplicate, true);
  assert.throws(() => sandbox.createIntent({ ...input, customerRef: 'sandbox:customer:B' }), { code: 'IDEMPOTENCY_CONFLICT' });
  for (const proposedAlias of ['Prime', 'Super', 'HOWDI_PRIME', 'HOWDI_SUPER']) {
    assert.throws(() => sandbox.createIntent({ ...input, planCode: proposedAlias }), { code: 'INVALID_SUBSCRIPTION_INTENT' });
  }
  assert.throws(() => sandbox.createIntent({ ...input, effectiveAt: '2026-10-31T23:59:59.000Z' }), { code: 'INVALID_EFFECTIVE_WINDOW' });
  assert.throws(() => sandbox.createIntent({ ...input, expiresAt: '2026-02-30T00:00:00.000Z' }), { code: 'INVALID_SUBSCRIPTION_INTENT' });
  assert.throws(() => sandbox.createIntent({ ...input, planCode: 'HOWDI_PREMIUM' }), { code: 'IDEMPOTENCY_CONFLICT' });
  const wire = JSON.stringify(first.intent);
  for (const value of ['sandbox:customer:A', 'intentId', 'real_entitlement_applied":true', 'price', 'amount']) assert.equal(wire.includes(value), false);
  assert.equal(first.intent.real_entitlement_applied, false);
  assert.equal(first.intent.organisation_membership_granted, false);
  assert.equal(accountB.intent.real_entitlement_applied, false);
  assert.deepEqual(first.intent.organisation_capabilities, []);
});

test('only signed synthetic events advance test state; cancellation and expiry keep history ephemeral', () => {
  const sandbox = createQ011SubscriptionSandbox({ secret: Buffer.alloc(32, 9) });
  const created = sandbox.createIntent(input);
  const accountB = sandbox.createIntent({ ...input, customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:subscription:test:B' });
  const event = {
    eventId: 'sandbox:event:subscription:test:01', intentId: created.intentId, planCode: input.planCode,
    catalogVersion: CATALOG_VERSION, occurredAt: input.effectiveAt, status: 'TEST_ACTIVATION',
  };
  const signature = sandbox.signTestEvent(event);
  assert.throws(() => sandbox.acceptTestEvent(event, '00'), { code: 'INVALID_TEST_SIGNATURE' });
  const accepted = sandbox.acceptTestEvent(event, signature);
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.intent.state, 'TEST_ACTIVE');
  const replay = sandbox.acceptTestEvent(event, signature);
  assert.equal(replay.duplicate, true);
  const accountBEvent = { ...event, intentId: accountB.intentId, eventId: event.eventId };
  assert.throws(() => sandbox.acceptTestEvent(accountBEvent, sandbox.signTestEvent(accountBEvent)), { code: 'EVENT_ID_CONFLICT' });
  assert.throws(() => sandbox.cancelAtPeriodEnd(created.intentId, 'sandbox:customer:B', '2026-11-22T00:00:00.000Z'), { code: 'NOT_FOUND' });
  assert.equal(accountB.intent.state, 'TEST_INTENT_PENDING');
  assert.equal(replay.intent.event_count, 2);
  const earlyCancel = sandbox.cancelAtPeriodEnd(created.intentId, 'sandbox:customer:A', '2026-11-14T23:59:59.000Z');
  assert.equal(earlyCancel.accepted, false);
  const cancel = sandbox.cancelAtPeriodEnd(created.intentId, 'sandbox:customer:A', '2026-11-22T00:00:00.000Z');
  assert.equal(cancel.accepted, true);
  assert.equal(cancel.intent.state, 'TEST_CANCEL_AT_PERIOD_END');
  const beforeExpiry = sandbox.expire(created.intentId, '2026-12-14T23:59:59.000Z');
  assert.equal(beforeExpiry.accepted, false);
  const expiry = sandbox.expire(created.intentId, '2026-12-15T00:00:00.000Z');
  assert.equal(expiry.accepted, true);
  assert.equal(expiry.intent.state, 'TEST_EXPIRED');
  assert.equal(expiry.intent.event_count, 4);
  assert.equal(expiry.intent.real_entitlement_applied, false);
  assert.equal(expiry.intent.organisation_membership_granted, false);
});

test('Q-011 run produces explicit ephemeral evidence with no real entitlement, persistence or provider calls', () => {
  const result = runQ011SubscriptionLifecycleSandbox();
  assert.equal(result.scenarioId, 'SUBSCRIPTION_LIFECYCLE');
  assert.equal(result.evidenceType, 'EPHEMERAL_SYNTHETIC_SANDBOX');
  assert.equal(result.productionEvidence, false);
  assert.equal(result.persisted, false);
  assert.equal(result.providerCalls, 0);
  assert.equal(result.financialMovement, false);
  assert.equal(result.metrics.realEntitlements, 0);
  assert.equal(result.metrics.organisationMembershipsGranted, 0);
  assert.equal(result.metrics.failedChecks, 0);
  assert.equal(result.checks.length, 9);
  assert.ok(result.checks.every((check) => check.status === 'PASS'));
});
