"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { listHpaySandboxScenarios, runHpayReconciliationSandbox } = require("../hpay-reconciliation-sandbox.cjs");
const policy = require("../admin-route-policy.cjs");

test("preset HPay reconciliation scenarios use synthetic fixtures and have no financial side effects", () => {
  const scenarios = listHpaySandboxScenarios();
  assert.deepEqual(scenarios.map((x) => x.id), [
    "DUPLICATE_WEBHOOK", "OUT_OF_ORDER_CALLBACK", "REFUND_SETTLEMENT_RACE", "LEDGER_TOTAL_MISMATCH",
    "PAYOUT_DUAL_CONTROL", "COMMISSION_RULE_REVIEW", "REFUND_REPLAY", "DISPUTE_REFUND_REVIEW", "RESERVATION_REVERSAL_REVIEW", "SUBSCRIPTION_ORG_ISOLATION", "SUBSCRIPTION_LIFECYCLE", "BOOST_BUDGET_CAP", "TIP_DISPUTE_REVIEW", "LEDGER_CONSERVATION", "FINANCIAL_CONTROL_SUITE",
  ]);
  for (const scenario of scenarios) {
    const result = runHpayReconciliationSandbox(scenario.id);
    assert.equal(result.evidenceType, ["DUPLICATE_WEBHOOK", "OUT_OF_ORDER_CALLBACK", "REFUND_SETTLEMENT_RACE", "LEDGER_TOTAL_MISMATCH", "PAYOUT_DUAL_CONTROL", "COMMISSION_RULE_REVIEW", "REFUND_REPLAY", "DISPUTE_REFUND_REVIEW", "RESERVATION_REVERSAL_REVIEW", "SUBSCRIPTION_ORG_ISOLATION", "SUBSCRIPTION_LIFECYCLE", "BOOST_BUDGET_CAP", "TIP_DISPUTE_REVIEW", "LEDGER_CONSERVATION", "FINANCIAL_CONTROL_SUITE"].includes(scenario.id) ? "EPHEMERAL_SYNTHETIC_SANDBOX" : "FIXED_SYNTHETIC_FIXTURE");
    assert.equal(result.productionEvidence, false);
    assert.equal(result.persisted, false);
    assert.equal(result.providerCalls, 0);
    assert.equal(result.financialMovement, false);
    assert.ok(result.metrics && Object.values(result.metrics).length > 0);
  }
});

test("finance control suite executes every bounded control and reports only synthetic non-persistent evidence", () => {
  const result = runHpayReconciliationSandbox("FINANCIAL_CONTROL_SUITE");
  assert.equal(result.metrics.controls, 12);
  assert.equal(result.metrics.passed, 12);
  assert.equal(result.metrics.failed, 0);
  assert.equal(result.checks.length, 12);
  assert.ok(result.checks.every((item) => item.status === "PASS"));
  assert.ok(result.checks.some((item) => item.id === "commission-arithmetic"));
  assert.ok(result.checks.some((item) => item.id === "subscription-org-separation"));
  assert.equal(result.providerCalls, 0);
  assert.equal(result.persisted, false);
  assert.equal(result.financialMovement, false);
  assert.equal(result.productionEvidence, false);
  assert.equal(result.metrics.refundSettlementConflictsHeld, 1);
  assert.equal(result.metrics.automaticRefunds, 0);
  assert.equal(result.metrics.automaticSettlementCloses, 0);
  assert.equal(result.metrics.reconciliationDifferenceMinor, 5000);
  assert.equal(result.metrics.reconciliationAdjustments, 0);
  assert.ok(result.checks.some((item) => item.id === 'refund-settlement-race' && item.status === 'PASS'));
  assert.ok(result.checks.some((item) => item.id === 'reconciliation-mismatch' && item.status === 'PASS'));
});

