'use strict';

const crypto = require('node:crypto');
const { CANONICAL_PLANS } = require('./q004-private-contracts.cjs');

const CATALOG_VERSION = 'synthetic-catalog-v1';
const EFFECTIVE_FROM = '2026-11-01T00:00:00.000Z';
const validTime = (value) => {
  const parts = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/);
  if (!parts) return false;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  const [, year, month, day, hour, minute, second, fraction = ''] = parts;
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day) && date.getUTCHours() === Number(hour) &&
    date.getUTCMinutes() === Number(minute) && date.getUTCSeconds() === Number(second) &&
    date.getUTCMilliseconds() === Number(fraction.padEnd(3, '0') || 0);
};
const safeEqualHex = (left, right) => {
  const a = Buffer.from(String(left || ''), 'hex');
  const b = Buffer.from(String(right || ''), 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
};

function createQ011SubscriptionSandbox({ secret = crypto.randomBytes(32) } = {}) {
  if (!Buffer.isBuffer(secret) || secret.length < 32) throw new TypeError('Sandbox signing key must contain at least 32 bytes.');
  const intents = new Map();
  const byId = new Map();
  const eventIds = new Map();

  function publicIntent(record) {
    return {
      test_only: true,
      catalog_version: record.catalog_version,
      plan_code: record.plan_code,
      effective_from: record.effective_from,
      expires_at: record.expires_at,
      state: record.state,
      event_count: record.history.length,
      organisation_membership_granted: false,
      organisation_capabilities: [],
      real_entitlement_applied: false,
    };
  }

  function createIntent({ planCode, customerRef, idempotencyKey, effectiveAt, expiresAt }) {
    if (!CANONICAL_PLANS.includes(planCode) ||
        !/^sandbox:customer:[A-Z0-9_-]{1,32}$/.test(String(customerRef || '')) ||
        !/^sandbox:subscription:[A-Za-z0-9:_-]{1,64}$/.test(String(idempotencyKey || '')) ||
        !validTime(effectiveAt) || !validTime(expiresAt)) {
      throw Object.assign(new Error('Synthetic subscription intent is invalid.'), { code: 'INVALID_SUBSCRIPTION_INTENT' });
    }
    const start = Date.parse(effectiveAt);
    const end = Date.parse(expiresAt);
    if (start < Date.parse(EFFECTIVE_FROM) || end <= start || end - start > 366 * 24 * 60 * 60 * 1000) {
      throw Object.assign(new Error('Synthetic catalog effective dates are outside the allowed window.'), { code: 'INVALID_EFFECTIVE_WINDOW' });
    }
    const fingerprint = JSON.stringify([planCode, customerRef, effectiveAt, expiresAt, CATALOG_VERSION]);
    const prior = intents.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw Object.assign(new Error('Synthetic subscription idempotency conflict.'), { code: 'IDEMPOTENCY_CONFLICT' });
      return { intent: publicIntent(byId.get(prior.intentId)), duplicate: true };
    }
    const record = {
      intentId: `sandbox_sub_${crypto.randomUUID()}`, customerRef, plan_code: planCode,
      catalog_version: CATALOG_VERSION, effective_from: effectiveAt, expires_at: expiresAt,
      state: 'TEST_INTENT_PENDING', history: [{ action: 'TEST_INTENT_CREATED', at: effectiveAt }],
    };
    intents.set(idempotencyKey, { fingerprint, intentId: record.intentId });
    byId.set(record.intentId, record);
    return { intent: publicIntent(record), duplicate: false, intentId: record.intentId };
  }

  function canonicalEvent(event) {
    return JSON.stringify([event.eventId, event.intentId, event.planCode, event.catalogVersion, event.occurredAt, event.status]);
  }
  function signTestEvent(event) {
    return crypto.createHmac('sha256', secret).update(canonicalEvent(event)).digest('hex');
  }
  function acceptTestEvent(event, signature) {
    if (!event || typeof event !== 'object' || !/^sandbox:event:[A-Za-z0-9:_-]{1,64}$/.test(String(event.eventId || '')) ||
        event.status !== 'TEST_ACTIVATION' || !validTime(event.occurredAt)) {
      throw Object.assign(new Error('Synthetic subscription event is invalid.'), { code: 'INVALID_TEST_EVENT' });
    }
    if (!safeEqualHex(signTestEvent(event), signature)) throw Object.assign(new Error('Synthetic subscription event signature is invalid.'), { code: 'INVALID_TEST_SIGNATURE' });
    const record = byId.get(event.intentId);
    if (!record || record.plan_code !== event.planCode || record.catalog_version !== event.catalogVersion) {
      throw Object.assign(new Error('Synthetic subscription event does not match its intent.'), { code: 'TEST_EVENT_MISMATCH' });
    }
    const eventPayload = canonicalEvent(event);
    const priorPayload = eventIds.get(event.eventId);
    if (priorPayload !== undefined) {
      if (priorPayload !== eventPayload) throw Object.assign(new Error('Synthetic subscription event ID was reused with different content.'), { code: 'EVENT_ID_CONFLICT' });
      return { accepted: false, duplicate: true, intent: publicIntent(record) };
    }
    const at = Date.parse(event.occurredAt);
    if (record.state !== 'TEST_INTENT_PENDING' || at < Date.parse(record.effective_from) || at >= Date.parse(record.expires_at)) {
      return { accepted: false, duplicate: false, stale: true, intent: publicIntent(record) };
    }
    eventIds.set(event.eventId, eventPayload);
    record.state = 'TEST_ACTIVE';
    record.history.push({ action: 'TEST_EVENT_ACCEPTED', at: event.occurredAt });
    return { accepted: true, duplicate: false, intent: publicIntent(record) };
  }
  function cancelAtPeriodEnd(intentId, customerRef, at) {
    const record = byId.get(intentId);
    if (!record || record.customerRef !== customerRef) throw Object.assign(new Error('Synthetic subscription intent not found.'), { code: 'NOT_FOUND' });
    if (!/^sandbox:customer:[A-Z0-9_-]{1,32}$/.test(String(customerRef || ''))) throw Object.assign(new Error('Synthetic subscription intent not found.'), { code: 'NOT_FOUND' });
    if (!validTime(at)) throw Object.assign(new Error('Synthetic cancellation time is invalid.'), { code: 'INVALID_TEST_TIME' });
    if (record.state !== 'TEST_ACTIVE' || Date.parse(at) < Date.parse(record.effective_from) || Date.parse(at) >= Date.parse(record.expires_at)) return { accepted: false, intent: publicIntent(record) };
    record.state = 'TEST_CANCEL_AT_PERIOD_END';
    record.history.push({ action: 'TEST_CANCEL_SCHEDULED', at });
    return { accepted: true, intent: publicIntent(record) };
  }
  function expire(intentId, at) {
    const record = byId.get(intentId);
    if (!record) throw Object.assign(new Error('Synthetic subscription intent not found.'), { code: 'NOT_FOUND' });
    if (!validTime(at)) throw Object.assign(new Error('Synthetic expiry time is invalid.'), { code: 'INVALID_TEST_TIME' });
    if (!['TEST_ACTIVE', 'TEST_CANCEL_AT_PERIOD_END'].includes(record.state) || Date.parse(at) < Date.parse(record.expires_at)) {
      return { accepted: false, intent: publicIntent(record) };
    }
    record.state = 'TEST_EXPIRED';
    record.history.push({ action: 'TEST_EXPIRED', at });
    return { accepted: true, intent: publicIntent(record) };
  }
  return { createIntent, signTestEvent, acceptTestEvent, cancelAtPeriodEnd, expire };
}

