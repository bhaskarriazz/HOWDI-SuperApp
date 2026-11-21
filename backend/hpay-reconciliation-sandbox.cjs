"use strict";

// Fixed, synthetic reconciliation rehearsals. This module never reads from or writes to a ledger,
// payment provider, customer record, or database. Results are illustrative test cases, not acceptance
// evidence about live provider or production reconciliation behavior.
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
});

function listHpaySandboxScenarios() {
  return Object.keys(SCENARIOS).map((id) => ({ id, title: SCENARIOS[id].title }));
}

function runHpayReconciliationSandbox(scenarioId) {
  const id = String(scenarioId || "").trim().toUpperCase();
  const scenario = SCENARIOS[id];
  if (!scenario) {
    const error = new Error("Choose one of the available synthetic finance scenarios.");
    error.code = "INVALID_SANDBOX_SCENARIO";
    throw error;
  }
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
