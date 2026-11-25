'use strict';

// Ephemeral commission-rule review and calculation. No commercial rule is
// persisted and no transaction, fee, balance, or payout is created.
const crypto = require('node:crypto');
const ALLOWED_SERVICES = Object.freeze(['SHOP_ORDER', 'WORK_BOOKING', 'MOVE_RIDE']);
const MAX_TEST_RATE_BPS = 1000;
const MAX_TEST_BASIS_MINOR = 1000000000;
const fault = (message, code) => Object.assign(new Error(message), { code });

function validUtcInstant(value) {
  const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/);
  if (!match) return false;
  const date = new Date(value);
  const [, year, month, day, hour, minute, second, fraction = ''] = match;
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) &&
    date.getUTCDate() === Number(day) && date.getUTCHours() === Number(hour) && date.getUTCMinutes() === Number(minute) &&
    date.getUTCSeconds() === Number(second) && date.getUTCMilliseconds() === Number(fraction.padEnd(3, '0') || 0);
}

function createQ011CommissionRuleSandbox() {
  const rules = new Map();
  const byKey = new Map();
  const decisionEvents = new Map();
  const view = (rule) => Object.freeze({
    test_only: true,
    service: rule.service,
    currency: rule.currency,
    rate_bps: rule.rateBps,
    effective_at: rule.effectiveAt,
    state: rule.state,
    persistent_rule_created: false,
    financial_effect_minor: 0,
  });

  function propose({ service, currency, rateBps, effectiveAt, idempotencyKey, makerRef }) {
    if (!ALLOWED_SERVICES.includes(service) || currency !== 'INR' || !Number.isSafeInteger(rateBps) || rateBps < 1 || rateBps > MAX_TEST_RATE_BPS ||
        !validUtcInstant(effectiveAt) || !/^sandbox:commission:[A-Za-z0-9:_-]{1,64}$/.test(String(idempotencyKey || '')) ||
        !/^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(makerRef || ''))) {
      throw fault('Synthetic commission rule is invalid.', 'INVALID_TEST_COMMISSION_RULE');
    }
    const fingerprint = JSON.stringify([service, currency, rateBps, effectiveAt, makerRef]);
    const prior = byKey.get(idempotencyKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('Synthetic commission replay changed its rule.', 'IDEMPOTENCY_CONFLICT');
      return { rule: view(rules.get(prior.ref)), duplicate: true, ruleRef: prior.ref };
    }
    const ruleRef = `sandbox_commission_${crypto.randomUUID()}`;
    const rule = { ruleRef, service, currency, rateBps, effectiveAt, makerRef, state: 'TEST_AWAITING_REVIEW' };
    rules.set(ruleRef, rule);
    byKey.set(idempotencyKey, { fingerprint, ref: ruleRef });
    return { rule: view(rule), duplicate: false, ruleRef };
  }

  function review({ ruleRef, reviewerRef, decision, eventId }) {
    if (!/^sandbox:staff:[A-Z0-9_-]{1,24}$/.test(String(reviewerRef || '')) || !['APPROVE', 'REJECT'].includes(decision) ||
        !/^sandbox:event:commission:[A-Za-z0-9:_-]{1,64}$/.test(String(eventId || ''))) {
      throw fault('Synthetic commission review is invalid.', 'INVALID_TEST_COMMISSION_REVIEW');
    }
    const rule = rules.get(ruleRef);
    if (!rule) throw fault('Synthetic commission rule was not found.', 'NOT_FOUND');
    if (reviewerRef === rule.makerRef) return { accepted: false, duplicate: false, code: 'SELF_REVIEW_FORBIDDEN', rule: view(rule) };
    const fingerprint = JSON.stringify([ruleRef, reviewerRef, decision]);
    const prior = decisionEvents.get(eventId);
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw fault('Synthetic commission review replay changed its decision.', 'IDEMPOTENCY_CONFLICT');
      return { accepted: false, duplicate: true, rule: view(rule) };
    }
    if (rule.state !== 'TEST_AWAITING_REVIEW') return { accepted: false, duplicate: false, code: 'ALREADY_DECIDED', rule: view(rule) };
    decisionEvents.set(eventId, { fingerprint });
    rule.state = decision === 'APPROVE' ? 'TEST_APPROVED_NO_EFFECT' : 'TEST_REJECTED_NO_EFFECT';
    return { accepted: true, duplicate: false, rule: view(rule) };
  }

  function calculate({ ruleRef, basisMinor, currency, sourceRef }) {
    const rule = rules.get(ruleRef);
    if (!rule) throw fault('Synthetic commission rule was not found.', 'NOT_FOUND');
    if (rule.state !== 'TEST_APPROVED_NO_EFFECT') throw fault('Synthetic rule must pass review before calculation.', 'RULE_NOT_APPROVED');
    if (!Number.isSafeInteger(basisMinor) || basisMinor < 1 || basisMinor > MAX_TEST_BASIS_MINOR || currency !== rule.currency ||
        !/^sandbox:source:[A-Za-z0-9:_-]{1,64}$/.test(String(sourceRef || ''))) {
      throw fault('Synthetic commission basis is invalid.', 'INVALID_TEST_COMMISSION_BASIS');
    }
    const commissionMinor = Number((BigInt(basisMinor) * BigInt(rule.rateBps)) / 10000n);
    return Object.freeze({
      test_only: true,
      service: rule.service,
      currency,
      basis_minor: basisMinor,
      rate_bps: rule.rateBps,
      commission_minor: commissionMinor,
      remainder_minor: basisMinor - commissionMinor,
      posted: false,
      payout_created: false,
      balance_effect_minor: 0,
      persisted: false,
    });
  }

  return { propose, review, calculate };
}

