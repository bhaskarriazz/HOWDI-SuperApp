'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  BOOST_DURATIONS_DAYS, MAX_TEST_BUDGET_MINOR, MAX_TEST_TIP_MINOR,
  createQ011BoostSandbox, createQ011TipSandbox, runQ011BoostSandbox, runQ011TipSandbox,
} = require('../q011-creator-monetization-sandbox.cjs');

const boostInput = {
  creatorRef: 'sandbox:creator:A', creativeRef: 'sandbox:creative:A1', idempotencyKey: 'sandbox:boost:test:A1',
  budgetMinor: 25000, durationDays: 3, disclosure: true, effectiveAt: '2026-11-22T00:00:00.000Z',
};

test('Boost accepts bounded synthetic budget/duration and enforces idempotency and sponsored disclosure', () => {
  const sandbox = createQ011BoostSandbox({ secret: Buffer.alloc(32, 3) });
  assert.deepEqual(BOOST_DURATIONS_DAYS, [1, 3, 7]);
  assert.throws(() => sandbox.submitCreative({ ...boostInput, budgetMinor: MAX_TEST_BUDGET_MINOR + 1 }), { code: 'TEST_BUDGET_CAP' });
  assert.throws(() => sandbox.submitCreative({ ...boostInput, disclosure: false }), { code: 'SPONSORED_DISCLOSURE_REQUIRED' });
  assert.throws(() => sandbox.submitCreative({ ...boostInput, durationDays: 30 }), { code: 'INVALID_TEST_BOOST' });
  assert.throws(() => sandbox.submitCreative({ ...boostInput, effectiveAt: '2026-02-30T00:00:00.000Z' }), { code: 'INVALID_TEST_BOOST' });
  const first = sandbox.submitCreative(boostInput);
  const replay = sandbox.submitCreative(boostInput);
  assert.equal(first.campaign.state, 'TEST_PENDING_MODERATION');
  assert.equal(replay.duplicate, true);
  assert.equal(first.campaign.live_delivery_started, false);
  assert.equal(first.campaign.actual_spend_minor, 0);
  assert.throws(() => sandbox.submitCreative({ ...boostInput, durationDays: 7 }), { code: 'IDEMPOTENCY_CONFLICT' });
});

test('Boost moderation and duration gates reject self-review, forged/replayed events and premature preparation', () => {
  const sandbox = createQ011BoostSandbox({ secret: Buffer.alloc(32, 4) });
  const created = sandbox.submitCreative(boostInput);
  assert.equal(sandbox.preparePlacement(created.campaignRef).accepted, false);
  const selfEvent = { eventId: 'sandbox:event:boost:self', campaignRef: created.campaignRef, moderatorRef: boostInput.creatorRef, decision: 'APPROVE', effectiveAt: boostInput.effectiveAt };
  assert.throws(() => sandbox.moderate(selfEvent, sandbox.signModerationEvent(selfEvent)), { code: 'SELF_REVIEW_FORBIDDEN' });
  const event = { ...selfEvent, eventId: 'sandbox:event:boost:approve', moderatorRef: 'sandbox:staff:MOD1' };
  const signature = sandbox.signModerationEvent(event);
  assert.throws(() => sandbox.moderate(event, '00'), { code: 'INVALID_TEST_SIGNATURE' });
  assert.equal(sandbox.moderate(event, signature).accepted, true);
  assert.equal(sandbox.moderate(event, signature).duplicate, true);
  const otherCampaign = sandbox.submitCreative({ ...boostInput, creatorRef: 'sandbox:creator:B', creativeRef: 'sandbox:creative:B1', idempotencyKey: 'sandbox:boost:test:B1' });
  const reusedEventId = { ...event, campaignRef: otherCampaign.campaignRef };
  assert.throws(() => sandbox.moderate(reusedEventId, sandbox.signModerationEvent(reusedEventId)), { code: 'EVENT_ID_CONFLICT' });
  assert.equal(otherCampaign.campaign.state, 'TEST_PENDING_MODERATION');
  const ready = sandbox.preparePlacement(created.campaignRef);
  assert.equal(ready.campaign.state, 'TEST_READY_ONLY');
  assert.equal(ready.campaign.sponsored_disclosure_required, true);
  assert.equal(sandbox.completeDuration(created.campaignRef, '2026-11-24T23:59:59.000Z').accepted, false);
  const complete = sandbox.completeDuration(created.campaignRef, '2026-11-25T00:00:00.000Z');
  assert.equal(complete.campaign.state, 'TEST_COMPLETE');
  assert.equal(complete.campaign.live_delivery_started, false);
  assert.equal(complete.campaign.actual_spend_minor, 0);
});

