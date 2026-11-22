'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LEDGERS, createHpaySandboxLedger, createRefundReviewSandbox, runHpayFinancialSandbox } = require('../hpay-financial-sandbox.cjs');
const { runHpayReconciliationSandbox, listHpaySandboxScenarios } = require('../hpay-reconciliation-sandbox.cjs');

test('ephemeral financial rehearsal keeps separate ledgers balanced and records no live settlement', () => {
  const result = runHpayFinancialSandbox();
  assert.equal(result.scenarioId, 'LEDGER_CONSERVATION');
  assert.equal(result.evidenceType, 'EPHEMERAL_SYNTHETIC_SANDBOX');
  assert.equal(result.productionEvidence, false);
  assert.equal(result.persisted, false);
  assert.equal(result.financialMovement, false);
  assert.equal(result.providerCalls, 0);
  assert.equal(result.metrics.separateLedgers, LEDGERS.length);
  assert.equal(result.metrics.syntheticIntents, LEDGERS.length);
  assert.equal(result.metrics.duplicateIntentRequests, LEDGERS.length);
  assert.equal(result.metrics.acceptedSignedEvents, LEDGERS.length * 2);
  assert.equal(result.metrics.duplicateProviderEventsIgnored, LEDGERS.length);
  assert.equal(result.metrics.staleProviderEventsIgnored, LEDGERS.length);
  assert.equal(result.metrics.unbalancedLedgers, 0);
  assert.equal(result.metrics.settledCustomerPayments, 0);
  assert.deepEqual(result.ledgers.map((row) => row.ledger), [...LEDGERS]);
  assert.ok(result.ledgers.every((row) => row.balanced && row.debitMinor === row.creditMinor && row.entries === 2));
  assert.match(result.control, /^PASS/);
});

test('test intents validate amount/currency and reject idempotency-key data conflicts', () => {
  const sandbox = createHpaySandboxLedger({ secret: Buffer.alloc(32, 5) });
  const request = { ledger: 'shop_orders', amountMinor: 1200, currency: 'INR', idempotencyKey: 'fixture:order-01' };
  const first = sandbox.createIntent(request);
  const replay = sandbox.createIntent(request);
  assert.equal(first.duplicate, false);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.intent.intentId, first.intent.intentId);
  assert.equal(first.intent.mode, 'TEST_ONLY');
  assert.throws(() => sandbox.createIntent({ ...request, amountMinor: 1300 }), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.throws(() => sandbox.createIntent({ ...request, amountMinor: 0 }), { code: 'INVALID_AMOUNT' });
  assert.throws(() => sandbox.createIntent({ ...request, currency: 'XYZ' }), { code: 'INVALID_CURRENCY' });
  assert.throws(() => sandbox.createIntent({ ...request, ledger: 'unscoped' }), { code: 'INVALID_LEDGER' });
});

test('signed test events reject forgery, ignore duplicate IDs and reject state regression', () => {
  const sandbox = createHpaySandboxLedger({ secret: Buffer.alloc(32, 9) });
  const intent = sandbox.createIntent({ ledger: 'tips', amountMinor: 250, currency: 'INR', idempotencyKey: 'fixture:tip-01' }).intent;
  const auth = { eventId: 'event-auth', intentId: intent.intentId, ledger: 'tips', status: 'authorized', amountMinor: 250, currency: 'INR' };
  assert.throws(() => sandbox.acceptEvent(auth, '00'), { code: 'INVALID_EVENT_SIGNATURE' });
  assert.equal(sandbox.acceptEvent(auth, sandbox.signEvent(auth)).accepted, true);
  const capture = { ...auth, eventId: 'event-capture', status: 'captured' };
  assert.equal(sandbox.acceptEvent(capture, sandbox.signEvent(capture)).accepted, true);
  assert.deepEqual(sandbox.acceptEvent(capture, sandbox.signEvent(capture)), { accepted: false, duplicate: true, stale: false });
  const failure = { ...auth, eventId: 'event-late-failure', status: 'failed' };
  assert.deepEqual(sandbox.acceptEvent(failure, sandbox.signEvent(failure)), { accepted: false, duplicate: false, stale: true });
  assert.throws(() => sandbox.acceptEvent({ ...auth, eventId: 'event-invalid', status: 'settled' }, '00'), { code: 'INVALID_EVENT' });
});

test('fixed HPay endpoint exposes the scenario only when present in the preset catalog', () => {
  assert.ok(listHpaySandboxScenarios().some((scenario) => scenario.id === 'LEDGER_CONSERVATION'));
  const result = runHpayReconciliationSandbox('LEDGER_CONSERVATION');
  assert.equal(result.metrics.providerCalls, 0);
  assert.equal(result.financialMovement, false);
  assert.equal(result.persisted, false);
});

test('synthetic refund review is idempotent, maker/checker separated and has no financial side effects', () => {
  const sandbox = createRefundReviewSandbox();
  const input = { reference: 'sandbox:order:01', amountMinor: 400, currency: 'INR', idempotencyKey: 'sandbox:refund:req:01', maker: 'sandbox:staff:maker' };
  const first = sandbox.request(input);
  assert.equal(first.duplicate, false);
  assert.equal(first.record.state, 'REQUESTED');
  assert.throws(() => sandbox.request({ ...input, amountMinor: 401 }), { code: 'IDEMPOTENCY_CONFLICT' });
  const self = sandbox.decide({ caseRef: first.record.caseRef, actor: input.maker, decision: 'approve' });
  assert.equal(self.accepted, false);
  assert.equal(self.code, 'SELF_APPROVAL_FORBIDDEN');
  const decision = sandbox.decide({ caseRef: first.record.caseRef, actor: 'sandbox:staff:checker', decision: 'approve' });
  assert.equal(decision.accepted, true);
  assert.equal(decision.record.state, 'REVIEW_APPROVED_NO_EFFECT');
  const replay = sandbox.request(input);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.record.state, 'REVIEW_APPROVED_NO_EFFECT');
  assert.equal(sandbox.decide({ caseRef: first.record.caseRef, actor: 'sandbox:staff:other', decision: 'reject' }).code, 'ALREADY_DECIDED');
  assert.throws(() => sandbox.request({ ...input, amountMinor: 0 }), { code: 'INVALID_REVIEW_INPUT' });
});