function runQ011CommissionRuleRehearsal() {
  const sandbox = createQ011CommissionRuleSandbox();
  const input = { service: 'SHOP_ORDER', currency: 'INR', rateBps: 500, effectiveAt: '2026-11-22T00:00:00Z',
    idempotencyKey: 'sandbox:commission:shop:01', makerRef: 'sandbox:staff:MAKER1' };
  const first = sandbox.propose(input);
  const replay = sandbox.propose(input);
  let conflictRejected = false;
  try { sandbox.propose({ ...input, rateBps: 600 }); } catch (error) { conflictRejected = error.code === 'IDEMPOTENCY_CONFLICT'; }
  let capRejected = false;
  try { sandbox.propose({ ...input, idempotencyKey: 'sandbox:commission:over-cap', rateBps: MAX_TEST_RATE_BPS + 1 }); }
  catch (error) { capRejected = error.code === 'INVALID_TEST_COMMISSION_RULE'; }
  const self = sandbox.review({ ruleRef: first.ruleRef, reviewerRef: input.makerRef, decision: 'APPROVE', eventId: 'sandbox:event:commission:self' });
  const decisionInput = { ruleRef: first.ruleRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:commission:approved' };
  const approved = sandbox.review(decisionInput);
  const decisionReplay = sandbox.review(decisionInput);
  const calc = sandbox.calculate({ ruleRef: first.ruleRef, basisMinor: 9000, currency: 'INR', sourceRef: 'sandbox:source:shop-order:01' });
  const checks = [
    { id: 'commission-rule-validation', status: capRejected ? 'PASS' : 'FAIL', detail: 'unsupported synthetic commission rates are rejected by the sandbox bound' },
    { id: 'commission-rule-idempotency', status: replay.duplicate && conflictRejected ? 'PASS' : 'FAIL', detail: 'identical rule requests replay safely and changed replays fail' },
    { id: 'commission-rule-maker-checker', status: !self.accepted && self.code === 'SELF_REVIEW_FORBIDDEN' ? 'PASS' : 'FAIL', detail: 'rule maker cannot approve their own synthetic rule' },
    { id: 'commission-rule-review-replay', status: approved.accepted && decisionReplay.duplicate ? 'PASS' : 'FAIL', detail: 'a distinct checker approves once and duplicate review events have no second effect' },
    { id: 'commission-rule-arithmetic', status: calc.commission_minor === 450 && calc.remainder_minor === 8550 && calc.commission_minor + calc.remainder_minor === calc.basis_minor ? 'PASS' : 'FAIL', detail: 'integer basis-point calculation conserves the synthetic basis exactly' },
    { id: 'commission-no-posting', status: !calc.posted && !calc.payout_created && calc.balance_effect_minor === 0 && !calc.persisted ? 'PASS' : 'FAIL', detail: 'calculation creates no production rule, posting, payout, balance change, or stored record' },
  ];
  const passed = checks.filter((check) => check.status === 'PASS').length;
  return {
    scenarioId: 'COMMISSION_RULE_REVIEW',
    title: 'Q-011 commission rule review rehearsal',
    summary: 'Reviews a bounded synthetic basis-point rule with maker/checker and calculates one sample using integer arithmetic. It is not a real commission policy or financial posting.',
    checks,
    metrics: { testRules: 1, testRateBps: 500, sampleBasisMinor: 9000, sampleCommissionMinor: calc.commission_minor, providerCalls: 0, persistedRecords: 0, financialPostings: 0 },
    control: passed === checks.length ? 'PASS - synthetic commission review and arithmetic only; no posting' : 'FAIL - a synthetic commission control failed',
    evidenceType: 'EPHEMERAL_SYNTHETIC_SANDBOX',
    productionEvidence: false,
    persisted: false,
    providerCalls: 0,
    financialMovement: false,
  };
}

module.exports = { createQ011CommissionRuleSandbox, runQ011CommissionRuleRehearsal, MAX_TEST_RATE_BPS, MAX_TEST_BASIS_MINOR };