test("preset cases expose duplicate, ordering, refund-race and mismatch controls", () => {
  const duplicate = runHpayReconciliationSandbox("duplicate_webhook");
  assert.equal(duplicate.metrics.simulatedLedgerPostings, 1);
  assert.equal(duplicate.metrics.duplicateEvents, 1);
  assert.equal(duplicate.checks.length, 4);
  assert.ok(duplicate.checks.every((check) => check.status === "PASS"));
  assert.equal(duplicate.evidenceType, "EPHEMERAL_SYNTHETIC_SANDBOX");
  const ordered = runHpayReconciliationSandbox("OUT_OF_ORDER_CALLBACK");
  assert.equal(ordered.metrics.finalFixtureState, "SUCCESS");
  assert.equal(ordered.metrics.staleEvents, 1);
  assert.equal(ordered.checks.length, 3);
  assert.ok(ordered.checks.every((check) => check.status === "PASS"));
  const race = runHpayReconciliationSandbox("REFUND_SETTLEMENT_RACE");
  assert.equal(race.metrics.automaticRefunds, 0);
  assert.equal(race.metrics.reviewCases, 1);
  assert.equal(race.metrics.automaticSettlementCloses, 0);
  assert.ok(race.checks.every((check) => check.status === "PASS"));
  const mismatch = runHpayReconciliationSandbox("LEDGER_TOTAL_MISMATCH");
  assert.equal(mismatch.metrics.differencePaise, 5000);
  assert.equal(mismatch.metrics.adjustments, 0);
  assert.ok(mismatch.checks.every((check) => check.status === "PASS"));
  const payout = runHpayReconciliationSandbox("PAYOUT_DUAL_CONTROL");
  assert.equal(payout.metrics.simulatedDisbursements, 0);
  assert.equal(payout.checks.length, 7);
  assert.ok(payout.checks.every((check) => check.status === "PASS"));
  assert.equal(payout.metrics.reviewState, "TEST_APPROVED_NO_DISBURSEMENT");
  assert.equal(payout.evidenceType, "EPHEMERAL_SYNTHETIC_SANDBOX");
  const commission = runHpayReconciliationSandbox("COMMISSION_RULE_REVIEW");
  assert.equal(commission.metrics.sampleCommissionMinor, 450);
  assert.equal(commission.metrics.financialPostings, 0);
  assert.equal(commission.checks.length, 6);
  assert.ok(commission.checks.every((check) => check.status === "PASS"));
  const disputeRefund = runHpayReconciliationSandbox("DISPUTE_REFUND_REVIEW");
  assert.equal(disputeRefund.metrics.actualRefunds, 0);
  assert.equal(disputeRefund.metrics.ledgerPostings, 0);
  assert.equal(disputeRefund.checks.length, 7);
  assert.ok(disputeRefund.checks.every((check) => check.status === "PASS"));
  const reservation = runHpayReconciliationSandbox("RESERVATION_REVERSAL_REVIEW");
  assert.equal(reservation.metrics.actualReversals, 0);
  assert.equal(reservation.metrics.ledgerPostings, 0);
  assert.equal(reservation.checks.length, 7);
  assert.ok(reservation.checks.every((check) => check.status === "PASS"));
  const refund = runHpayReconciliationSandbox("REFUND_REPLAY");
  assert.equal(refund.metrics.uniqueReviewCases, 1);
  assert.equal(refund.metrics.refundsIssued, 0);
  assert.equal(refund.checks.length, 7);
  assert.ok(refund.checks.every((check) => check.status === "PASS"));
  assert.equal(refund.metrics.reviewState, "REVIEW_APPROVED_NO_EFFECT");
  assert.equal(refund.evidenceType, "EPHEMERAL_SYNTHETIC_SANDBOX");
  const subscription = runHpayReconciliationSandbox("SUBSCRIPTION_LIFECYCLE");
  assert.equal(subscription.checks.length, 9);
  assert.ok(subscription.checks.every((check) => check.status === "PASS"));
  assert.equal(subscription.metrics.realEntitlements, 0);
  assert.equal(subscription.metrics.organisationMembershipsGranted, 0);
  assert.equal(subscription.metrics.providerCalls, 0);
  const subscriptionIsolation = runHpayReconciliationSandbox("SUBSCRIPTION_ORG_ISOLATION");
  assert.equal(subscriptionIsolation.metrics.canonicalCatalog, "HOWDI_MEMBER / HOWDI_PLUS / HOWDI_PREMIUM");
  assert.equal(subscriptionIsolation.metrics.organisationMembershipGrantedBySubscription, 0);
  assert.equal(subscriptionIsolation.metrics.adminCapabilitiesGrantedBySubscription, 0);
  assert.equal(subscriptionIsolation.checks.length, 3);
  assert.ok(subscriptionIsolation.checks.every((check) => check.status === "PASS"));
  assert.equal(subscriptionIsolation.evidenceType, "EPHEMERAL_SYNTHETIC_SANDBOX");
  const boost = runHpayReconciliationSandbox("BOOST_BUDGET_CAP");
  assert.ok(boost.checks.every((check) => check.status === "PASS"));
  assert.equal(boost.metrics.liveDeliveries, 0);
  assert.equal(boost.metrics.simulatedSpendPaise, 0);
  const tip = runHpayReconciliationSandbox("TIP_DISPUTE_REVIEW");
  assert.ok(tip.checks.every((check) => check.status === "PASS"));
  assert.equal(tip.metrics.automaticRefunds, 0);
  assert.equal(tip.metrics.balanceChanges, 0);
});

test("sandbox rejects unknown scenarios and the route requires the platform finance read grant", () => {
  assert.throws(() => runHpayReconciliationSandbox("real-transaction-123"), { code: "INVALID_SANDBOX_SCENARIO" });
  const gate = policy.classify("POST", "/api/admin/hpay/sandbox/reconciliation");
  assert.equal(gate.kind, "action");
  assert.equal(gate.action, "finance.read");
  assert.equal(gate.staffOnly, true);
  assert.equal(gate.platformOnly, true);
});
