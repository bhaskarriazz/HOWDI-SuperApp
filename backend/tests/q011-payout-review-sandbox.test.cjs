'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createQ011PayoutReviewSandbox, runQ011PayoutReviewRehearsal } = require('../q011-payout-review-sandbox.cjs');

const request = Object.freeze({ payeeRef: 'sandbox:payee:CREATOR1', sourceRef: 'sandbox:source:settlement:01', amountMinor: 1800,
  currency: 'INR', idempotencyKey: 'sandbox:payout:case:01', makerRef: 'sandbox:staff:MAKER1', payeeEligible: true });

test('payout proposal is synthetic, eligibility-checked, bounded and idempotent', () => {
  const sandbox = createQ011PayoutReviewSandbox();
  const first = sandbox.propose(request);
  const replay = sandbox.propose(request);
  assert.equal(first.proposal.state, 'TEST_AWAITING_APPROVAL');
  assert.equal(first.proposal.test_only, true);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.payoutRef, first.payoutRef);
  assert.equal(first.proposal.persisted, false);
  assert.equal(first.proposal.provider_called, false);
  assert.equal(first.proposal.disbursement_created, false);
  assert.throws(() => sandbox.propose({ ...request, amountMinor: 1801 }), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.throws(() => sandbox.propose({ ...request, idempotencyKey: 'sandbox:payout:ineligible', payeeEligible: false }), { code: 'PAYEE_INELIGIBLE' });
  assert.throws(() => sandbox.propose({ ...request, idempotencyKey: 'sandbox:payout:over-cap', amountMinor: 500001 }), { code: 'INVALID_TEST_PAYOUT' });
  assert.throws(() => sandbox.propose({ ...request, idempotencyKey: 'sandbox:payout:real-currency', currency: 'USD' }), { code: 'INVALID_TEST_PAYOUT' });
});

test('payout review requires an independent checker and is replay-safe and terminal', () => {
  const sandbox = createQ011PayoutReviewSandbox();
  const { payoutRef } = sandbox.propose(request);
  const self = sandbox.review({ payoutRef, reviewerRef: request.makerRef, decision: 'APPROVE', eventId: 'sandbox:event:payout:self' });
  assert.equal(self.accepted, false);
  assert.equal(self.code, 'SELF_REVIEW_FORBIDDEN');
  const input = { payoutRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:payout:approve' };
  const approved = sandbox.review(input);
  assert.equal(approved.accepted, true);
  assert.equal(approved.proposal.state, 'TEST_APPROVED_NO_DISBURSEMENT');
  assert.equal(approved.proposal.balance_effect_minor, 0);
  assert.equal(approved.proposal.disbursement_created, false);
  assert.equal(sandbox.review(input).duplicate, true);
  assert.throws(() => sandbox.review({ ...input, decision: 'REJECT' }), { code: 'IDEMPOTENCY_CONFLICT' });
  const later = sandbox.review({ ...input, eventId: 'sandbox:event:payout:late', reviewerRef: 'sandbox:staff:CHECKER2', decision: 'REJECT' });
  assert.equal(later.code, 'ALREADY_DECIDED');
});

test('fixed payout rehearsal reports controls but never disbursement, balance mutation, provider call, or persistence', () => {
  const result = runQ011PayoutReviewRehearsal();
  assert.equal(result.scenarioId, 'PAYOUT_DUAL_CONTROL');
  assert.equal(result.evidenceType, 'EPHEMERAL_SYNTHETIC_SANDBOX');
  assert.ok(result.checks.length >= 7);
  assert.ok(result.checks.every((item) => item.status === 'PASS'));
  assert.equal(result.metrics.simulatedDisbursements, 0);
  assert.equal(result.metrics.balanceChanges, 0);
  assert.equal(result.metrics.providerCalls, 0);
  assert.equal(result.metrics.persistedRecords, 0);
  assert.equal(result.financialMovement, false);
});
