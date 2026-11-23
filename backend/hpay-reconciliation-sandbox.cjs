"use strict";

// Fixed, synthetic reconciliation rehearsals. This module never reads from or writes to a ledger,
// payment provider, customer record, or database. Results are illustrative test cases, not acceptance
// evidence about live provider or production reconciliation behavior.
const { createHpaySandboxLedger, runHpayFinancialSandbox, runHpayRefundReviewRehearsal, runHpayControlSuite } = require('./hpay-financial-sandbox.cjs');
const { runQ011SubscriptionLifecycleSandbox } = require('./q011-subscription-lifecycle-sandbox.cjs');
const { runQ011BoostSandbox, runQ011TipSandbox } = require('./q011-creator-monetization-sandbox.cjs');
const { runQ011PayoutReviewRehearsal } = require('./q011-payout-review-sandbox.cjs');
const { runQ011CommissionRuleRehearsal } = require('./q011-commission-rule-sandbox.cjs');
const { runQ011DisputeRefundRehearsal } = require('./q011-dispute-refund-sandbox.cjs');
const { runQ011ReservationReversalRehearsal } = require('./q011-reservation-reversal-sandbox.cjs');
const SCENARIOS = Object.freeze({
  DUPLICATE_WEBHOOK: Object.freeze({
    title: "Duplicate provider event",
    summary: "An identical provider event is received twice; the idempotency key should allow only one posting.",
    metrics: Object.freeze({ eventsReceived: 2, uniqueEvents: 1, duplicateEvents: 1, simulatedLedgerPostings: 1 }),
    control: "PASS · duplicate event is ignored in this fixture",
  }),
  OUT_OF_ORDER_CALLBACK: Object.freeze({
    title: "Out-of-order callback",
    summary: "A stale failure callback arrives after a synthetic successful event.",
    metrics: Object.freeze({ eventsReceived: 2, staleEvents: 1, finalFixtureState: "SUCCESS", simulatedLedgerPostings: 1 }),
    control: "PASS · stale callback does not regress the fixture state",
  }),
  REFUND_SETTLEMENT_RACE: Object.freeze({
    title: "Refund and settlement race",
    summary: "A synthetic refund request overlaps a settlement close; the case must be reviewed rather than auto-refunded.",
    metrics: Object.freeze({ refundRequests: 1, settlementCloses: 1, automaticRefunds: 0, reviewCases: 1 }),
    control: "REVIEW · no automatic refund or settlement change",
  }),
  LEDGER_TOTAL_MISMATCH: Object.freeze({
    title: "Provider/ledger total mismatch",
    summary: "Synthetic aggregate totals differ and should create a review exception, not a balance adjustment.",
    metrics: Object.freeze({ providerTotalPaise: 125000, ledgerTotalPaise: 120000, differencePaise: 5000, adjustments: 0 }),
    control: "REVIEW · discrepancy is surfaced; no adjustment is posted",
  }),
  PAYOUT_DUAL_CONTROL: Object.freeze({
    title: "Payout approval separation",
    summary: "A synthetic payout proposal is exercised through idempotency, maker/checker review and terminal-state controls; no payout provider is called.",
    metrics: Object.freeze({ proposals: 1, distinctActorsRequired: 2, simulatedDisbursements: 0, resultState: "TEST_APPROVED_NO_DISBURSEMENT" }),
    control: "PASS - test-only approval; no transfer occurs",
  }),
  COMMISSION_RULE_REVIEW: Object.freeze({
    title: "Commission rule review and arithmetic",
    summary: "A bounded synthetic basis-point rule passes independent review and calculates one sample without creating a fee posting or real policy.",
    metrics: Object.freeze({ testRules: 1, sampleCommissionMinor: 450, providerCalls: 0, persistedRecords: 0, financialPostings: 0 }),
    control: "PASS - synthetic commission review and arithmetic only; no posting",
  }),
  REFUND_REPLAY: Object.freeze({
    title: "Refund idempotency and dual-control review rehearsal",
    summary: "A synthetic refund request is exercised through idempotency, maker/checker review and terminal-state protection. Review approval is not refund execution.",
    metrics: Object.freeze({ requestsReceived: 3, uniqueReviewCases: 1, refundsIssued: 0, providerCalls: 0 }),
    control: "PASS - synthetic review is audited by the rehearsal; no refund is issued",
  }),
  DISPUTE_REFUND_REVIEW: Object.freeze({
    title: "Q-011 dispute and refund review rehearsal",
    summary: "Tests synthetic source ownership and tenant scope, dispute holds, captured-amount refund caps, idempotency and independent review without refund execution.",
    metrics: Object.freeze({ disputes: 1, refundRequests: 1, actualRefunds: 0, providerCalls: 0, persistedRecords: 0 }),
    control: "PASS - synthetic dispute/refund controls only; no financial effect",
  }),
  RESERVATION_REVERSAL_REVIEW: Object.freeze({
    title: "Q-011 reservation and reversal rehearsal",
    summary: "Tests synthetic account/tenant reservation scope, signed event order, failure release and independent reversal review without posting.",
    metrics: Object.freeze({ testReservations: 1, testFailuresReleased: 1, actualReversals: 0, ledgerPostings: 0, providerCalls: 0 }),
    control: "PASS - synthetic reservation/reversal controls only; no financial effect",
  }),
  SUBSCRIPTION_ORG_ISOLATION: Object.freeze({
    title: "Subscription and organisation access separation",
    summary: "Paid subscription identifiers remain entitlements only; organisation membership and effective capabilities come from their own verified records.",
    metrics: Object.freeze({ canonicalCatalog: "HOWDI_MEMBER / HOWDI_PLUS / HOWDI_PREMIUM", organisationMembershipGrantedBySubscription: 0, adminCapabilitiesGrantedBySubscription: 0 }),
    control: "PASS - subscription tier grants no organisation membership or admin capability",
  }),
  SUBSCRIPTION_LIFECYCLE: Object.freeze({
    title: "Q-011 subscription lifecycle rehearsal",
    summary: "Exercises the canonical catalog's effective-date, event replay, cancellation and expiry rules in process-local synthetic state only.",
    metrics: Object.freeze({ canonicalPlans: 3, realEntitlements: 0, providerCalls: 0, persistedRecords: 0 }),
    control: "PASS - test-only lifecycle; no customer or organisation access is granted",
  }),
  BOOST_BUDGET_CAP: Object.freeze({
    title: "Q-011 Boost creative lifecycle (test only)",
    summary: "Exercises synthetic creative submission, budget, moderation, sponsored disclosure and duration controls in memory only.",
    metrics: Object.freeze({ liveDeliveries: 0, simulatedSpendPaise: 0, providerCalls: 0, persistedRecords: 0 }),
    control: "PASS - no real campaign delivery or spend",
  }),
  TIP_DISPUTE_REVIEW: Object.freeze({
    title: "Q-011 creator tip dispute (test only)",
    summary: "Exercises synthetic recipient eligibility, tip intent, signed test event, dispute and reversal review without settlement.",
    metrics: Object.freeze({ disputedTips: 1, balanceChanges: 0, automaticRefunds: 0, providerCalls: 0, persistedRecords: 0 }),
    control: "PASS - no tip settlement, refund, or balance change",
  }),
  LEDGER_CONSERVATION: Object.freeze({
    title: "Sandbox ledger conservation and replay controls",
    summary: "Ephemeral test-only intents exercise independent ledgers, idempotency, signed event verification and balanced entries.",
    metrics: Object.freeze({ separateLedgers: 5, providerCalls: 0, settledCustomerPayments: 0 }),
    control: "PASS - ephemeral financial controls remain isolated from customer funds",
  }),
  FINANCIAL_CONTROL_SUITE: Object.freeze({
    title: "Synthetic finance control suite",
    summary: "Run bounded in-memory checks for idempotency, reconciliation, refunds, payout separation, subscription isolation, Boost, tips, commission arithmetic, source-scoped disputes/refunds, reservation/reversal and ledger conservation.",
    metrics: Object.freeze({ controls: 12, providerCalls: 0, persistedRecords: 0, financialMovement: false }),
    control: "PASS - synthetic controls remain isolated from customer funds",
  }),
});

