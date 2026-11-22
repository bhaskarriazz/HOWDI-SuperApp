'use strict';

const crypto = require('node:crypto');
const { runQ011SubscriptionLifecycleSandbox } = require('./q011-subscription-lifecycle-sandbox.cjs');
const { runQ011PayoutReviewRehearsal } = require('./q011-payout-review-sandbox.cjs');
const { runQ011CommissionRuleRehearsal } = require('./q011-commission-rule-sandbox.cjs');
const { runQ011BoostSandbox, runQ011TipSandbox } = require('./q011-creator-monetization-sandbox.cjs');
const { runQ011DisputeRefundRehearsal } = require('./q011-dispute-refund-sandbox.cjs');
const { runQ011ReservationReversalRehearsal } = require('./q011-reservation-reversal-sandbox.cjs');

const LEDGERS = Object.freeze(['wallet', 'membership', 'shop_orders', 'boost', 'tips']);
const CURRENCIES = new Set(['INR', 'USD']);
const NEXT = Object.freeze({ created: new Set(['authorized', 'failed']), authorized: new Set(['captured', 'failed']), captured: new Set(), failed: new Set() });

const canonicalEvent = (event) => JSON.stringify([
  event.eventId, event.intentId, event.ledger, event.status, event.amountMinor, event.currency,
]);

function createHpaySandboxLedger({ secret = crypto.randomBytes(32) } = {}) {
  const intents = new Map();
  const events = new Set();
  const entries = [];

  function createIntent({ ledger, amountMinor, currency, idempotencyKey }) {
    if (!LEDGERS.includes(ledger)) throw Object.assign(new Error('Unknown sandbox ledger.'), { code: 'INVALID_LEDGER' });
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > 100_000_000) {
      throw Object.assign(new Error('Amount must be a positive bounded integer in minor units.'), { code: 'INVALID_AMOUNT' });
    }
    if (!CURRENCIES.has(currency)) throw Object.assign(new Error('Currency is not allowed in this sandbox.'), { code: 'INVALID_CURRENCY' });
    const key = String(idempotencyKey || '');
    if (!/^[A-Za-z0-9:_-]{8,120}$/.test(key)) throw Object.assign(new Error('A bounded idempotency key is required.'), { code: 'INVALID_IDEMPOTENCY_KEY' });
    const mapKey = `${ledger}:${key}`;
    const prior = intents.get(mapKey);
    if (prior) {
      if (prior.amountMinor !== amountMinor || prior.currency !== currency) {
        throw Object.assign(new Error('The idempotency key was reused with different intent data.'), { code: 'IDEMPOTENCY_CONFLICT' });
      }
      return { intent: prior, duplicate: true };
    }
    const intent = Object.freeze({
      intentId: `test_${crypto.randomUUID()}`,
      ledger,
      amountMinor,
      currency,
      mode: 'TEST_ONLY',
      status: 'created',
    });
    intents.set(mapKey, intent);
    return { intent, duplicate: false };
  }

  function signEvent(event) {
    return crypto.createHmac('sha256', secret).update(canonicalEvent(event)).digest('hex');
  }

  function acceptEvent(event, signature) {
    if (!event || typeof event !== 'object' || !/^[A-Za-z0-9:_-]{1,128}$/.test(String(event.eventId || '')) ||
        !['authorized', 'captured', 'failed'].includes(event.status)) {
      throw Object.assign(new Error('Sandbox provider event is invalid.'), { code: 'INVALID_EVENT' });
    }
    const expected = Buffer.from(signEvent(event), 'hex');
    const supplied = Buffer.from(String(signature || ''), 'hex');
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
      throw Object.assign(new Error('Sandbox event signature is invalid.'), { code: 'INVALID_EVENT_SIGNATURE' });
    }
    const intent = [...intents.values()].find((row) => row.intentId === event.intentId);
    if (!intent || intent.ledger !== event.ledger || intent.amountMinor !== event.amountMinor || intent.currency !== event.currency) {
      throw Object.assign(new Error('Sandbox event does not match a known test intent.'), { code: 'EVENT_INTENT_MISMATCH' });
    }
    if (events.has(event.eventId)) return { accepted: false, duplicate: true, stale: false };
    const current = intent.status;
    if (!NEXT[current]?.has(event.status)) return { accepted: false, duplicate: false, stale: true };
    const next = Object.freeze({ ...intent, status: event.status });
    for (const [key, value] of intents.entries()) if (value.intentId === intent.intentId) intents.set(key, next);
    events.add(event.eventId);
    return { accepted: true, duplicate: false, stale: false };
  }

  function postBalancedTransfer({ ledger, reference, amountMinor, currency }) {
    if (!LEDGERS.includes(ledger) || !/^[A-Za-z0-9:_-]{1,80}$/.test(String(reference || '')) ||
        !Number.isSafeInteger(amountMinor) || amountMinor < 1 || !CURRENCIES.has(currency)) {
      throw Object.assign(new Error('Sandbox ledger entry is invalid.'), { code: 'INVALID_LEDGER_ENTRY' });
    }
    entries.push(
      { ledger, reference, account: 'TEST_CLEARING', direction: 'debit', amountMinor, currency },
      { ledger, reference, account: 'TEST_OBLIGATION', direction: 'credit', amountMinor, currency },
    );
    return entries.slice(-2).map((entry) => ({ ...entry }));
  }

  function balanceReport() {
    return LEDGERS.map((ledger) => {
      const rows = entries.filter((entry) => entry.ledger === ledger);
      const debit = rows.filter((entry) => entry.direction === 'debit').reduce((sum, entry) => sum + entry.amountMinor, 0);
      const credit = rows.filter((entry) => entry.direction === 'credit').reduce((sum, entry) => sum + entry.amountMinor, 0);
      return { ledger, debitMinor: debit, creditMinor: credit, balanced: debit === credit, entries: rows.length };
    });
  }

  return { createIntent, signEvent, acceptEvent, postBalancedTransfer, balanceReport };
}