test('tip rehearsal verifies synthetic recipient eligibility, replay, dispute and test-only reversal', () => {
  const sandbox = createQ011TipSandbox({ secret: Buffer.alloc(32, 5) });
  const input = { senderRef: 'sandbox:customer:A', recipientRef: 'sandbox:creator:B', idempotencyKey: 'sandbox:tip:test:A1', amountMinor: 250, recipientEligibility: true };
  assert.throws(() => sandbox.createIntent({ ...input, recipientEligibility: false }), { code: 'RECIPIENT_INELIGIBLE' });
  assert.throws(() => sandbox.createIntent({ ...input, amountMinor: 0 }), { code: 'INVALID_TEST_TIP' });
  assert.throws(() => sandbox.createIntent({ ...input, amountMinor: MAX_TEST_TIP_MINOR + 1 }), { code: 'INVALID_TEST_TIP' });
  const first = sandbox.createIntent(input);
  const duplicate = sandbox.createIntent(input);
  assert.equal(first.tip.state, 'TEST_INTENT_PENDING');
  assert.equal(duplicate.duplicate, true);
  assert.throws(() => sandbox.createIntent({ ...input, amountMinor: 251 }), { code: 'IDEMPOTENCY_CONFLICT' });
  const event = { eventId: 'sandbox:event:tip:test:A1', tipRef: first.tipRef, status: 'TEST_EVENT_ACCEPTED', amountMinor: input.amountMinor, occurredAt: '2026-11-22T00:00:00Z' };
  assert.throws(() => sandbox.acceptTestEvent(event, '00'), { code: 'INVALID_TEST_SIGNATURE' });
  const signature = sandbox.signEvent(event);
  assert.equal(sandbox.acceptTestEvent(event, signature).accepted, true);
  assert.equal(sandbox.acceptTestEvent(event, signature).duplicate, true);
  const otherTip = sandbox.createIntent({ ...input, senderRef: 'sandbox:customer:C', idempotencyKey: 'sandbox:tip:test:C1' });
  const reusedEventId = { ...event, tipRef: otherTip.tipRef };
  assert.throws(() => sandbox.acceptTestEvent(reusedEventId, sandbox.signEvent(reusedEventId)), { code: 'EVENT_ID_CONFLICT' });
  assert.equal(otherTip.tip.state, 'TEST_INTENT_PENDING');
  assert.equal(sandbox.dispute(first.tipRef, 'sandbox:staff:FIN1').tip.dispute_state, 'REVIEW_REQUIRED');
  assert.throws(() => sandbox.resolveDispute({ tipRef: first.tipRef, reviewerRef: 'sandbox:staff:FIN1', decision: 'RECORD_TEST_REVERSAL' }), { code: 'SELF_REVIEW_FORBIDDEN' });
  const reversed = sandbox.resolveDispute({ tipRef: first.tipRef, reviewerRef: 'sandbox:staff:FIN2', decision: 'RECORD_TEST_REVERSAL' });
  assert.equal(reversed.tip.state, 'TEST_REVERSED');
  assert.equal(reversed.tip.real_settlement, false);
  assert.equal(reversed.tip.balance_effect_minor, 0);
  assert.equal(sandbox.resolveDispute({ tipRef: first.tipRef, reviewerRef: 'sandbox:staff:FIN3', decision: 'CLOSE_NO_REVERSAL' }).accepted, false);
  for (const sensitive of [input.senderRef, input.recipientRef, 'currency', 'customer_id']) assert.equal(JSON.stringify(reversed.tip).includes(sensitive), false);
});

test('both Q-011 run reports identify ephemeral evidence and never claim payments or provider activity', () => {
  for (const result of [runQ011BoostSandbox(), runQ011TipSandbox()]) {
    assert.ok(result.checks.every((check) => check.status === 'PASS'));
    assert.equal(result.evidenceType, 'EPHEMERAL_SYNTHETIC_SANDBOX');
    assert.equal(result.productionEvidence, false);
    assert.equal(result.persisted, false);
    assert.equal(result.providerCalls, 0);
    assert.equal(result.financialMovement, false);
  }
});
