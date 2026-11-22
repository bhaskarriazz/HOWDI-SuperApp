'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createQ011ReservationReversalSandbox, runQ011ReservationReversalRehearsal } = require('../q011-reservation-reversal-sandbox.cjs');

function fixture() {
  return createQ011ReservationReversalSandbox({ secret: Buffer.alloc(32, 3) });
}
function intent(sandbox, overrides = {}) {
  return sandbox.createIntent({ ledger: 'wallet', amountMinor: 1500, currency: 'INR', customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:T1',
    idempotencyKey: 'sandbox:intent:test:1', ...overrides }).intent;
}

test('intent and reserve validate bounded amounts, source owner, tenant and idempotency', () => {
  const h = fixture(); const i = intent(h);
  assert.equal(intent(h).intent_ref, i.intent_ref);
  assert.throws(() => h.createIntent({ ledger: 'wallet', amountMinor: 0, currency: 'INR', customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:T1', idempotencyKey: 'sandbox:intent:bad' }), { code: 'INVALID_TEST_INTENT' });
  const scope = { intentRef: i.intent_ref, customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:T1' };
  assert.throws(() => h.reserve({ ...scope, customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:reserve:bad-account' }), { code: 'OWNER_MISMATCH' });
  assert.throws(() => h.reserve({ ...scope, tenant: 'sandbox:tenant:T2', idempotencyKey: 'sandbox:reserve:bad-tenant' }), { code: 'TENANT_MISMATCH' });
  const first = h.reserve({ ...scope, idempotencyKey: 'sandbox:reserve:one' });
  assert.equal(first.intent.reservation_minor, 1500);
  assert.equal(h.reserve({ ...scope, idempotencyKey: 'sandbox:reserve:one' }).duplicate, true);
  assert.throws(() => h.reserve({ ...scope, idempotencyKey: 'sandbox:reserve:two' }), { code: 'INVALID_RESERVATION_STATE' });
});

test('provider events require signatures, matching intent and authorization-before-capture order', () => {
  const h = fixture(); const i = intent(h);
  h.reserve({ intentRef: i.intent_ref, customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:T1', idempotencyKey: 'sandbox:reserve:two' });
  const base = { intentRef: i.intent_ref, ledger: 'wallet', amountMinor: 1500, currency: 'INR' };
  const capture = { ...base, eventId: 'sandbox:event:payment:c1', status: 'captured' };
  assert.equal(h.acceptTestEvent(capture, h.signTestEvent(capture)).stale, true);
  const auth = { ...base, eventId: 'sandbox:event:payment:a1', status: 'authorized' };
  assert.throws(() => h.acceptTestEvent(auth, '00'), { code: 'INVALID_TEST_SIGNATURE' });
  assert.equal(h.acceptTestEvent(auth, h.signTestEvent(auth)).accepted, true);
  assert.equal(h.acceptTestEvent(auth, h.signTestEvent(auth)).duplicate, true);
  assert.equal(h.acceptTestEvent(capture, h.signTestEvent(capture)).accepted, true);
  assert.throws(() => h.acceptTestEvent({ ...capture, amountMinor: 1499, eventId: 'sandbox:event:payment:c2' }, '00'), { code: 'INVALID_TEST_SIGNATURE' });
});

test('failed event releases test reservation; reversal approval is dual-control but non-posting', () => {
  const h = fixture(); const i = intent(h);
  h.reserve({ intentRef: i.intent_ref, customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:T1', idempotencyKey: 'sandbox:reserve:three' });
  const failed = { intentRef: i.intent_ref, ledger: 'wallet', amountMinor: 1500, currency: 'INR', eventId: 'sandbox:event:payment:f1', status: 'failed' };
  const failResult = h.acceptTestEvent(failed, h.signTestEvent(failed));
  assert.equal(failResult.intent.reservation_minor, 0);
  assert.throws(() => h.proposeReversal({ intentRef: i.intent_ref, makerRef: 'sandbox:staff:M1', amountMinor: 100, idempotencyKey: 'sandbox:reversal:f1' }), { code: 'REVERSAL_REQUIRES_CAPTURED_TEST_INTENT' });
});

test('captured synthetic source accepts one maker/checker reversal proposal without any funds movement', () => {
  const h = fixture(); const i = intent(h);
  h.reserve({ intentRef: i.intent_ref, customerRef: 'sandbox:customer:A', tenant: 'sandbox:tenant:T1', idempotencyKey: 'sandbox:reserve:four' });
  for (const [eventId, status] of [['sandbox:event:payment:a2', 'authorized'], ['sandbox:event:payment:c2', 'captured']]) {
    const event = { intentRef: i.intent_ref, ledger: 'wallet', amountMinor: 1500, currency: 'INR', eventId, status };
    assert.equal(h.acceptTestEvent(event, h.signTestEvent(event)).accepted, true);
  }
  const proposal = h.proposeReversal({ intentRef: i.intent_ref, makerRef: 'sandbox:staff:M1', amountMinor: 700, idempotencyKey: 'sandbox:reversal:r1' });
  assert.equal(h.proposeReversal({ intentRef: i.intent_ref, makerRef: 'sandbox:staff:M1', amountMinor: 700, idempotencyKey: 'sandbox:reversal:r1' }).duplicate, true);
  assert.equal(h.reviewReversal({ reversalRef: proposal.reversal.reversalRef, reviewerRef: 'sandbox:staff:M1', decision: 'APPROVE', eventId: 'sandbox:event:reversal:self' }).code, 'SELF_REVIEW_FORBIDDEN');
  const approved = h.reviewReversal({ reversalRef: proposal.reversal.reversalRef, reviewerRef: 'sandbox:staff:C1', decision: 'APPROVE', eventId: 'sandbox:event:reversal:approved' });
  assert.equal(approved.intent.state, 'TEST_REVERSAL_APPROVED_NO_POSTING');
  assert.equal(approved.intent.balance_effect_minor, 0);
  assert.equal(approved.intent.persisted, false);
});

test('full rehearsal exposes no production evidence or provider/persistence side effects', () => {
  const report = runQ011ReservationReversalRehearsal();
  assert.equal(report.metrics.controls, 7);
  assert.equal(report.metrics.passed, 7);
  assert.equal(report.metrics.actualReversals, 0);
  assert.equal(report.metrics.ledgerPostings, 0);
  assert.equal(report.providerCalls, 0);
  assert.equal(report.persisted, false);
  assert.equal(report.productionEvidence, false);
});
