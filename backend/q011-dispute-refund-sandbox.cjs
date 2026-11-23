'use strict';

// Ephemeral dispute/refund authorization rehearsal. It never reads a real
// transaction, creates a refund, calls a provider, posts to a ledger, or persists.
const crypto = require('node:crypto');

const fault = (code) => Object.assign(new Error(code), { code });
const validAccount = (value) => /^sandbox:customer:[A-Z0-9_-]{1,24}$/.test(String(value || ''));
const validTenant = (value) => /^sandbox:tenant:[A-Z0-9_-]{1,24}$/.test(String(value || ''));
const validSource = (value) => /^sandbox:source:(?:shop|work|learn):[A-Z0-9_-]{1,40}$/.test(String(value || ''));
const validStaff = (value) => /^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(value || ''));
const validKey = (value) => /^sandbox:(?:dispute|refund):[A-Za-z0-9:_-]{1,64}$/.test(String(value || ''));

function createQ011DisputeRefundSandbox({ sourceFixtures = [] } = {}) {
  const sources = new Map();
  const disputes = new Map();
  const disputeKeys = new Map();
  const disputeEvents = new Map();
  const refunds = new Map();
  const refundKeys = new Map();
  const refundEvents = new Map();

  for (const fixture of sourceFixtures) {
    if (!fixture || !validSource(fixture.sourceRef) || !validAccount(fixture.ownerRef) || !validTenant(fixture.tenantRef) ||
        !Number.isSafeInteger(fixture.capturedMinor) || fixture.capturedMinor < 1 || fixture.capturedMinor > 100_000_000 ||
        !Number.isSafeInteger(fixture.refundedMinor || 0) || (fixture.refundedMinor || 0) < 0 || (fixture.refundedMinor || 0) > fixture.capturedMinor ||
        fixture.currency !== 'INR' || fixture.status !== 'TEST_CAPTURED') throw fault('INVALID_TEST_SOURCE');
    if (sources.has(fixture.sourceRef)) throw fault('DUPLICATE_TEST_SOURCE');
    sources.set(fixture.sourceRef, Object.freeze({ ...fixture, refundedMinor: fixture.refundedMinor || 0 }));
  }

  const sourceFor = (sourceRef, customerRef, tenantRef) => {
    const source = sources.get(sourceRef);
    if (!source) throw fault('TEST_SOURCE_NOT_FOUND');
    if (!validAccount(customerRef) || customerRef !== source.ownerRef) throw fault('SOURCE_OWNER_MISMATCH');
    if (!validTenant(tenantRef) || tenantRef !== source.tenantRef) throw fault('SOURCE_TENANT_MISMATCH');
    return source;
  };
  const reservedMinor = (sourceRef) => [...refunds.values()]
    .filter((refund) => refund.sourceRef === sourceRef && ['TEST_REQUESTED', 'TEST_APPROVED_NO_REFUND'].includes(refund.state))
    .reduce((sum, refund) => sum + refund.amountMinor, 0);
  const availableMinor = (source) => source.capturedMinor - source.refundedMinor - reservedMinor(source.sourceRef);

  function openDispute({ sourceRef, customerRef, tenantRef, reason, idempotencyKey }) {
    const source = sourceFor(sourceRef, customerRef, tenantRef);
    if (!['NOT_RECEIVED', 'ITEM_NOT_AS_DESCRIBED', 'DUPLICATE_CHARGE', 'SERVICE_ISSUE'].includes(reason) || !validKey(idempotencyKey) || !idempotencyKey.startsWith('sandbox:dispute:')) {
      throw fault('INVALID_TEST_DISPUTE');
    }
    const fingerprint = JSON.stringify([sourceRef, customerRef, tenantRef, reason]);
    const prior = disputeKeys.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('IDEMPOTENCY_CONFLICT');
      return { dispute: disputes.get(prior.ref), duplicate: true };
    }
    if ([...disputes.values()].some((current) => current.sourceRef === sourceRef && ['TEST_OPEN_REVIEW_HOLD', 'TEST_DISPUTE_UPHELD'].includes(current.state))) {
      throw fault('ACTIVE_DISPUTE_EXISTS');
    }
    const disputeRef = `sandbox_dispute_${crypto.randomUUID()}`;
    const dispute = Object.freeze({ disputeRef, sourceRef, customerRef, tenantRef, reason, state: 'TEST_OPEN_REVIEW_HOLD' });
    disputes.set(disputeRef, dispute);
    disputeKeys.set(idempotencyKey, { fingerprint, ref: disputeRef });
    return { dispute, duplicate: false };
  }

  function decideDispute({ disputeRef, reviewerRef, decision, eventId }) {
    const current = disputes.get(disputeRef);
    if (!current) throw fault('TEST_DISPUTE_NOT_FOUND');
    if (!validStaff(reviewerRef) || !['UPHOLD_TEST_HOLD', 'CLOSE_NO_ACTION'].includes(decision) || !/^sandbox:event:dispute:[A-Za-z0-9:_-]{1,64}$/.test(String(eventId || ''))) {
      throw fault('INVALID_TEST_DISPUTE_REVIEW');
    }
    const fingerprint = JSON.stringify([disputeRef, reviewerRef, decision]);
    const prior = disputeEvents.get(eventId);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('IDEMPOTENCY_CONFLICT');
      return { accepted: false, duplicate: true, dispute: current };
    }
    if (current.state !== 'TEST_OPEN_REVIEW_HOLD') return { accepted: false, duplicate: false, code: 'ALREADY_DECIDED', dispute: current };
    disputeEvents.set(eventId, { fingerprint });
    const next = Object.freeze({ ...current, state: decision === 'UPHOLD_TEST_HOLD' ? 'TEST_DISPUTE_UPHELD' : 'TEST_DISPUTE_CLOSED_NO_ACTION', reviewerRef });
    disputes.set(disputeRef, next);
    return { accepted: true, duplicate: false, dispute: next };
  }

  function requestRefund({ sourceRef, customerRef, tenantRef, amountMinor, currency, idempotencyKey, makerRef }) {
    const source = sourceFor(sourceRef, customerRef, tenantRef);
    if (!validKey(idempotencyKey) || !idempotencyKey.startsWith('sandbox:refund:') || !validStaff(makerRef) || currency !== source.currency ||
        !Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > source.capturedMinor) throw fault('INVALID_TEST_REFUND');
    if ([...disputes.values()].some((dispute) => dispute.sourceRef === sourceRef && ['TEST_OPEN_REVIEW_HOLD', 'TEST_DISPUTE_UPHELD'].includes(dispute.state))) throw fault('DISPUTE_HOLD');
    const fingerprint = JSON.stringify([sourceRef, customerRef, tenantRef, amountMinor, currency, makerRef]);
    const prior = refundKeys.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('IDEMPOTENCY_CONFLICT');
      return { refund: refunds.get(prior.ref), duplicate: true, remainingMinor: availableMinor(source) };
    }
    if (amountMinor > availableMinor(source)) throw fault('REFUND_CAP_EXCEEDED');
    const refundRef = `sandbox_refund_${crypto.randomUUID()}`;
    const refund = Object.freeze({ refundRef, sourceRef, customerRef, tenantRef, amountMinor, currency, makerRef, state: 'TEST_REQUESTED' });
    refunds.set(refundRef, refund);
    refundKeys.set(idempotencyKey, { fingerprint, ref: refundRef });
    return { refund, duplicate: false, remainingMinor: availableMinor(source) };
  }

  function reviewRefund({ refundRef, reviewerRef, decision, eventId }) {
    const current = refunds.get(refundRef);
    if (!current) throw fault('TEST_REFUND_NOT_FOUND');
    if (!validStaff(reviewerRef) || !['APPROVE', 'REJECT'].includes(decision) || !/^sandbox:event:refund:[A-Za-z0-9:_-]{1,64}$/.test(String(eventId || ''))) {
      throw fault('INVALID_TEST_REFUND_REVIEW');
    }
    if (current.makerRef === reviewerRef) return { accepted: false, duplicate: false, code: 'SELF_REVIEW_FORBIDDEN', refund: current };
    const fingerprint = JSON.stringify([refundRef, reviewerRef, decision]);
    const prior = refundEvents.get(eventId);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('IDEMPOTENCY_CONFLICT');
      return { accepted: false, duplicate: true, refund: current };
    }
    if (current.state !== 'TEST_REQUESTED') return { accepted: false, duplicate: false, code: 'ALREADY_DECIDED', refund: current };
    refundEvents.set(eventId, { fingerprint });
    const next = Object.freeze({ ...current, state: decision === 'APPROVE' ? 'TEST_APPROVED_NO_REFUND' : 'TEST_REJECTED_NO_REFUND', reviewerRef });
    refunds.set(refundRef, next);
    const source = sources.get(current.sourceRef);
    return { accepted: true, duplicate: false, refund: next, remainingMinor: availableMinor(source) };
  }

  return { openDispute, decideDispute, requestRefund, reviewRefund };
}