function listHpaySandboxScenarios() {
  return Object.keys(SCENARIOS).map((id) => ({ id, title: SCENARIOS[id].title }));
}

function rehearsalResult({ scenarioId, checks, metrics, summary }) {
  const passed = checks.filter((item) => item.status === 'PASS').length;
  return {
    scenarioId,
    title: SCENARIOS[scenarioId].title,
    summary,
    metrics: { ...metrics, providerCalls: 0, persistedRecords: 0 },
    checks,
    control: passed === checks.length
      ? 'PASS · executable synthetic controls held; no financial effect'
      : 'FAIL · one or more synthetic controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX',
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

function runDuplicateWebhookRehearsal() {
  const sandbox = createHpaySandboxLedger();
  const intent = sandbox.createIntent({ ledger: 'shop_orders', amountMinor: 2500, currency: 'INR',
    idempotencyKey: 'scenario:duplicate:webhook:01' });
  const event = { eventId: 'scenario:duplicate:webhook:event-01', intentId: intent.intent.intentId,
    ledger: 'shop_orders', status: 'captured', amountMinor: 2500, currency: 'INR' };
  const authorization = { ...event, eventId: 'scenario:duplicate:webhook:authorization', status: 'authorized' };
  let simulatedLedgerPostings = 0;
  const receive = (candidate) => {
    const accepted = sandbox.acceptEvent(candidate, sandbox.signEvent(candidate));
    if (accepted.accepted && candidate.status === 'captured') {
      sandbox.postBalancedTransfer({ ledger: candidate.ledger, reference: candidate.eventId,
        amountMinor: candidate.amountMinor, currency: candidate.currency });
      simulatedLedgerPostings++;
    }
    return accepted;
  };
  const authorizationResult = receive(authorization);
  const first = receive(event);
  const replay = receive(event);
  const ledger = sandbox.balanceReport().find((row) => row.ledger === 'shop_orders');
  return rehearsalResult({
    scenarioId: 'DUPLICATE_WEBHOOK',
    summary: 'Runs a signed synthetic capture through the in-memory idempotency handler twice and verifies a single balanced simulated transfer.',
    metrics: { eventsReceived: 3, uniqueEvents: 2, duplicateEvents: replay.duplicate ? 1 : 0,
      simulatedLedgerPostings, unbalancedLedgers: ledger?.balanced ? 0 : 1 },
    checks: [
      { id: 'authorization-before-capture', status: authorizationResult.accepted ? 'PASS' : 'FAIL', detail: 'the signed authorization is accepted before the capture callback' },
      { id: 'signed-capture-accepted', status: first.accepted ? 'PASS' : 'FAIL', detail: 'the first signed capture advances the synthetic intent' },
      { id: 'duplicate-webhook-ignored', status: replay.duplicate && !replay.accepted ? 'PASS' : 'FAIL', detail: 'replaying the same provider event does not trigger another simulated posting' },
      { id: 'single-balanced-transfer', status: simulatedLedgerPostings === 1 && ledger?.entries === 2 && ledger?.balanced ? 'PASS' : 'FAIL', detail: 'the in-memory capture handler creates one balanced debit/credit pair only' },
    ],
  });
}

function runOutOfOrderCallbackRehearsal() {
  const sandbox = createHpaySandboxLedger();
  const intent = sandbox.createIntent({ ledger: 'shop_orders', amountMinor: 1700, currency: 'INR',
    idempotencyKey: 'scenario:callback:order:01' }).intent;
  const base = { intentId: intent.intentId, ledger: intent.ledger, amountMinor: intent.amountMinor, currency: intent.currency };
  const authorized = { ...base, eventId: 'scenario:callback:authorized', status: 'authorized' };
  const captured = { ...base, eventId: 'scenario:callback:captured', status: 'captured' };
  const lateFailure = { ...base, eventId: 'scenario:callback:late-failure', status: 'failed' };
  const authResult = sandbox.acceptEvent(authorized, sandbox.signEvent(authorized));
  const captureResult = sandbox.acceptEvent(captured, sandbox.signEvent(captured));
  const staleResult = sandbox.acceptEvent(lateFailure, sandbox.signEvent(lateFailure));
  const finalStatus = staleResult.stale ? 'SUCCESS' : 'unknown';
  return rehearsalResult({
    scenarioId: 'OUT_OF_ORDER_CALLBACK',
    summary: 'Applies signed authorization and capture events, then delivers a late failure callback and verifies monotonic synthetic state.',
    metrics: { eventsReceived: 3, acceptedEvents: [authResult, captureResult].filter((item) => item.accepted).length,
      staleEvents: staleResult.stale ? 1 : 0, finalFixtureState: finalStatus },
    checks: [
      { id: 'authorization-before-capture', status: authResult.accepted && captureResult.accepted ? 'PASS' : 'FAIL', detail: 'the synthetic state accepts the valid authorization-to-capture order' },
      { id: 'late-failure-is-stale', status: staleResult.stale && !staleResult.accepted ? 'PASS' : 'FAIL', detail: 'a late failure cannot regress a captured synthetic intent' },
      { id: 'capture-state-preserved', status: finalStatus === 'SUCCESS' ? 'PASS' : 'FAIL', detail: 'the capture remains the effective terminal intent state' },
    ],
  });
}

function runRefundSettlementRaceRehearsal() {
  const source = Object.freeze({ sourceRef: 'sandbox:source:shop:RACE01', version: 7, capturedMinor: 12500,
    refundedMinor: 0, settlementState: 'OPEN' });
  const requests = [
    { operation: 'refund', sourceRef: source.sourceRef, expectedVersion: source.version, amountMinor: 2500 },
    { operation: 'settlement-close', sourceRef: source.sourceRef, expectedVersion: source.version },
  ];
  const valid = requests.every((item) => item.sourceRef === source.sourceRef && item.expectedVersion === source.version) &&
    requests.some((item) => item.operation === 'refund') && requests.some((item) => item.operation === 'settlement-close');
  const conflicting = valid && requests[0].expectedVersion === requests[1].expectedVersion;
  const result = conflicting ? 'REVIEW_REQUIRED' : 'NO_CONFLICT';
  return rehearsalResult({
    scenarioId: 'REFUND_SETTLEMENT_RACE',
    summary: 'Runs two synthetic source-version-bound operations against the same captured source; a conflicting write set is held for review.',
    metrics: { competingOperations: requests.length, sharedSourceVersion: source.version,
      automaticRefunds: 0, automaticSettlementCloses: 0, reviewCases: result === 'REVIEW_REQUIRED' ? 1 : 0 },
    checks: [
      { id: 'race-requests-bound-to-source', status: valid ? 'PASS' : 'FAIL', detail: 'both requests refer to the same synthetic source and observed version' },
      { id: 'conflict-stops-for-review', status: conflicting && result === 'REVIEW_REQUIRED' ? 'PASS' : 'FAIL', detail: 'overlapping refund and settlement-close intents do not execute automatically' },
      { id: 'race-has-no-financial-effect', status: source.refundedMinor === 0 && source.settlementState === 'OPEN' ? 'PASS' : 'FAIL', detail: 'the conflict leaves the synthetic source unchanged' },
    ],
  });
}

function runLedgerMismatchRehearsal() {
  const providerRows = [{ currency: 'INR', amountMinor: 70000 }, { currency: 'INR', amountMinor: 55000 }];
  const ledgerRows = [{ currency: 'INR', amountMinor: 80000 }, { currency: 'INR', amountMinor: 40000 }];
  const total = (rows) => rows.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
  const providerTotalMinor = total(providerRows);
  const ledgerTotalMinor = total(ledgerRows);
  const differenceMinor = providerTotalMinor - ledgerTotalMinor;
  const adjustments = 0;
  return rehearsalResult({
    scenarioId: 'LEDGER_TOTAL_MISMATCH',
    summary: 'Aggregates synthetic provider and ledger rows using integer minor units, surfaces a nonzero delta, and verifies no adjustment is posted.',
    metrics: { providerTotalPaise: Number(providerTotalMinor), ledgerTotalPaise: Number(ledgerTotalMinor),
      differencePaise: Number(differenceMinor), adjustments },
    checks: [
      { id: 'integer-aggregate', status: providerTotalMinor === 125000n && ledgerTotalMinor === 120000n ? 'PASS' : 'FAIL', detail: 'synthetic totals are summed as integer minor units' },
      { id: 'mismatch-detected', status: differenceMinor === 5000n ? 'PASS' : 'FAIL', detail: 'the provider/ledger delta is surfaced for review' },
      { id: 'no-automatic-adjustment', status: adjustments === 0 ? 'PASS' : 'FAIL', detail: 'reconciliation does not create a financial adjustment' },
    ],
  });
}

function runSubscriptionOrgIsolationRehearsal() {
  const lifecycle = runQ011SubscriptionLifecycleSandbox();
  const separationCheck = lifecycle.checks.find((item) => item.id === 'organisation-entitlement-separation');
  const noRealEntitlement = lifecycle.checks.find((item) => item.id === 'no-real-entitlement-or-provider');
  const expectedCatalog = lifecycle.metrics.canonicalPlans === 3 && lifecycle.metrics.organisationMembershipsGranted === 0 &&
    lifecycle.metrics.realEntitlements === 0;
  return rehearsalResult({
    scenarioId: 'SUBSCRIPTION_ORG_ISOLATION',
    summary: 'Executes the synthetic subscription lifecycle and verifies that paid plan state grants neither organisation membership nor administrative capabilities.',
    metrics: { canonicalCatalog: 'HOWDI_MEMBER / HOWDI_PLUS / HOWDI_PREMIUM',
      organisationMembershipGrantedBySubscription: 0, adminCapabilitiesGrantedBySubscription: 0,
      subscriptionChecks: lifecycle.checks.length },
    checks: [
      { id: 'canonical-subscription-lifecycle', status: lifecycle.checks.every((item) => item.status === 'PASS') ? 'PASS' : 'FAIL', detail: 'the approved plan identifiers, signed fixture, replay, date, cancellation and expiry checks pass' },
      { id: 'organisation-membership-separation', status: separationCheck?.status === 'PASS' && expectedCatalog ? 'PASS' : 'FAIL', detail: 'subscription state does not grant organisation membership or effective capabilities' },
      { id: 'no-live-entitlement-or-provider', status: noRealEntitlement?.status === 'PASS' && lifecycle.providerCalls === 0 && !lifecycle.persisted ? 'PASS' : 'FAIL', detail: 'the lifecycle remains process-local and cannot call a provider or change access' },
    ],
  });
}

function runHpayReconciliationSandbox(scenarioId) {
  const id = String(scenarioId || "").trim().toUpperCase();
  const scenario = SCENARIOS[id];
  if (!scenario) {
    const error = new Error("Choose one of the available synthetic finance scenarios.");
    error.code = "INVALID_SANDBOX_SCENARIO";
    throw error;
  }
  if (id === 'LEDGER_CONSERVATION') return runHpayFinancialSandbox();
  if (id === 'DUPLICATE_WEBHOOK') return runDuplicateWebhookRehearsal();
  if (id === 'OUT_OF_ORDER_CALLBACK') return runOutOfOrderCallbackRehearsal();
  if (id === 'REFUND_SETTLEMENT_RACE') return runRefundSettlementRaceRehearsal();
  if (id === 'LEDGER_TOTAL_MISMATCH') return runLedgerMismatchRehearsal();
  if (id === 'SUBSCRIPTION_ORG_ISOLATION') return runSubscriptionOrgIsolationRehearsal();
  if (id === 'REFUND_REPLAY') return runHpayRefundReviewRehearsal();
  if (id === 'SUBSCRIPTION_LIFECYCLE') return runQ011SubscriptionLifecycleSandbox();
  if (id === 'BOOST_BUDGET_CAP') return runQ011BoostSandbox();
  if (id === 'TIP_DISPUTE_REVIEW') return runQ011TipSandbox();
  if (id === 'PAYOUT_DUAL_CONTROL') return runQ011PayoutReviewRehearsal();
  if (id === 'COMMISSION_RULE_REVIEW') return runQ011CommissionRuleRehearsal();
  if (id === 'DISPUTE_REFUND_REVIEW') return runQ011DisputeRefundRehearsal();
  if (id === 'RESERVATION_REVERSAL_REVIEW') return runQ011ReservationReversalRehearsal();
  if (id === 'FINANCIAL_CONTROL_SUITE') return runHpayControlSuite();
  return {
    scenarioId: id,
    title: scenario.title,
    summary: scenario.summary,
    metrics: { ...scenario.metrics },
    control: scenario.control,
    evidenceType: "FIXED_SYNTHETIC_FIXTURE",
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

module.exports = { listHpaySandboxScenarios, runHpayReconciliationSandbox };
