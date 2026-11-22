'use strict';

// Process-local Q-011 reservation/capture/failure/reversal rehearsal only.
// No customer balance, wallet, ledger, database, webhook provider or payment is touched.
const crypto = require('node:crypto');

const LEDGERS = new Set(['wallet', 'membership', 'shop_orders', 'boost', 'tips']);
const accountRef = (value) => /^sandbox:customer:[A-Z0-9_-]{1,24}$/.test(String(value || ''));
const tenantRef = (value) => /^sandbox:tenant:[A-Z0-9_-]{1,24}$/.test(String(value || ''));
const staffRef = (value) => /^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(value || ''));
const keyRef = (value, prefix) => new RegExp(`^sandbox:${prefix}:[A-Za-z0-9:_-]{1,64}$`).test(String(value || ''));
const fail = (code) => Object.assign(new Error(code), { code });

function createQ011ReservationReversalSandbox({ secret = crypto.randomBytes(32) } = {}) {
  if (!Buffer.isBuffer(secret) || secret.length < 32) throw fail('INVALID_TEST_SECRET');
  const intents = new Map();
  const intentKeys = new Map();
  const reserveKeys = new Map();
  const events = new Map();
  const reversalKeys = new Map();

  const view = (intent) => Object.freeze({
    test_only: true,
    intent_ref: intent.intentRef,
    ledger: intent.ledger,
    amount_minor: intent.amountMinor,
    currency: intent.currency,
    state: intent.state,
    reservation_minor: ['TEST_RESERVED', 'TEST_AUTHORIZED'].includes(intent.state) ? intent.amountMinor : 0,
    captured_test_minor: ['TEST_CAPTURED', 'TEST_REVERSAL_REVIEW', 'TEST_REVERSAL_APPROVED_NO_POSTING', 'TEST_REVERSAL_REJECTED_NO_POSTING'].includes(intent.state) ? intent.amountMinor : 0,
    reversal_posted_minor: 0,
    balance_effect_minor: 0,
    persisted: false,
    provider_called: false,
  });
  function sourceFor(intentRef, customerRef, tenant) {
    const intent = intents.get(intentRef);
    if (!intent) throw fail('TEST_INTENT_NOT_FOUND');
    if (!accountRef(customerRef) || intent.customerRef !== customerRef) throw fail('OWNER_MISMATCH');
    if (!tenantRef(tenant) || intent.tenantRef !== tenant) throw fail('TENANT_MISMATCH');
    return intent;
  }
  function createIntent({ ledger, amountMinor, currency, customerRef, tenant, idempotencyKey }) {
    if (!LEDGERS.has(ledger) || !Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > 100_000_000 ||
        !['INR', 'USD'].includes(currency) || !accountRef(customerRef) || !tenantRef(tenant) || !keyRef(idempotencyKey, 'intent')) throw fail('INVALID_TEST_INTENT');
    const fingerprint = JSON.stringify([ledger, amountMinor, currency, customerRef, tenant]);
    const prior = intentKeys.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fail('IDEMPOTENCY_CONFLICT');
      return { intent: view(intents.get(prior.ref)), duplicate: true };
    }
    const intentRef = `sandbox_intent_${crypto.randomUUID()}`;
    intents.set(intentRef, { intentRef, ledger, amountMinor, currency, customerRef, tenantRef: tenant, state: 'TEST_CREATED' });
    intentKeys.set(idempotencyKey, { fingerprint, ref: intentRef });
    return { intent: view(intents.get(intentRef)), duplicate: false };
  }
  function reserve({ intentRef, customerRef, tenant, idempotencyKey }) {
    const intent = sourceFor(intentRef, customerRef, tenant);
    if (!keyRef(idempotencyKey, 'reserve')) throw fail('INVALID_RESERVATION_KEY');
    const fingerprint = JSON.stringify([intentRef, customerRef, tenant]);
    const prior = reserveKeys.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fail('IDEMPOTENCY_CONFLICT');
      return { intent: view(intents.get(prior.intentRef)), duplicate: true };
    }
    if (intent.state !== 'TEST_CREATED') throw fail('INVALID_RESERVATION_STATE');
    reserveKeys.set(idempotencyKey, { fingerprint, intentRef });
    intent.state = 'TEST_RESERVED';
    return { intent: view(intent), duplicate: false };
  }
  const eventPayload = (event) => JSON.stringify([event.eventId, event.intentRef, event.ledger, event.status, event.amountMinor, event.currency]);
  const signTestEvent = (event) => crypto.createHmac('sha256', secret).update(eventPayload(event)).digest('hex');
  function acceptTestEvent(event, signature) {
    if (!event || typeof event !== 'object' || !/^sandbox:event:payment:[A-Za-z0-9:_-]{1,64}$/.test(String(event.eventId || '')) ||
        !['authorized', 'captured', 'failed'].includes(event.status)) throw fail('INVALID_TEST_EVENT');
    const expected = Buffer.from(signTestEvent(event), 'hex');
    const supplied = Buffer.from(String(signature || ''), 'hex');
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) throw fail('INVALID_TEST_SIGNATURE');
    const intent = intents.get(event.intentRef);
    if (!intent || intent.ledger !== event.ledger || intent.amountMinor !== event.amountMinor || intent.currency !== event.currency) throw fail('EVENT_SOURCE_MISMATCH');
    const fingerprint = crypto.createHash('sha256').update(eventPayload(event)).digest('hex');
    if (events.has(event.eventId)) {
      if (events.get(event.eventId).fingerprint !== fingerprint) throw fail('EVENT_REPLAY_CONFLICT');
      return { accepted: false, duplicate: true, stale: false, intent: view(intent) };
    }
    const allowed = intent.state === 'TEST_RESERVED'
      ? new Set(['authorized', 'failed'])
      : intent.state === 'TEST_AUTHORIZED' ? new Set(['captured', 'failed']) : new Set();
    if (!allowed.has(event.status)) return { accepted: false, duplicate: false, stale: true, intent: view(intent) };
    intent.state = event.status === 'authorized' ? 'TEST_AUTHORIZED' : event.status === 'captured' ? 'TEST_CAPTURED' : 'TEST_FAILED_RELEASED';
    events.set(event.eventId, { fingerprint });
    return { accepted: true, duplicate: false, stale: false, intent: view(intent) };
  }
  function proposeReversal({ intentRef, makerRef, amountMinor, idempotencyKey }) {
    const intent = intents.get(intentRef);
    if (!intent) throw fail('TEST_INTENT_NOT_FOUND');
    if (!staffRef(makerRef) || !keyRef(idempotencyKey, 'reversal') || !Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > intent.amountMinor) throw fail('INVALID_TEST_REVERSAL');
    const fingerprint = JSON.stringify([intentRef, makerRef, amountMinor]);
    const prior = reversalKeys.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fail('IDEMPOTENCY_CONFLICT');
      return { reversal: prior.reversal, duplicate: true };
    }
    if (intent.state !== 'TEST_CAPTURED') throw fail('REVERSAL_REQUIRES_CAPTURED_TEST_INTENT');
    const reversal = Object.freeze({ reversalRef: `sandbox_reversal_${crypto.randomUUID()}`, intentRef, makerRef,
      amountMinor, state: 'TEST_REVERSAL_REVIEW' });
    reversalKeys.set(idempotencyKey, { fingerprint, reversal });
    intent.state = 'TEST_REVERSAL_REVIEW';
    return { reversal, duplicate: false };
  }
  function reviewReversal({ reversalRef, reviewerRef, decision, eventId }) {
    if (!staffRef(reviewerRef) || !['APPROVE', 'REJECT'].includes(decision) || !/^sandbox:event:reversal:[A-Za-z0-9:_-]{1,64}$/.test(String(eventId || ''))) throw fail('INVALID_TEST_REVERSAL_REVIEW');
    const entry = [...reversalKeys.values()].find((item) => item.reversal.reversalRef === reversalRef);
    if (!entry) throw fail('TEST_REVERSAL_NOT_FOUND');
    const current = entry.reversal;
    if (current.makerRef === reviewerRef) return { accepted: false, duplicate: false, code: 'SELF_REVIEW_FORBIDDEN', reversal: current };
    const fingerprint = JSON.stringify([reversalRef, reviewerRef, decision]);
    const prior = events.get(eventId);
    if (prior) {
      if (prior.fingerprint !== crypto.createHash('sha256').update(fingerprint).digest('hex')) throw fail('EVENT_REPLAY_CONFLICT');
      return { accepted: false, duplicate: true, reversal: current };
    }
    if (current.state !== 'TEST_REVERSAL_REVIEW') return { accepted: false, duplicate: false, code: 'ALREADY_DECIDED', reversal: current };
    const next = Object.freeze({ ...current, reviewerRef, state: decision === 'APPROVE' ? 'TEST_REVERSAL_APPROVED_NO_POSTING' : 'TEST_REVERSAL_REJECTED_NO_POSTING' });
    entry.reversal = next;
    events.set(eventId, { fingerprint: crypto.createHash('sha256').update(fingerprint).digest('hex') });
    const intent = intents.get(current.intentRef);
    intent.state = next.state;
    return { accepted: true, duplicate: false, reversal: next, intent: view(intent) };
  }
  return { createIntent, reserve, signTestEvent, acceptTestEvent, proposeReversal, reviewReversal };
}

