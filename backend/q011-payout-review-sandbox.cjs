'use strict';

// Process-local payout proposal review. This rehearsal cannot create a payout,
// alter balances, persist records, or call a financial provider.
const crypto = require('node:crypto');
const fault = (message, code) => Object.assign(new Error(message), { code });

function createQ011PayoutReviewSandbox() {
  const proposals = new Map();
  const byIdempotencyKey = new Map();
  const decisionEvents = new Map();

  const view = (record) => Object.freeze({
    test_only: true,
    state: record.state,
    maker_checker_required: true,
    disbursement_created: false,
    balance_effect_minor: 0,
    provider_called: false,
    persisted: false,
  });

  function propose({ payeeRef, sourceRef, amountMinor, currency, idempotencyKey, makerRef, payeeEligible }) {
    if (!/^sandbox:payee:[A-Za-z0-9_-]{1,24}$/.test(String(payeeRef || '')) ||
        !/^sandbox:source:[A-Za-z0-9:_-]{1,64}$/.test(String(sourceRef || '')) ||
        !/^sandbox:payout:[A-Za-z0-9:_-]{1,64}$/.test(String(idempotencyKey || '')) ||
        !/^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(makerRef || '')) ||
        !Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > 500000 || currency !== 'INR') {
      throw fault('Synthetic payout proposal is invalid.', 'INVALID_TEST_PAYOUT');
    }
    if (payeeEligible !== true) throw fault('Synthetic payee eligibility was not verified.', 'PAYEE_INELIGIBLE');

    const fingerprint = JSON.stringify([payeeRef, sourceRef, amountMinor, currency, makerRef, payeeEligible]);
    const prior = byIdempotencyKey.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('Synthetic payout replay changed its request.', 'IDEMPOTENCY_CONFLICT');
      return { proposal: view(proposals.get(prior.ref)), duplicate: true, payoutRef: prior.ref };
    }

    const payoutRef = `sandbox_payout_${crypto.randomUUID()}`;
    const record = { payoutRef, payeeRef, sourceRef, amountMinor, currency, makerRef, state: 'TEST_AWAITING_APPROVAL' };
    proposals.set(payoutRef, record);
    byIdempotencyKey.set(idempotencyKey, { fingerprint, ref: payoutRef });
    return { proposal: view(record), duplicate: false, payoutRef };
  }

  function review({ payoutRef, reviewerRef, decision, eventId }) {
    if (!/^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(reviewerRef || '')) ||
        !['APPROVE', 'REJECT'].includes(decision) ||
        !/^sandbox:event:payout:[A-Za-z0-9:_-]{1,64}$/.test(String(eventId || ''))) {
      throw fault('Synthetic payout review is invalid.', 'INVALID_TEST_PAYOUT_REVIEW');
    }
    const record = proposals.get(payoutRef);
    if (!record) throw fault('Synthetic payout proposal was not found.', 'NOT_FOUND');
    if (record.makerRef === reviewerRef) return { accepted: false, duplicate: false, code: 'SELF_REVIEW_FORBIDDEN', proposal: view(record) };

    const fingerprint = JSON.stringify([payoutRef, reviewerRef, decision]);
    const priorEvent = decisionEvents.get(eventId);
    if (priorEvent) {
      if (priorEvent.fingerprint !== fingerprint) throw fault('Synthetic payout review event replay changed its decision.', 'IDEMPOTENCY_CONFLICT');
      return { accepted: false, duplicate: true, proposal: view(record) };
    }
    if (record.state !== 'TEST_AWAITING_APPROVAL') return { accepted: false, duplicate: false, code: 'ALREADY_DECIDED', proposal: view(record) };

    decisionEvents.set(eventId, { fingerprint });
    record.state = decision === 'APPROVE' ? 'TEST_APPROVED_NO_DISBURSEMENT' : 'TEST_REJECTED_NO_DISBURSEMENT';
    return { accepted: true, duplicate: false, proposal: view(record) };
  }

  return { propose, review };
}

