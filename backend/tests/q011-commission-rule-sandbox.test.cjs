'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createQ011CommissionRuleSandbox, runQ011CommissionRuleRehearsal } = require('../q011-commission-rule-sandbox.cjs');

const input = Object.freeze({ service: 'SHOP_ORDER', currency: 'INR', rateBps: 500, effectiveAt: '2026-11-22T00:00:00Z',
  idempotencyKey: 'sandbox:commission:shop:01', makerRef: 'sandbox:staff:MAKER1' });

test('commission rule proposals accept only bounded sandbox services, rates and canonical timestamps', () => {
  const sandbox = createQ011CommissionRuleSandbox();
  const created = sandbox.propose(input);
  assert.equal(created.rule.state, 'TEST_AWAITING_REVIEW');
  assert.equal(created.rule.persistent_rule_created, false);
  assert.throws(() => sandbox.propose({ ...input, service: 'ALL_SERVICES' }), { code: 'INVALID_TEST_COMMISSION_RULE' });
  assert.throws(() => sandbox.propose({ ...input, rateBps: 1001 }), { code: 'INVALID_TEST_COMMISSION_RULE' });
  assert.throws(() => sandbox.propose({ ...input, effectiveAt: '2026-02-30T00:00:00Z' }), { code: 'INVALID_TEST_COMMISSION_RULE' });
});

test('commission rule maker/checker and idempotency guards reject self review and changed replays', () => {
  const sandbox = createQ011CommissionRuleSandbox();
  const first = sandbox.propose(input);
  const replay = sandbox.propose(input);
  assert.equal(replay.duplicate, true);
  assert.equal(replay.ruleRef, first.ruleRef);
  assert.throws(() => sandbox.propose({ ...input, rateBps: 600 }), { code: 'IDEMPOTENCY_CONFLICT' });
  const self = sandbox.review({ ruleRef: first.ruleRef, reviewerRef: input.makerRef, decision: 'APPROVE', eventId: 'sandbox:event:commission:self' });
  assert.equal(self.code, 'SELF_REVIEW_FORBIDDEN');
  const review = { ruleRef: first.ruleRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:commission:approve' };
  assert.equal(sandbox.review(review).accepted, true);
  assert.equal(sandbox.review(review).duplicate, true);
  assert.throws(() => sandbox.review({ ...review, decision: 'REJECT' }), { code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(sandbox.review({ ...review, reviewerRef: 'sandbox:staff:CHECKER2', eventId: 'sandbox:event:commission:late', decision: 'REJECT' }).code, 'ALREADY_DECIDED');
});

test('only an approved test rule calculates integer commissions and never posts or persists', () => {
  const sandbox = createQ011CommissionRuleSandbox();
  const rule = sandbox.propose(input);
  assert.throws(() => sandbox.calculate({ ruleRef: rule.ruleRef, basisMinor: 9000, currency: 'INR', sourceRef: 'sandbox:source:shop:01' }), { code: 'RULE_NOT_APPROVED' });
  sandbox.review({ ruleRef: rule.ruleRef, reviewerRef: 'sandbox:staff:CHECKER1', decision: 'APPROVE', eventId: 'sandbox:event:commission:approve' });
  const result = sandbox.calculate({ ruleRef: rule.ruleRef, basisMinor: 9000, currency: 'INR', sourceRef: 'sandbox:source:shop:01' });
  assert.equal(result.commission_minor, 450);
  assert.equal(result.remainder_minor, 8550);
  assert.equal(result.commission_minor + result.remainder_minor, result.basis_minor);
  assert.equal(result.posted, false);
  assert.equal(result.payout_created, false);
  assert.equal(result.balance_effect_minor, 0);
  assert.equal(result.persisted, false);
});

test('fixed commission scenario identifies itself as ephemeral and has no financial side effects', () => {
  const result = runQ011CommissionRuleRehearsal();
  assert.equal(result.scenarioId, 'COMMISSION_RULE_REVIEW');
  assert.equal(result.evidenceType, 'EPHEMERAL_SYNTHETIC_SANDBOX');
  assert.equal(result.metrics.sampleCommissionMinor, 450);
  assert.equal(result.metrics.financialPostings, 0);
  assert.equal(result.providerCalls, 0);
  assert.equal(result.persisted, false);
  assert.equal(result.financialMovement, false);
  assert.ok(result.checks.every((check) => check.status === 'PASS'));
});
