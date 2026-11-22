'use strict';

const crypto = require('node:crypto');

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

module.exports = { LEDGERS, createHpaySandboxLedger, runHpayFinancialSandbox };
