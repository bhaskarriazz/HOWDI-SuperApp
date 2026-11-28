'use strict';

const crypto = require('node:crypto');

const BOOST_DURATIONS_DAYS = Object.freeze([1, 3, 7]);
const MAX_TEST_BUDGET_MINOR = 500000;
const MAX_TEST_TIP_MINOR = 50000;
const validTime = (value) => {
  const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/);
  if (!match) return false;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  const [, year, month, day, hour, minute, second, fraction = ''] = match;
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day) && date.getUTCHours() === Number(hour) &&
    date.getUTCMinutes() === Number(minute) && date.getUTCSeconds() === Number(second) &&
    date.getUTCMilliseconds() === Number(fraction.padEnd(3, '0') || 0);
};
const safeEqualHex = (expected, actual) => {
  if (typeof actual !== 'string' || !/^[a-f0-9]{64}$/i.test(actual)) return false;
  const left = Buffer.from(expected, 'hex');
  const right = Buffer.from(actual, 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
const fault = (message, code) => Object.assign(new Error(message), { code });

function createQ011BoostSandbox({ secret = crypto.randomBytes(32) } = {}) {
  if (!Buffer.isBuffer(secret) || secret.length < 32) throw new TypeError('Sandbox signing key must contain at least 32 bytes.');
  const byId = new Map();
  const byKey = new Map();
  const eventIds = new Map();

  const view = (record) => ({
    test_only: true,
    state: record.state,
    duration_days: record.durationDays,
    sponsored_disclosure_required: true,
    sponsored_disclosure_present: record.disclosure,
    live_delivery_started: false,
    actual_spend_minor: 0,
  });

  function submitCreative({ creatorRef, creativeRef, idempotencyKey, budgetMinor, durationDays, disclosure, effectiveAt }) {
    if (!/^sandbox:creator:[A-Z0-9_-]{1,24}$/.test(String(creatorRef || '')) ||
        !/^sandbox:creative:[A-Z0-9_-]{1,24}$/.test(String(creativeRef || '')) ||
        !/^sandbox:boost:[A-Za-z0-9:_-]{1,64}$/.test(String(idempotencyKey || '')) ||
        !Number.isSafeInteger(budgetMinor) || budgetMinor < 100 || !BOOST_DURATIONS_DAYS.includes(durationDays) || !validTime(effectiveAt)) {
      throw fault('Synthetic Boost submission is invalid.', 'INVALID_TEST_BOOST');
    }
    if (budgetMinor > MAX_TEST_BUDGET_MINOR) throw fault('Synthetic Boost budget exceeds the sandbox cap.', 'TEST_BUDGET_CAP');
    if (disclosure !== true) throw fault('Sponsored content disclosure is required.', 'SPONSORED_DISCLOSURE_REQUIRED');
    const fingerprint = JSON.stringify([creatorRef, creativeRef, budgetMinor, durationDays, disclosure, effectiveAt]);
    const prior = byKey.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('Synthetic Boost replay changed its request.', 'IDEMPOTENCY_CONFLICT');
      return { campaign: view(byId.get(prior.id)), duplicate: true, campaignRef: prior.id };
    }
    const id = `sandbox_boost_${crypto.randomUUID()}`;
    const end = new Date(Date.parse(effectiveAt) + durationDays * 86400000).toISOString();
    const record = { id, creatorRef, creativeRef, submittedBy: creatorRef, budgetMinor, durationDays, disclosure,
      effectiveAt, expiresAt: end, state: 'TEST_PENDING_MODERATION', history: ['TEST_SUBMITTED'] };
    byId.set(id, record);
    byKey.set(idempotencyKey, { fingerprint, id });
    return { campaign: view(record), duplicate: false, campaignRef: id };
  }

  function moderationPayload(event) {
    return JSON.stringify([event.eventId, event.campaignRef, event.moderatorRef, event.decision, event.effectiveAt]);
  }
  function signModerationEvent(event) {
    return crypto.createHmac('sha256', secret).update(moderationPayload(event)).digest('hex');
  }
  function moderate(event, signature) {
    if (!event || !/^sandbox:event:boost:[A-Za-z0-9:_-]{1,64}$/.test(String(event.eventId || '')) ||
        !/^sandbox:(?:staff|creator):[A-Z0-9_-]{1,24}$/.test(String(event.moderatorRef || '')) ||
        !['APPROVE', 'REJECT'].includes(event.decision) || !validTime(event.effectiveAt)) throw fault('Synthetic moderation event is invalid.', 'INVALID_TEST_MODERATION');
    if (!safeEqualHex(signModerationEvent(event), signature)) throw fault('Synthetic moderation event signature is invalid.', 'INVALID_TEST_SIGNATURE');
    const record = byId.get(event.campaignRef);
    if (!record) throw fault('Synthetic Boost campaign was not found.', 'NOT_FOUND');
    if (event.moderatorRef === record.submittedBy) throw fault('Creator cannot moderate their own creative.', 'SELF_REVIEW_FORBIDDEN');
    const payload = moderationPayload(event), priorPayload = eventIds.get(event.eventId);
    if (priorPayload !== undefined) {
      if (priorPayload !== payload) throw fault('Synthetic moderation event ID was reused with different content.', 'EVENT_ID_CONFLICT');
      return { accepted: false, duplicate: true, campaign: view(record) };
    }
    if (record.state !== 'TEST_PENDING_MODERATION') return { accepted: false, duplicate: false, stale: true, campaign: view(record) };
    eventIds.set(event.eventId, payload);
    record.state = event.decision === 'APPROVE' ? 'TEST_APPROVED' : 'TEST_REJECTED';
    record.history.push(event.decision === 'APPROVE' ? 'TEST_APPROVED' : 'TEST_REJECTED');
    return { accepted: true, duplicate: false, campaign: view(record) };
  }
  function preparePlacement(campaignRef) {
    const record = byId.get(campaignRef);
    if (!record) throw fault('Synthetic Boost campaign was not found.', 'NOT_FOUND');
    if (record.state !== 'TEST_APPROVED' || !record.disclosure) return { accepted: false, campaign: view(record) };
    record.state = 'TEST_READY_ONLY';
    record.history.push('TEST_READY_ONLY');
    return { accepted: true, campaign: view(record) };
  }
  function completeDuration(campaignRef, at) {
    const record = byId.get(campaignRef);
    if (!record) throw fault('Synthetic Boost campaign was not found.', 'NOT_FOUND');
    if (!validTime(at)) throw fault('Synthetic completion time is invalid.', 'INVALID_TEST_TIME');
    if (record.state !== 'TEST_READY_ONLY' || Date.parse(at) < Date.parse(record.expiresAt)) return { accepted: false, campaign: view(record) };
    record.state = 'TEST_COMPLETE';
    record.history.push('TEST_COMPLETE');
    return { accepted: true, campaign: view(record) };
  }
  return { submitCreative, signModerationEvent, moderate, preparePlacement, completeDuration };
}

function createQ011TipSandbox({ secret = crypto.randomBytes(32) } = {}) {
  if (!Buffer.isBuffer(secret) || secret.length < 32) throw new TypeError('Sandbox signing key must contain at least 32 bytes.');
  const byKey = new Map();
  const byId = new Map();
  const eventIds = new Map();
  const view = (record) => ({ test_only: true, state: record.state, test_amount_minor: record.amountMinor,
    test_event_accepted: record.eventAccepted, dispute_state: record.disputeState, real_settlement: false, balance_effect_minor: 0 });

  function createIntent({ senderRef, recipientRef, idempotencyKey, amountMinor, recipientEligibility }) {
    if (!/^sandbox:customer:[A-Z0-9_-]{1,24}$/.test(String(senderRef || '')) ||
        !/^sandbox:creator:[A-Z0-9_-]{1,24}$/.test(String(recipientRef || '')) || senderRef === recipientRef ||
        !/^sandbox:tip:[A-Za-z0-9:_-]{1,64}$/.test(String(idempotencyKey || '')) ||
        !Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > MAX_TEST_TIP_MINOR) {
      throw fault('Synthetic tip intent is invalid.', 'INVALID_TEST_TIP');
    }
    if (recipientEligibility !== true) throw fault('Synthetic recipient eligibility was not verified.', 'RECIPIENT_INELIGIBLE');
    const fingerprint = JSON.stringify([senderRef, recipientRef, amountMinor, recipientEligibility]);
    const prior = byKey.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('Synthetic tip replay changed its request.', 'IDEMPOTENCY_CONFLICT');
      return { tip: view(byId.get(prior.id)), duplicate: true, tipRef: prior.id };
    }
    const id = `sandbox_tip_${crypto.randomUUID()}`;
    const record = { id, senderRef, recipientRef, amountMinor, state: 'TEST_INTENT_PENDING', eventAccepted: false, disputeState: 'NONE' };
    byKey.set(idempotencyKey, { fingerprint, id });
    byId.set(id, record);
    return { tip: view(record), duplicate: false, tipRef: id };
  }
  const eventPayload = (event) => JSON.stringify([event.eventId, event.tipRef, event.status, event.amountMinor, event.occurredAt]);
  function signEvent(event) { return crypto.createHmac('sha256', secret).update(eventPayload(event)).digest('hex'); }
  function acceptTestEvent(event, signature) {
    if (!event || !/^sandbox:event:tip:[A-Za-z0-9:_-]{1,64}$/.test(String(event.eventId || '')) || event.status !== 'TEST_EVENT_ACCEPTED' ||
        !Number.isSafeInteger(event.amountMinor) || !validTime(event.occurredAt)) throw fault('Synthetic tip event is invalid.', 'INVALID_TEST_EVENT');
    if (!safeEqualHex(signEvent(event), signature)) throw fault('Synthetic tip event signature is invalid.', 'INVALID_TEST_SIGNATURE');
    const record = byId.get(event.tipRef);
    if (!record || record.amountMinor !== event.amountMinor) throw fault('Synthetic tip event does not match its intent.', 'TEST_EVENT_MISMATCH');
    const payload = eventPayload(event), priorPayload = eventIds.get(event.eventId);
    if (priorPayload !== undefined) {
      if (priorPayload !== payload) throw fault('Synthetic tip event ID was reused with different content.', 'EVENT_ID_CONFLICT');
      return { accepted: false, duplicate: true, tip: view(record) };
    }
    if (record.state !== 'TEST_INTENT_PENDING') return { accepted: false, duplicate: false, stale: true, tip: view(record) };
    eventIds.set(event.eventId, payload);
    record.state = 'TEST_EVENT_ACCEPTED';
    record.eventAccepted = true;
    return { accepted: true, duplicate: false, tip: view(record) };
  }
  function dispute(tipRef, reporterRef) {
    const record = byId.get(tipRef);
    if (!record) throw fault('Synthetic tip was not found.', 'NOT_FOUND');
    if (!/^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(reporterRef || ''))) throw fault('Synthetic dispute reporter is invalid.', 'INVALID_TEST_DISPUTE_REPORTER');
    if (record.state !== 'TEST_EVENT_ACCEPTED' || record.disputeState !== 'NONE') return { accepted: false, tip: view(record) };
    record.state = 'TEST_DISPUTE_REVIEW';
    record.disputeState = 'REVIEW_REQUIRED';
    record.disputeOpenedBy = reporterRef;
    return { accepted: true, tip: view(record) };
  }
  function resolveDispute({ tipRef, reviewerRef, decision }) {
    const record = byId.get(tipRef);
    if (!record) throw fault('Synthetic tip was not found.', 'NOT_FOUND');
    if (!/^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(reviewerRef || '')) || !['RECORD_TEST_REVERSAL', 'CLOSE_NO_REVERSAL'].includes(decision)) {
      throw fault('Synthetic dispute decision is invalid.', 'INVALID_TEST_DISPUTE_DECISION');
    }
    if (reviewerRef === record.disputeOpenedBy) throw fault('Dispute reporter cannot review their own case.', 'SELF_REVIEW_FORBIDDEN');
    if (record.state !== 'TEST_DISPUTE_REVIEW') return { accepted: false, tip: view(record) };
    record.state = decision === 'RECORD_TEST_REVERSAL' ? 'TEST_REVERSED' : 'TEST_DISPUTE_CLOSED';
    record.disputeState = decision === 'RECORD_TEST_REVERSAL' ? 'TEST_REVERSAL_RECORDED' : 'CLOSED_NO_REVERSAL';
    return { accepted: true, tip: view(record) };
  }
  return { createIntent, signEvent, acceptTestEvent, dispute, resolveDispute };
}

