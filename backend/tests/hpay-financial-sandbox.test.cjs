'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LEDGERS, createHpaySandboxLedger, runHpayFinancialSandbox } = require('../hpay-financial-sandbox.cjs');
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