function runQ011SubscriptionLifecycleSandbox() {
  const sandbox = createQ011SubscriptionSandbox({ secret: crypto.randomBytes(32) });
  const startsAt = '2026-11-15T00:00:00.000Z';
  const expiresAt = '2026-12-15T00:00:00.000Z';
  const first = sandbox.createIntent({ planCode: 'HOWDI_PLUS', customerRef: 'sandbox:customer:A', idempotencyKey: 'sandbox:subscription:a:01', effectiveAt: startsAt, expiresAt });
  const duplicate = sandbox.createIntent({ planCode: 'HOWDI_PLUS', customerRef: 'sandbox:customer:A', idempotencyKey: 'sandbox:subscription:a:01', effectiveAt: startsAt, expiresAt });
  let conflictRejected = false;
  try { sandbox.createIntent({ planCode: 'HOWDI_PREMIUM', customerRef: 'sandbox:customer:A', idempotencyKey: 'sandbox:subscription:a:01', effectiveAt: startsAt, expiresAt }); }
  catch (error) { conflictRejected = error.code === 'IDEMPOTENCY_CONFLICT'; }
  let beforeEffectiveRejected = false;
  try { sandbox.createIntent({ planCode: 'HOWDI_MEMBER', customerRef: 'sandbox:customer:B', idempotencyKey: 'sandbox:subscription:b:early', effectiveAt: '2026-10-31T23:59:59.000Z', expiresAt }); }
  catch (error) { beforeEffectiveRejected = error.code === 'INVALID_EFFECTIVE_WINDOW'; }
  const event = { eventId: 'sandbox:event:subscription:a:01', intentId: first.intentId, planCode: 'HOWDI_PLUS', catalogVersion: CATALOG_VERSION, occurredAt: startsAt, status: 'TEST_ACTIVATION' };
  const signature = sandbox.signTestEvent(event);
  const accepted = sandbox.acceptTestEvent(event, signature);
  const replay = sandbox.acceptTestEvent(event, signature);
  const cancellation = sandbox.cancelAtPeriodEnd(first.intentId, 'sandbox:customer:A', '2026-11-22T00:00:00.000Z');
  const expiry = sandbox.expire(first.intentId, '2026-12-16T00:00:00.000Z');
  const forgedRejected = (() => { try { sandbox.acceptTestEvent(event, '00'); return false; } catch (error) { return error.code === 'INVALID_TEST_SIGNATURE'; } })();
  const checks = [
    { id: 'canonical-plans', status: CANONICAL_PLANS.join(',') === 'HOWDI_MEMBER,HOWDI_PLUS,HOWDI_PREMIUM' ? 'PASS' : 'FAIL', detail: 'the rehearsal uses only the approved catalog identifiers' },
    { id: 'effective-date-version', status: beforeEffectiveRejected && first.intent.catalog_version === CATALOG_VERSION ? 'PASS' : 'FAIL', detail: 'an intent before the fixture catalog effective date is rejected' },
    { id: 'intent-idempotency', status: first.intent.plan_code === duplicate.intent.plan_code && duplicate.duplicate ? 'PASS' : 'FAIL', detail: 'identical intent replay resolves to one test-only intent' },
    { id: 'intent-conflict', status: conflictRejected ? 'PASS' : 'FAIL', detail: 'the same key cannot change the plan or intent payload' },
    { id: 'signed-test-event', status: accepted.accepted && accepted.intent.state === 'TEST_ACTIVE' ? 'PASS' : 'FAIL', detail: 'only a correctly signed fixture event advances the test-only state' },
    { id: 'event-replay', status: replay.duplicate ? 'PASS' : 'FAIL', detail: 'duplicate synthetic activation event is ignored' },
    { id: 'cancel-and-expiry-history', status: cancellation.accepted && cancellation.intent.state === 'TEST_CANCEL_AT_PERIOD_END' && expiry.accepted && expiry.intent.state === 'TEST_EXPIRED' && expiry.intent.event_count === 4 ? 'PASS' : 'FAIL', detail: 'scheduled cancellation and expiry are recorded in ephemeral history' },
    { id: 'organisation-entitlement-separation', status: expiry.intent.organisation_membership_granted === false && expiry.intent.organisation_capabilities.length === 0 ? 'PASS' : 'FAIL', detail: 'the test subscription never creates organisation membership or capabilities' },
    { id: 'no-real-entitlement-or-provider', status: expiry.intent.real_entitlement_applied === false && forgedRejected ? 'PASS' : 'FAIL', detail: 'the state is test-only; forged events fail and no provider is called' },
  ];
  const passed = checks.filter((item) => item.status === 'PASS').length;
  return {
    scenarioId: 'SUBSCRIPTION_LIFECYCLE',
    title: 'Q-011 subscription lifecycle rehearsal',
    summary: 'Uses the canonical plan identifiers in a process-local synthetic lifecycle. Signed fixture events, effective dates, cancellation and expiry are exercised without price, payment, database persistence, customer entitlement or organisation access.',
    metrics: { canonicalPlans: CANONICAL_PLANS.length, syntheticCatalogVersion: CATALOG_VERSION, intents: 1, duplicateRequests: duplicate.duplicate ? 1 : 0, acceptedTestEvents: accepted.accepted ? 1 : 0, duplicateEventsIgnored: replay.duplicate ? 1 : 0, cancellationTransitions: cancellation.accepted ? 1 : 0, expiryTransitions: expiry.accepted ? 1 : 0, realEntitlements: 0, organisationMembershipsGranted: 0, providerCalls: 0, persistedRecords: 0, failedChecks: checks.length - passed },
    checks,
    control: passed === checks.length ? 'PASS · synthetic lifecycle controls held; no live subscription changed' : 'FAIL · one or more synthetic lifecycle controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX',
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

module.exports = { CATALOG_VERSION, EFFECTIVE_FROM, createQ011SubscriptionSandbox, runQ011SubscriptionLifecycleSandbox };