function runQ011ReservationReversalRehearsal() {
  const sandbox = createQ011ReservationReversalSandbox({ secret: Buffer.alloc(32, 7) });
  const created = sandbox.createIntent({ ledger: 'shop_orders', amountMinor: 4200, currency: 'INR', customerRef: 'sandbox:customer:A',
    tenant: 'sandbox:tenant:SHOP1', idempotencyKey: 'sandbox:intent:shop:01' });
  const replay = sandbox.createIntent({ ledger: 'shop_orders', amountMinor: 4200, currency: 'INR', customerRef: 'sandbox:customer:A',
    tenant: 'sandbox:tenant:SHOP1', idempotencyKey: 'sandbox:intent:shop:01' });
  const scope = { intentRef: created.intent.intent_ref, customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:SHOP1' };
  let crossAccountDenied = false; let crossTenantDenied = false;
  try { sandbox.reserve({ ...scope, customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:reserve:bad-account' }); }
  catch (error) { crossAccountDenied = error.code === 'OWNER_MISMATCH'; }
  try { sandbox.reserve({ ...scope, tenant: 'sandbox:tenant:SHOP2', idempotencyKey: 'sandbox:reserve:bad-tenant' }); }
  catch (error) { crossTenantDenied = error.code === 'TENANT_MISMATCH'; }
  const reserved = sandbox.reserve({ ...scope, idempotencyKey: 'sandbox:reserve:shop:01' });
  const reserveReplay = sandbox.reserve({ ...scope, idempotencyKey: 'sandbox:reserve:shop:01' });
  const eventBase = { intentRef: scope.intentRef, ledger: 'shop_orders', amountMinor: 4200, currency: 'INR' };
  const auth = { ...eventBase, eventId: 'sandbox:event:payment:auth-01', status: 'authorized' };
  const captureBeforeAuth = { ...eventBase, eventId: 'sandbox:event:payment:capture-early', status: 'captured' };
  const stale = sandbox.acceptTestEvent(captureBeforeAuth, sandbox.signTestEvent(captureBeforeAuth));
  const acceptedAuth = sandbox.acceptTestEvent(auth, sandbox.signTestEvent(auth));
  const authReplay = sandbox.acceptTestEvent(auth, sandbox.signTestEvent(auth));
  const capture = { ...eventBase, eventId: 'sandbox:event:payment:capture-01', status: 'captured' };
  const acceptedCapture = sandbox.acceptTestEvent(capture, sandbox.signTestEvent(capture));
  const reversal = sandbox.proposeReversal({ intentRef: scope.intentRef, makerRef: 'sandbox:staff:MAKER1', amountMinor: 1000, idempotencyKey: 'sandbox:reversal:r1' });
  const self = sandbox.reviewReversal({ reversalRef: reversal.reversal.reversalRef, reviewerRef: 'sandbox:staff:MAKER1', decision: 'APPROVE', eventId: 'sandbox:event:reversal:self' });
  const reviewed = sandbox.reviewReversal({ reversalRef: reversal.reversal.reversalRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:reversal:approve' });
  const failedCreated = sandbox.createIntent({ ledger: 'tips', amountMinor: 250, currency: 'INR', customerRef: 'sandbox:customer:B', tenant: 'sandbox:tenant:CONNECT1', idempotencyKey: 'sandbox:intent:tip:01' });
  const failedScope = { intentRef: failedCreated.intent.intent_ref, customerRef: 'sandbox:customer:B', tenant: 'sandbox:tenant:CONNECT1' };
  sandbox.reserve({ ...failedScope, idempotencyKey: 'sandbox:reserve:tip:01' });
  const failure = { intentRef: failedScope.intentRef, ledger: 'tips', amountMinor: 250, currency: 'INR', eventId: 'sandbox:event:payment:failed-01', status: 'failed' };
  const failed = sandbox.acceptTestEvent(failure, sandbox.signTestEvent(failure));
  const checks = [
    { id: 'intent-idempotency', status: replay.duplicate && replay.intent.intent_ref === created.intent.intent_ref ? 'PASS' : 'FAIL', detail: 'one synthetic intent per matching idempotency key' },
    { id: 'account-tenant-reservation-scope', status: crossAccountDenied && crossTenantDenied && reserved.intent.reservation_minor === 4200 ? 'PASS' : 'FAIL', detail: 'only the source customer and tenant can reserve the test intent' },
    { id: 'reservation-replay', status: reserveReplay.duplicate && reserveReplay.intent.reservation_minor === 4200 ? 'PASS' : 'FAIL', detail: 'reservation replay does not reserve twice' },
    { id: 'provider-order-and-replay', status: stale.stale && acceptedAuth.accepted && authReplay.duplicate && acceptedCapture.accepted ? 'PASS' : 'FAIL', detail: 'signed authorization precedes capture; forged, duplicate and out-of-order events cannot regress state' },
    { id: 'failed-intent-release', status: failed.accepted && failed.intent.state === 'TEST_FAILED_RELEASED' && failed.intent.reservation_minor === 0 ? 'PASS' : 'FAIL', detail: 'signed failure releases only the synthetic reservation' },
    { id: 'reversal-maker-checker', status: !self.accepted && self.code === 'SELF_REVIEW_FORBIDDEN' && reviewed.accepted ? 'PASS' : 'FAIL', detail: 'reversal proposal requires a distinct synthetic checker' },
    { id: 'reversal-no-posting', status: reviewed.intent.state === 'TEST_REVERSAL_APPROVED_NO_POSTING' && reviewed.intent.reversal_posted_minor === 0 && reviewed.intent.balance_effect_minor === 0 ? 'PASS' : 'FAIL', detail: 'review approval creates no ledger posting, balance effect, provider call or persistent record' },
  ];
  const passed = checks.filter((item) => item.status === 'PASS').length;
  return { scenarioId: 'RESERVATION_REVERSAL_REVIEW', title: 'Q-011 reservation and reversal rehearsal',
    summary: 'Rehearses an isolated test reservation, signed provider-state order, failure release and dual-control reversal review. No real payment or ledger is touched.',
    checks, metrics: { controls: checks.length, passed, failed: checks.length - passed, testReservations: 1, testFailuresReleased: 1, reversalReviews: 1,
      actualReversals: 0, ledgerPostings: 0, balanceChanges: 0, providerCalls: 0, persistedRecords: 0 },
    control: passed === checks.length ? 'PASS - test-only reservation/reversal; no financial effect' : 'FAIL - one or more reservation/reversal controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX', productionEvidence: false, persisted: false, providerCalls: 0, financialMovement: false };
}

module.exports = { createQ011ReservationReversalSandbox, runQ011ReservationReversalRehearsal };