function runQ011PayoutReviewRehearsal() {
  const sandbox = createQ011PayoutReviewSandbox();
  const input = { payeeRef: 'sandbox:payee:CREATOR1', sourceRef: 'sandbox:source:settlement:01', amountMinor: 1800,
    currency: 'INR', idempotencyKey: 'sandbox:payout:case:01', makerRef: 'sandbox:staff:MAKER1', payeeEligible: true };
  const first = sandbox.propose(input);
  const duplicate = sandbox.propose(input);
  let conflictRejected = false;
  try { sandbox.propose({ ...input, amountMinor: 1801 }); } catch (error) { conflictRejected = error.code === 'IDEMPOTENCY_CONFLICT'; }
  let ineligibleRejected = false;
  try { sandbox.propose({ ...input, idempotencyKey: 'sandbox:payout:ineligible', payeeEligible: false }); }
  catch (error) { ineligibleRejected = error.code === 'PAYEE_INELIGIBLE'; }
  const selfReview = sandbox.review({ payoutRef: first.payoutRef, reviewerRef: input.makerRef, decision: 'APPROVE', eventId: 'sandbox:event:payout:self' });
  const decisionInput = { payoutRef: first.payoutRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:payout:approved' };
  const decision = sandbox.review(decisionInput);
  const replay = sandbox.review(decisionInput);
  const terminalChange = sandbox.review({ ...decisionInput, reviewerRef: 'sandbox:staff:CHECKER2', decision: 'REJECT', eventId: 'sandbox:event:payout:late-reject' });
  const checks = [
    { id: 'payout-eligibility', status: ineligibleRejected ? 'PASS' : 'FAIL', detail: 'unverified synthetic payees cannot create a proposal' },
    { id: 'payout-idempotency', status: duplicate.duplicate && duplicate.payoutRef === first.payoutRef && conflictRejected ? 'PASS' : 'FAIL', detail: 'identical requests reuse one proposal; changed replays are rejected' },
    { id: 'payout-maker-checker', status: !selfReview.accepted && selfReview.code === 'SELF_REVIEW_FORBIDDEN' ? 'PASS' : 'FAIL', detail: 'the proposer cannot approve their own payout proposal' },
    { id: 'payout-independent-review', status: decision.accepted && decision.proposal.state === 'TEST_APPROVED_NO_DISBURSEMENT' ? 'PASS' : 'FAIL', detail: 'a distinct synthetic checker records a test review state only' },
    { id: 'payout-review-replay', status: replay.duplicate ? 'PASS' : 'FAIL', detail: 'replaying an identical review event has no second effect' },
    { id: 'payout-terminal-state', status: !terminalChange.accepted && terminalChange.code === 'ALREADY_DECIDED' ? 'PASS' : 'FAIL', detail: 'a terminal test review cannot be changed by a later decision' },
    { id: 'payout-no-financial-effect', status: !decision.proposal.disbursement_created && decision.proposal.balance_effect_minor === 0 && !decision.proposal.provider_called && !decision.proposal.persisted ? 'PASS' : 'FAIL', detail: 'no payout, balance update, provider call, or persistent record is created' },
  ];
  const passed = checks.filter((check) => check.status === 'PASS').length;
  return {
    scenarioId: 'PAYOUT_DUAL_CONTROL',
    title: 'Q-011 payout proposal dual-control rehearsal',
    summary: 'Exercises a bounded synthetic payout proposal through eligibility, idempotency, independent review, replay, and terminal-state controls. Approval is not disbursement.',
    checks,
    metrics: { proposals: 1, duplicateRequests: duplicate.duplicate ? 1 : 0, reviewState: decision.proposal.state, simulatedDisbursements: 0, balanceChanges: 0, providerCalls: 0, persistedRecords: 0 },
    control: passed === checks.length ? 'PASS - test-only payout review; no disbursement or balance effect' : 'FAIL - a synthetic payout control failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX',
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

module.exports = { createQ011PayoutReviewSandbox, runQ011PayoutReviewRehearsal };