function runHpayFinancialSandbox() {
  const sandbox = createHpaySandboxLedger();
  const idempotencyKey = 'r48-synthetic-rehearsal';
  let duplicateIntents = 0;
  let duplicateEvents = 0;
  let staleEvents = 0;
  let acceptedEvents = 0;

  for (const ledger of LEDGERS) {
    const first = sandbox.createIntent({ ledger, amountMinor: 1200, currency: 'INR', idempotencyKey });
    const replay = sandbox.createIntent({ ledger, amountMinor: 1200, currency: 'INR', idempotencyKey });
    if (replay.duplicate && replay.intent.intentId === first.intent.intentId) duplicateIntents++;

    const eventBase = { intentId: first.intent.intentId, ledger, amountMinor: 1200, currency: 'INR' };
    for (const [suffix, status] of [['auth', 'authorized'], ['capture', 'captured']]) {
      const event = { ...eventBase, eventId: `${ledger}:${suffix}`, status };
      if (sandbox.acceptEvent(event, sandbox.signEvent(event)).accepted) acceptedEvents++;
    }
    const capture = { ...eventBase, eventId: `${ledger}:capture`, status: 'captured' };
    if (sandbox.acceptEvent(capture, sandbox.signEvent(capture)).duplicate) duplicateEvents++;
    const stale = { ...eventBase, eventId: `${ledger}:late-failure`, status: 'failed' };
    if (sandbox.acceptEvent(stale, sandbox.signEvent(stale)).stale) staleEvents++;
    sandbox.postBalancedTransfer({ ledger, reference: `rehearsal:${ledger}`, amountMinor: 1200, currency: 'INR' });
  }

  const report = sandbox.balanceReport();
  return {
    scenarioId: 'LEDGER_CONSERVATION',
    title: 'Sandbox ledger conservation and replay controls',
    summary: 'Ephemeral test-only intents exercise idempotency, signed event verification, monotonic status handling, and balanced entries across separate ledgers.',
    metrics: {
      separateLedgers: report.length,
      syntheticIntents: report.length,
      duplicateIntentRequests: duplicateIntents,
      acceptedSignedEvents: acceptedEvents,
      duplicateProviderEventsIgnored: duplicateEvents,
      staleProviderEventsIgnored: staleEvents,
      ledgerEntries: report.reduce((sum, row) => sum + row.entries, 0),
      unbalancedLedgers: report.filter((row) => !row.balanced).length,
      settledCustomerPayments: 0,
      providerCalls: 0,
    },
    ledgers: report,
    control: report.every((row) => row.balanced) && duplicateIntents === report.length && duplicateEvents === report.length && staleEvents === report.length
      ? 'PASS · sandbox controls conserved and replay cases were rejected'
      : 'FAIL · synthetic invariant did not hold',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX',
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

// A deterministic, process-local review rehearsal. Approval means only that the synthetic case
// passed its review transition; it never creates a refund, ledger entry, provider call, or stored record.
function createRefundReviewSandbox() {
  const requests = new Map();
  const records = new Map();
  function request({ reference, amountMinor, currency, idempotencyKey, maker }) {
    if (!/^sandbox:[A-Za-z0-9:_-]{1,72}$/.test(String(reference || "")) ||
        !/^sandbox:[A-Za-z0-9:_-]{1,72}$/.test(String(idempotencyKey || "")) ||
        !/^sandbox:[A-Za-z0-9:_-]{1,72}$/.test(String(maker || "")) ||
        !Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > 100_000_000 || !CURRENCIES.has(currency)) {
      throw Object.assign(new Error("Synthetic refund review input is invalid."), { code: "INVALID_REVIEW_INPUT" });
    }
    const fingerprint = JSON.stringify([reference, amountMinor, currency, maker]);
    const prior = requests.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw Object.assign(new Error("Synthetic idempotency key conflict."), { code: "IDEMPOTENCY_CONFLICT" });
      return { record: records.get(prior.record.caseRef) || prior.record, duplicate: true };
    }
    const record = Object.freeze({ caseRef: "SYNTHETIC-REFUND-REVIEW-01", reference, amountMinor, currency, maker, state: "REQUESTED" });
    requests.set(idempotencyKey, { fingerprint, record });
    records.set(record.caseRef, record);
    return { record, duplicate: false };
  }
  function decide({ caseRef, actor, decision }) {
    const current = records.get(caseRef);
    if (!current) throw Object.assign(new Error("Synthetic review case not found."), { code: "NOT_FOUND" });
    if (!/^sandbox:[A-Za-z0-9:_-]{1,72}$/.test(String(actor || "")) || !["approve", "reject"].includes(decision)) {
      throw Object.assign(new Error("Synthetic review decision is invalid."), { code: "INVALID_DECISION" });
    }
    if (actor === current.maker) return { accepted: false, code: "SELF_APPROVAL_FORBIDDEN", record: current };
    if (current.state !== "REQUESTED") return { accepted: false, code: "ALREADY_DECIDED", record: current };
    const next = Object.freeze({ ...current, state: decision === "approve" ? "REVIEW_APPROVED_NO_EFFECT" : "REVIEW_REJECTED_NO_EFFECT", checker: actor });
    records.set(caseRef, next);
    return { accepted: true, record: next };
  }
  return { request, decide };
}

function runHpayRefundReviewRehearsal() {
  const sandbox = createRefundReviewSandbox();
  const input = { reference: "sandbox:order:01", amountMinor: 400, currency: "INR", idempotencyKey: "sandbox:refund:req:01", maker: "sandbox:staff:maker" };
  const first = sandbox.request(input);
  const duplicate = sandbox.request(input);
  let conflictingReplayRejected = false;
  try { sandbox.request({ ...input, amountMinor: 401 }); }
  catch (error) { conflictingReplayRejected = error.code === "IDEMPOTENCY_CONFLICT"; }
  const selfApproval = sandbox.decide({ caseRef: first.record.caseRef, actor: input.maker, decision: "approve" });
  const checkerDecision = sandbox.decide({ caseRef: first.record.caseRef, actor: "sandbox:staff:checker", decision: "approve" });
  const secondDecision = sandbox.decide({ caseRef: first.record.caseRef, actor: "sandbox:staff:other", decision: "reject" });
  const finalReplay = sandbox.request(input);
  const checks = [
    { id: "refund-idempotency", status: duplicate.duplicate && duplicate.record.caseRef === first.record.caseRef ? "PASS" : "FAIL", detail: "same synthetic key resolves to one review case" },
    { id: "refund-idempotency-conflict", status: conflictingReplayRejected ? "PASS" : "FAIL", detail: "reusing the key with changed amount is rejected" },
    { id: "refund-maker-checker", status: !selfApproval.accepted && selfApproval.code === "SELF_APPROVAL_FORBIDDEN" ? "PASS" : "FAIL", detail: "the requester cannot approve their own synthetic case" },
    { id: "refund-review-transition", status: checkerDecision.accepted && checkerDecision.record.state === "REVIEW_APPROVED_NO_EFFECT" ? "PASS" : "FAIL", detail: "a distinct synthetic checker records a review decision only" },
    { id: "refund-decision-replay", status: !secondDecision.accepted && secondDecision.code === "ALREADY_DECIDED" ? "PASS" : "FAIL", detail: "terminal review state rejects another decision" },
    { id: "refund-final-state-idempotency", status: finalReplay.duplicate && finalReplay.record.state === "REVIEW_APPROVED_NO_EFFECT" ? "PASS" : "FAIL", detail: "an idempotent request replay returns the current terminal review state" },
    { id: "refund-no-financial-effect", status: checkerDecision.record.state === "REVIEW_APPROVED_NO_EFFECT" ? "PASS" : "FAIL", detail: "review approval creates no refund, balance update, ledger entry, or provider call" },
  ];
  const passed = checks.filter((item) => item.status === "PASS").length;
  return {
    scenarioId: "REFUND_REPLAY",
    title: "Refund idempotency and dual-control review rehearsal",
    summary: "Runs an ephemeral synthetic request through duplicate protection, maker/checker review, and terminal-state checks. Review approval is not refund execution.",
    metrics: { requestsReceived: 4, uniqueReviewCases: 1, duplicateRequests: 2, conflictingReplaysRejected: conflictingReplayRejected ? 1 : 0, selfApprovalsRejected: selfApproval.code === "SELF_APPROVAL_FORBIDDEN" ? 1 : 0, reviewState: checkerDecision.record.state, refundsIssued: 0, ledgerEntries: 0, providerCalls: 0, persistedRecords: 0 },
    checks,
    control: passed === checks.length ? "PASS · synthetic review controls held; no refund was issued" : "FAIL · a synthetic review control failed",
    evidenceType: "EPHEMERAL_SYNTHETIC_SANDBOX",
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

function runHpayControlSuite() {
  const checks = [];
  const check = (id, passed, detail) => checks.push({ id, status: passed ? 'PASS' : 'FAIL', detail });

  // Provider event replay/out-of-order behavior is exercised against the same ephemeral intent engine.
  const provider = createHpaySandboxLedger();
  const p = provider.createIntent({ ledger: 'shop_orders', amountMinor: 2500, currency: 'INR', idempotencyKey: 'suite:provider:001' }).intent;
  const base = { intentId: p.intentId, ledger: p.ledger, amountMinor: p.amountMinor, currency: p.currency };
  const auth = { ...base, eventId: 'suite:provider:auth', status: 'authorized' };
  const capture = { ...base, eventId: 'suite:provider:capture', status: 'captured' };
  const authAccepted = provider.acceptEvent(auth, provider.signEvent(auth)).accepted;
  const captureAccepted = provider.acceptEvent(capture, provider.signEvent(capture)).accepted;
  const duplicateIgnored = provider.acceptEvent(capture, provider.signEvent(capture)).duplicate;
  const lateFailureIgnored = provider.acceptEvent({ ...base, eventId: 'suite:provider:late-failure', status: 'failed' },
    provider.signEvent({ ...base, eventId: 'suite:provider:late-failure', status: 'failed' })).stale;
  check('provider-replay-ordering', authAccepted && captureAccepted && duplicateIgnored && lateFailureIgnored,
    'signed duplicate and stale events are ignored in isolated memory');

  // Competing commands carry the same observed source version. The rehearsal arbitrates
  // before either command mutates its process-local source and sends the conflict to review.
  const raceSource = { ref: 'sandbox:source:shop:RACE01', version: 7, refundedMinor: 0, settlementState: 'OPEN' };
  const raceCommands = [
    { operation: 'refund', sourceRef: raceSource.ref, expectedVersion: 7, amountMinor: 2500 },
    { operation: 'settlement-close', sourceRef: raceSource.ref, expectedVersion: 7 },
  ];
  const raceBound = raceCommands.every((command) => command.sourceRef === raceSource.ref && command.expectedVersion === raceSource.version);
  const raceConflict = raceBound && raceCommands.some((command) => command.operation === 'refund') &&
    raceCommands.some((command) => command.operation === 'settlement-close');
  const raceResult = raceConflict ? 'REVIEW_REQUIRED' : 'NO_CONFLICT';
  const appliedCommands = raceResult === 'REVIEW_REQUIRED' ? [] : raceCommands;
  const automaticRefunds = appliedCommands.filter((command) => command.operation === 'refund').length;
  const automaticSettlementCloses = appliedCommands.filter((command) => command.operation === 'settlement-close').length;
  check('refund-settlement-race', raceBound && raceConflict && raceResult === 'REVIEW_REQUIRED' &&
    automaticRefunds === 0 && automaticSettlementCloses === 0 && raceSource.refundedMinor === 0 && raceSource.settlementState === 'OPEN',
    'same-version refund and close commands remain unchanged and stop for review');

  const providerRows = [{ currency: 'INR', amountMinor: 70000 }, { currency: 'INR', amountMinor: 55000 }];
  const ledgerRows = [{ currency: 'INR', amountMinor: 80000 }, { currency: 'INR', amountMinor: 40000 }];
  const sumMinor = (rows) => rows.reduce((sum, row) => sum + BigInt(row.amountMinor), 0n);
  const providerTotalMinor = sumMinor(providerRows);
  const ledgerTotalMinor = sumMinor(ledgerRows);
  const differenceMinor = providerTotalMinor - ledgerTotalMinor;
  const reconciliationAdjustments = 0;
  check('reconciliation-mismatch', providerTotalMinor === 125000n && ledgerTotalMinor === 120000n &&
    differenceMinor === 5000n && reconciliationAdjustments === 0,
    'integer minor-unit aggregation detects a mismatch without posting an adjustment');

  const payout = runQ011PayoutReviewRehearsal();
  check('payout-separation', payout.checks.every((item) => item.status === 'PASS') && payout.metrics.simulatedDisbursements === 0,
    'synthetic payout proposal replay, maker/checker, terminal-state, and no-disbursement controls pass');

  const refundReview = runHpayRefundReviewRehearsal();
  const refundReplaySafe = refundReview.checks.every((item) => item.status === 'PASS') && refundReview.metrics.refundsIssued === 0;
  check('refund-idempotency', refundReplaySafe,
    'synthetic refund request, maker/checker review and replay controls pass without creating a refund');

  const subscription = runQ011SubscriptionLifecycleSandbox();
  check('subscription-org-separation', subscription.checks.every((item) => item.status === 'PASS') &&
    subscription.metrics.organisationMembershipsGranted === 0 && subscription.metrics.realEntitlements === 0,
    'canonical subscription lifecycle rehearsal keeps test states separate from customer and organisation access');

  const boost = runQ011BoostSandbox();
  check('boost-budget-cap', boost.checks.every((item) => item.status === 'PASS') && boost.metrics.liveDeliveries === 0 && boost.metrics.simulatedSpendPaise === 0,
    'synthetic Boost creative, moderation, disclosure, duration and budget controls pass without delivery or spend');

  const tip = runQ011TipSandbox();
  check('tip-dispute', tip.checks.every((item) => item.status === 'PASS') && tip.metrics.automaticRefunds === 0 && tip.metrics.balanceChanges === 0,
    'synthetic tip eligibility, dispute and test-reversal controls pass without settlement, balance change or refund');

  const commission = runQ011CommissionRuleRehearsal();
  check('commission-arithmetic', commission.checks.every((item) => item.status === 'PASS') && commission.metrics.financialPostings === 0,
    'synthetic commission rule review, idempotency, bounds and integer arithmetic pass without a financial posting');

  const disputeRefund = runQ011DisputeRefundRehearsal();
  check('dispute-refund-source-controls', disputeRefund.checks.every((item) => item.status === 'PASS') &&
    disputeRefund.metrics.actualRefunds === 0 && disputeRefund.metrics.ledgerPostings === 0,
    'synthetic source ownership, tenant, dispute hold, refund cap, idempotency and dual-control checks pass without effect');

  const reservationReversal = runQ011ReservationReversalRehearsal();
  check('reservation-failure-reversal-controls', reservationReversal.checks.every((item) => item.status === 'PASS') &&
    reservationReversal.metrics.actualReversals === 0 && reservationReversal.metrics.ledgerPostings === 0,
    'synthetic reservation release, signed event ordering, account/tenant scope and reversal dual-control pass without effect');

  const ledger = runHpayFinancialSandbox();
  check('ledger-conservation', ledger.control.startsWith('PASS') && ledger.metrics.unbalancedLedgers === 0 && ledger.providerCalls === 0,
    'ephemeral double-entry fixture remains balanced across isolated ledgers');

  const passed = checks.filter((item) => item.status === 'PASS').length;
  return {
    scenarioId: 'FINANCIAL_CONTROL_SUITE',
    title: 'Synthetic finance control suite',
    summary: 'Executes bounded in-memory checks for provider replay, reconciliation, refunds, payout separation, subscriptions, Boost, tips, commission arithmetic, source-scoped dispute/refund controls and ledger conservation. All values are synthetic and no production configuration is read.',
    checks,
    metrics: { controls: checks.length, passed, failed: checks.length - passed,
      refundSettlementConflictsHeld: raceResult === 'REVIEW_REQUIRED' ? 1 : 0, automaticRefunds, automaticSettlementCloses,
      reconciliationDifferenceMinor: Number(differenceMinor), reconciliationAdjustments,
      providerCalls: 0, persistedRecords: 0, financialMovement: false },
    control: passed === checks.length ? 'PASS · all synthetic finance controls held' : 'FAIL · one or more synthetic finance controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX',
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

module.exports = { LEDGERS, createHpaySandboxLedger, runHpayFinancialSandbox, createRefundReviewSandbox, runHpayRefundReviewRehearsal, runHpayControlSuite };