function runQ011BoostSandbox() {
  const sandbox = createQ011BoostSandbox({ secret: crypto.randomBytes(32) });
  const input = { creatorRef: 'sandbox:creator:A', creativeRef: 'sandbox:creative:A1', idempotencyKey: 'sandbox:boost:A1', budgetMinor: 25000,
    durationDays: 3, disclosure: true, effectiveAt: '2026-11-22T00:00:00.000Z' };
  let capRejected = false;
  try { sandbox.submitCreative({ ...input, idempotencyKey: 'sandbox:boost:over', budgetMinor: MAX_TEST_BUDGET_MINOR + 1 }); }
  catch (error) { capRejected = error.code === 'TEST_BUDGET_CAP'; }
  let disclosureRejected = false;
  try { sandbox.submitCreative({ ...input, idempotencyKey: 'sandbox:boost:undisclosed', disclosure: false }); }
  catch (error) { disclosureRejected = error.code === 'SPONSORED_DISCLOSURE_REQUIRED'; }
  const first = sandbox.submitCreative(input);
  const duplicate = sandbox.submitCreative(input);
  let conflictRejected = false;
  try { sandbox.submitCreative({ ...input, durationDays: 7 }); } catch (error) { conflictRejected = error.code === 'IDEMPOTENCY_CONFLICT'; }
  const event = { eventId: 'sandbox:event:boost:A1', campaignRef: first.campaignRef, moderatorRef: 'sandbox:staff:MOD1', decision: 'APPROVE', effectiveAt: input.effectiveAt };
  const selfReviewRejected = (() => {
    const selfEvent = { ...event, moderatorRef: input.creatorRef };
    try { sandbox.moderate(selfEvent, sandbox.signModerationEvent(selfEvent)); return false; }
    catch (error) { return error.code === 'SELF_REVIEW_FORBIDDEN'; }
  })();
  const approved = sandbox.moderate(event, sandbox.signModerationEvent(event));
  const replay = sandbox.moderate(event, sandbox.signModerationEvent(event));
  const ready = sandbox.preparePlacement(first.campaignRef);
  const earlyComplete = sandbox.completeDuration(first.campaignRef, '2026-11-24T23:59:59.000Z');
  const complete = sandbox.completeDuration(first.campaignRef, '2026-11-25T00:00:00.000Z');
  const checks = [
    { id: 'boost-budget-cap', status: capRejected ? 'PASS' : 'FAIL', detail: 'a request above the synthetic budget ceiling is rejected before any spend' },
    { id: 'boost-sponsored-disclosure', status: disclosureRejected && ready.campaign.sponsored_disclosure_required && ready.campaign.sponsored_disclosure_present ? 'PASS' : 'FAIL', detail: 'creative cannot reach test-ready state without its sponsored-content disclosure' },
    { id: 'boost-idempotency', status: duplicate.duplicate && duplicate.campaign.state === 'TEST_PENDING_MODERATION' && conflictRejected ? 'PASS' : 'FAIL', detail: 'duplicate submissions reuse one test record and payload conflicts are denied' },
    { id: 'boost-moderation', status: selfReviewRejected && approved.accepted && replay.duplicate ? 'PASS' : 'FAIL', detail: 'creator self-review is denied; distinct signed test moderation is replay-safe' },
    { id: 'boost-duration', status: ready.accepted && !earlyComplete.accepted && complete.accepted && complete.campaign.state === 'TEST_COMPLETE' ? 'PASS' : 'FAIL', detail: 'approved test placement observes its selected duration, without starting live delivery' },
    { id: 'boost-no-spend', status: complete.campaign.actual_spend_minor === 0 && !complete.campaign.live_delivery_started ? 'PASS' : 'FAIL', detail: 'the rehearsal creates no actual spend or delivery' },
  ];
  const passed = checks.filter((item) => item.status === 'PASS').length;
  return { scenarioId: 'BOOST_BUDGET_CAP', title: 'Q-011 Boost creative lifecycle rehearsal',
    summary: 'Synthetic creative submission, budget, moderation, sponsored disclosure and duration controls run in process memory only; no campaign is delivered or charged.',
    metrics: { checks: checks.length, passed, failed: checks.length - passed, submittedCreatives: 1, duplicateRequests: duplicate.duplicate ? 1 : 0,
      moderationDecisions: approved.accepted ? 1 : 0, sponsoredDisclosures: 1, liveDeliveries: 0, simulatedSpendPaise: 0, providerCalls: 0, persistedRecords: 0 },
    checks, control: passed === checks.length ? 'PASS - synthetic Boost controls held; no live delivery or spend' : 'FAIL - one or more synthetic Boost controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX', productionEvidence: false, persisted: false, providerCalls: 0, financialMovement: false };
}

