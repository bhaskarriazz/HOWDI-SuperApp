'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createQ011DisputeRefundSandbox, runQ011DisputeRefundRehearsal } = require('../q011-dispute-refund-sandbox.cjs');

const source = { sourceRef: 'sandbox:source:shop:O1', ownerRef: 'sandbox:customer:A', tenantRef: 'sandbox:tenant:S1', capturedMinor: 3000,
  refundedMinor: 100, currency: 'INR', status: 'TEST_CAPTURED' };

test('synthetic fixture must be internally consistent and source-bound', () => {
  assert.throws(() => createQ011DisputeRefundSandbox({ sourceFixtures: [{ ...source, refundedMinor: 3001 }] }), { code: 'INVALID_TEST_SOURCE' });
  assert.throws(() => createQ011DisputeRefundSandbox({ sourceFixtures: [{ ...source, status: 'PAID' }] }), { code: 'INVALID_TEST_SOURCE' });
  assert.throws(() => createQ011DisputeRefundSandbox({ sourceFixtures: [source, source] }), { code: 'DUPLICATE_TEST_SOURCE' });
});

test('disputes are owner and tenant scoped, idempotent, single-open and independently terminal', () => {
  const h = createQ011DisputeRefundSandbox({ sourceFixtures: [source] });
  const input = { sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef, reason: 'NOT_RECEIVED', idempotencyKey: 'sandbox:dispute:d1' };
  const first = h.openDispute(input);
  assert.equal(h.openDispute(input).duplicate, true);
  assert.throws(() => h.openDispute({ ...input, reason: 'SERVICE_ISSUE', idempotencyKey: 'sandbox:dispute:d1-second' }), { code: 'ACTIVE_DISPUTE_EXISTS' });
  assert.throws(() => h.openDispute({ ...input, customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:dispute:d2' }), { code: 'SOURCE_OWNER_MISMATCH' });
  assert.throws(() => h.openDispute({ ...input, tenantRef: 'sandbox:tenant:S2', idempotencyKey: 'sandbox:dispute:d3' }), { code: 'SOURCE_TENANT_MISMATCH' });
  const decision = h.decideDispute({ disputeRef: first.dispute.disputeRef, reviewerRef: 'sandbox:staff:R1', decision: 'UPHOLD_TEST_HOLD', eventId: 'sandbox:event:dispute:e1' });
  assert.equal(decision.dispute.state, 'TEST_DISPUTE_UPHELD');
  assert.throws(() => h.requestRefund({ sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef, amountMinor: 500,
    currency: 'INR', idempotencyKey: 'sandbox:refund:upheld-hold', makerRef: 'sandbox:staff:M1' }), { code: 'DISPUTE_HOLD' });
  assert.throws(() => h.openDispute({ ...input, idempotencyKey: 'sandbox:dispute:held-second' }), { code: 'ACTIVE_DISPUTE_EXISTS' });
  assert.equal(h.decideDispute({ disputeRef: first.dispute.disputeRef, reviewerRef: 'sandbox:staff:R2', decision: 'CLOSE_NO_ACTION', eventId: 'sandbox:event:dispute:e2' }).code, 'ALREADY_DECIDED');
});

test('open dispute freezes refund reviews and a mismatched or closed dispute cannot be replayed as open', () => {
  const h = createQ011DisputeRefundSandbox({ sourceFixtures: [source] });
  const dispute = h.openDispute({ sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef, reason: 'SERVICE_ISSUE', idempotencyKey: 'sandbox:dispute:d4' });
  const refund = { sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef, amountMinor: 300,
    currency: 'INR', idempotencyKey: 'sandbox:refund:r1', makerRef: 'sandbox:staff:M1' };
  assert.throws(() => h.requestRefund(refund), { code: 'DISPUTE_HOLD' });
  h.decideDispute({ disputeRef: dispute.dispute.disputeRef, reviewerRef: 'sandbox:staff:R1', decision: 'CLOSE_NO_ACTION', eventId: 'sandbox:event:dispute:e3' });
  assert.equal(h.requestRefund(refund).refund.state, 'TEST_REQUESTED');
});

test('refund requests enforce captured-minus-prior-and-open-review cap, idempotency and maker checker', () => {
  const h = createQ011DisputeRefundSandbox({ sourceFixtures: [source] });
  const input = { sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef, amountMinor: 1500, currency: 'INR',
    idempotencyKey: 'sandbox:refund:r2', makerRef: 'sandbox:staff:M1' };
  const first = h.requestRefund(input);
  assert.equal(first.remainingMinor, 1400);
  assert.equal(h.requestRefund(input).duplicate, true);
  assert.throws(() => h.requestRefund({ ...input, amountMinor: 1501, idempotencyKey: 'sandbox:refund:r3' }), { code: 'REFUND_CAP_EXCEEDED' });
  assert.equal(h.reviewRefund({ refundRef: first.refund.refundRef, reviewerRef: input.makerRef, decision: 'APPROVE', eventId: 'sandbox:event:refund:e1' }).code, 'SELF_REVIEW_FORBIDDEN');
  const review = h.reviewRefund({ refundRef: first.refund.refundRef, reviewerRef: 'sandbox:staff:C1', decision: 'APPROVE', eventId: 'sandbox:event:refund:e2' });
  assert.equal(review.refund.state, 'TEST_APPROVED_NO_REFUND');
  assert.equal(review.remainingMinor, 1400, 'approval reserves review capacity but does not issue a refund');
  assert.equal(h.reviewRefund({ refundRef: first.refund.refundRef, reviewerRef: 'sandbox:staff:C1', decision: 'APPROVE', eventId: 'sandbox:event:refund:e2' }).duplicate, true);
});

test('rehearsal reports source/tenant controls and explicitly zero financial effects', () => {
  const result = runQ011DisputeRefundRehearsal();
  assert.equal(result.metrics.checks, 7);
  assert.equal(result.metrics.passed, 7);
  assert.equal(result.metrics.actualRefunds, 0);
  assert.equal(result.metrics.ledgerPostings, 0);
  assert.equal(result.providerCalls, 0);
  assert.equal(result.persisted, false);
  assert.equal(result.financialMovement, false);
});