function runQ011DisputeRefundRehearsal() {
  const source = { sourceRef: 'sandbox:source:shop:ORDER01', ownerRef: 'sandbox:customer:A', tenantRef: 'sandbox:tenant:SHOP1',
    capturedMinor: 5000, refundedMinor: 500, currency: 'INR', status: 'TEST_CAPTURED' };
  const sandbox = createQ011DisputeRefundSandbox({ sourceFixtures: [source] });
  const disputeInput = { sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef,
    reason: 'ITEM_NOT_AS_DESCRIBED', idempotencyKey: 'sandbox:dispute:case-01' };
  const dispute = sandbox.openDispute(disputeInput);
  const disputeReplay = sandbox.openDispute(disputeInput);
  let crossAccountDenied = false;
  try { sandbox.openDispute({ ...disputeInput, customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:dispute:cross-account' }); }
  catch (error) { crossAccountDenied = error.code === 'SOURCE_OWNER_MISMATCH'; }
  let crossTenantDenied = false;
  try { sandbox.openDispute({ ...disputeInput, tenantRef: 'sandbox:tenant:SHOP2', idempotencyKey: 'sandbox:dispute:cross-tenant' }); }
  catch (error) { crossTenantDenied = error.code === 'SOURCE_TENANT_MISMATCH'; }
  let refundHeld = false;
  try { sandbox.requestRefund({ ...source, customerRef: source.ownerRef, tenantRef: source.tenantRef, amountMinor: 1000, idempotencyKey: 'sandbox:refund:hold', makerRef: 'sandbox:staff:MAKER1' }); }
  catch (error) { refundHeld = error.code === 'DISPUTE_HOLD'; }
  const disputeDecision = sandbox.decideDispute({ disputeRef: dispute.dispute.disputeRef, reviewerRef: 'sandbox:staff:REVIEWER1',
    decision: 'CLOSE_NO_ACTION', eventId: 'sandbox:event:dispute:close-01' });
  const refundInput = { sourceRef: source.sourceRef, customerRef: source.ownerRef, tenantRef: source.tenantRef, amountMinor: 2500,
    currency: 'INR', idempotencyKey: 'sandbox:refund:case-01', makerRef: 'sandbox:staff:MAKER1' };
  const refund = sandbox.requestRefund(refundInput);
  const replay = sandbox.requestRefund(refundInput);
  let capDenied = false;
  try { sandbox.requestRefund({ ...refundInput, amountMinor: 2501, idempotencyKey: 'sandbox:refund:over-cap' }); }
  catch (error) { capDenied = error.code === 'REFUND_CAP_EXCEEDED'; }
  const self = sandbox.reviewRefund({ refundRef: refund.refund.refundRef, reviewerRef: refundInput.makerRef, decision: 'APPROVE', eventId: 'sandbox:event:refund:self' });
  const reviewInput = { refundRef: refund.refund.refundRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:refund:approve-01' };
  const review = sandbox.reviewRefund(reviewInput);
  const reviewReplay = sandbox.reviewRefund(reviewInput);
  const checks = [
    { id: 'dispute-idempotency', status: disputeReplay.duplicate ? 'PASS' : 'FAIL', detail: 'same source and key resolve to one ephemeral dispute case' },
    { id: 'source-owner-and-tenant', status: crossAccountDenied && crossTenantDenied ? 'PASS' : 'FAIL', detail: 'dispute creation rejects another customer or tenant source scope' },
    { id: 'open-dispute-refund-hold', status: refundHeld ? 'PASS' : 'FAIL', detail: 'refund request is blocked while the source has an open review hold' },
    { id: 'dispute-terminal-review', status: disputeDecision.accepted && disputeDecision.dispute.state === 'TEST_DISPUTE_CLOSED_NO_ACTION' ? 'PASS' : 'FAIL', detail: 'independent reviewer records only a test dispute disposition' },
    { id: 'refund-source-cap-and-idempotency', status: refund.duplicate === false && replay.duplicate && capDenied ? 'PASS' : 'FAIL', detail: 'refund requests are bounded by captured less prior refunds and reserved reviews' },
    { id: 'refund-maker-checker', status: !self.accepted && self.code === 'SELF_REVIEW_FORBIDDEN' && review.accepted ? 'PASS' : 'FAIL', detail: 'maker cannot approve; distinct checker can record review' },
    { id: 'refund-review-replay-and-no-effect', status: reviewReplay.duplicate && review.refund.state === 'TEST_APPROVED_NO_REFUND' ? 'PASS' : 'FAIL', detail: 'review replay is idempotent and approval creates no refund, posting, payout, or provider call' },
  ];
  const passed = checks.filter((check) => check.status === 'PASS').length;
  return { scenarioId: 'DISPUTE_REFUND_REVIEW', title: 'Q-011 dispute and refund review rehearsal',
    summary: 'Uses one synthetic captured source to rehearse account/tenant scoping, open-dispute holds, refund caps, idempotency and independent review. No real dispute, refund or ledger event is created.',
    checks, metrics: { checks: checks.length, passed, failed: checks.length - passed, disputes: 1, refundRequests: 1, actualRefunds: 0, ledgerPostings: 0, providerCalls: 0, persistedRecords: 0 },
    control: passed === checks.length ? 'PASS - synthetic dispute/refund review only; no financial effect' : 'FAIL - one or more synthetic dispute/refund controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX', productionEvidence: false, persisted: false, providerCalls: 0, financialMovement: false };
}

module.exports = { createQ011DisputeRefundSandbox, runQ011DisputeRefundRehearsal };