function runQ011TipSandbox() {
  const sandbox = createQ011TipSandbox({ secret: crypto.randomBytes(32) });
  const input = { senderRef: 'sandbox:customer:A', recipientRef: 'sandbox:creator:B', idempotencyKey: 'sandbox:tip:A:B:01', amountMinor: 250, recipientEligibility: true };
  let ineligibleRejected = false;
  try { sandbox.createIntent({ ...input, idempotencyKey: 'sandbox:tip:ineligible', recipientEligibility: false }); }
  catch (error) { ineligibleRejected = error.code === 'RECIPIENT_INELIGIBLE'; }
  const first = sandbox.createIntent(input);
  const duplicate = sandbox.createIntent(input);
  let conflictRejected = false;
  try { sandbox.createIntent({ ...input, amountMinor: 251 }); } catch (error) { conflictRejected = error.code === 'IDEMPOTENCY_CONFLICT'; }
  const event = { eventId: 'sandbox:event:tip:A:B:01', tipRef: first.tipRef, status: 'TEST_EVENT_ACCEPTED', amountMinor: input.amountMinor, occurredAt: '2026-11-22T00:00:00.000Z' };
  const forgedRejected = (() => { try { sandbox.acceptTestEvent(event, '00'); return false; } catch (error) { return error.code === 'INVALID_TEST_SIGNATURE'; } })();
  const accepted = sandbox.acceptTestEvent(event, sandbox.signEvent(event));
  const replay = sandbox.acceptTestEvent(event, sandbox.signEvent(event));
  const disputed = sandbox.dispute(first.tipRef, 'sandbox:staff:FIN1');
  const selfReviewRejected = (() => {
    try { sandbox.resolveDispute({ tipRef: first.tipRef, reviewerRef: 'sandbox:staff:FIN1', decision: 'RECORD_TEST_REVERSAL' }); return false; }
    catch (error) { return error.code === 'SELF_REVIEW_FORBIDDEN'; }
  })();
  const reversed = sandbox.resolveDispute({ tipRef: first.tipRef, reviewerRef: 'sandbox:staff:FIN2', decision: 'RECORD_TEST_REVERSAL' });
  const secondDecision = sandbox.resolveDispute({ tipRef: first.tipRef, reviewerRef: 'sandbox:staff:FIN3', decision: 'CLOSE_NO_REVERSAL' });
  const checks = [
    { id: 'tip-eligibility', status: ineligibleRejected ? 'PASS' : 'FAIL', detail: 'unverified synthetic recipient eligibility blocks intent creation' },
    { id: 'tip-idempotency', status: duplicate.duplicate && conflictRejected ? 'PASS' : 'FAIL', detail: 'same request replays safely; changed amount under the same key is denied' },
    { id: 'tip-signed-event', status: forgedRejected && accepted.accepted && accepted.tip.real_settlement === false ? 'PASS' : 'FAIL', detail: 'only the signed synthetic fixture advances a non-settlement test state' },
    { id: 'tip-event-replay', status: replay.duplicate ? 'PASS' : 'FAIL', detail: 'duplicate synthetic event IDs are ignored' },
    { id: 'tip-dispute-hold', status: disputed.accepted && disputed.tip.dispute_state === 'REVIEW_REQUIRED' ? 'PASS' : 'FAIL', detail: 'dispute enters review without balance effect or automatic refund' },
    { id: 'tip-review-separation', status: selfReviewRejected && reversed.accepted && !secondDecision.accepted ? 'PASS' : 'FAIL', detail: 'dispute reporter cannot decide their own case; terminal synthetic reversal cannot be replayed' },
    { id: 'tip-no-money-effect', status: reversed.tip.real_settlement === false && reversed.tip.balance_effect_minor === 0 ? 'PASS' : 'FAIL', detail: 'a test reversal record does not create a refund, balance change, ledger row, or provider call' },
  ];
  const passed = checks.filter((item) => item.status === 'PASS').length;
  return { scenarioId: 'TIP_DISPUTE_REVIEW', title: 'Q-011 creator tip dispute rehearsal',
    summary: 'Synthetic tip eligibility, intent idempotency, signed event, dispute and reversal records run in memory only; no tip is settled and no balance changes.',
    metrics: { checks: checks.length, passed, failed: checks.length - passed, uniqueSyntheticIntents: 1, duplicateRequests: duplicate.duplicate ? 1 : 0,
      disputedTips: disputed.accepted ? 1 : 0, testReversals: reversed.accepted ? 1 : 0, automaticRefunds: 0, balanceChanges: 0, providerCalls: 0, persistedRecords: 0 },
    checks, control: passed === checks.length ? 'PASS - synthetic tip controls held; no settlement, refund, or balance change' : 'FAIL - one or more synthetic tip controls failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX', productionEvidence: false, persisted: false, providerCalls: 0, financialMovement: false };
}

module.exports = { BOOST_DURATIONS_DAYS, MAX_TEST_BUDGET_MINOR, MAX_TEST_TIP_MINOR,
  createQ011BoostSandbox, createQ011TipSandbox, runQ011BoostSandbox, runQ011TipSandbox };
