'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const d = require('../finance-charge-coupon-domain.cjs');

function staff(staff_id, grants) { return { id: `00000000-0000-4000-8000-${String(staff_id).padStart(12, '0')}`, staff_id, auth_method: 'staff', mfa_verified_at: new Date().toISOString(), grants }; }
const sessions = {
  maker: staff(11, ['finance.pricing.draft', 'finance.pricing.review']),
  reviewer: staff(12, ['finance.pricing.review', 'finance.pricing.approve']),
  approver: staff(13, ['finance.pricing.approve']),
};
const auth = d.createFinanceAuthorizationService({
  resolveStaffSession: async reference => Object.values(sessions).find(row => row.id === reference) || sessions[reference],
  authorizeStaff: async (row, action, scope) => ({ allowed: scope.organizationId === null && row.grants.includes(action), reason: 'GLOBAL_GRANT' }),
  verifyFreshMfa: async () => true,
});
function charge() {
  return d.validateChargePolicyDraft({
    name: 'Platform service fee', code: 'PLATFORM_FEE', category: 'PLATFORM_SERVICE_FEE', calculationMethod: 'FIXED', fixedPaise: 125,
    currency: 'INR', calculationBasis: 'SERVICE_SUBTOTAL', scope: { countryCode: 'IN', stateRefs: [], cityRefs: [], verticals: ['SHOP'], serviceRefs: [], partnerRefs: [], productRefs: [] },
    chargeBearer: 'PLATFORM', merchantRef: null, settlementOwnerRef: null, taxStatus: 'PROFILE_REQUIRED', legalReference: null, providerReference: null,
    effectiveFrom: '2099-01-01T00:00:00.000Z', effectiveTo: null, version: 1, notes: 'Fixture proposal',
  }).policy;
}

test('maker, reviewer and approver identities survive persisted workflow snapshot/restore', async () => {
  const payload = charge();
  const makerActor = await auth.authorize('maker', 'finance.pricing.draft');
  const submitted = d.startFinanceReview({ kind: 'pricing', publicRef: 'FPR-0123456789ABCDEF0123456789ABCDEF', version: 1, payload, actor: makerActor });
  const persistedSubmitted = JSON.parse(JSON.stringify(d.snapshotFinanceWorkflow(submitted)));
  const restoredSubmitted = d.restoreFinanceWorkflow(persistedSubmitted);

  const makerReviewActor = await auth.authorize('maker', 'finance.pricing.review');
  assert.throws(() => d.reviewFinanceDraft(restoredSubmitted, makerReviewActor, 'PASS_TO_APPROVER'), error => error.code === 'MAKER_CANNOT_REVIEW');

  const reviewerActor = await auth.authorize('reviewer', 'finance.pricing.review');
  const reviewed = d.reviewFinanceDraft(restoredSubmitted, reviewerActor, 'PASS_TO_APPROVER');
  const restoredReviewed = d.restoreFinanceWorkflow(JSON.parse(JSON.stringify(d.snapshotFinanceWorkflow(reviewed))));
  const reviewerApproveActor = await auth.authorize('reviewer', 'finance.pricing.approve');
  assert.throws(() => d.approveFinanceDraft(restoredReviewed, reviewerApproveActor, 'APPROVE_INACTIVE'), error => error.code === 'MAKER_CHECKER_APPROVER_MUST_DIFFER');

  const approverActor = await auth.authorize('approver', 'finance.pricing.approve');
  const approved = d.approveFinanceDraft(restoredReviewed, approverActor, 'APPROVE_INACTIVE');
  assert.equal(approved.status, 'APPROVED_INACTIVE');
  assert.equal(approved.activationState, 'INACTIVE');
  assert.deepEqual(d.snapshotFinanceWorkflow(approved).participants, {
    maker: { staffKey: '11', sessionKey: sessions.maker.id },
    reviewer: { staffKey: '12', sessionKey: sessions.reviewer.id },
    approver: { staffKey: '13', sessionKey: sessions.approver.id },
    priorReview: null,
  });
});

test('pricing resubmission snapshots the returned workflow, preserves history and advances one version', async () => {
  const payload = charge();
  const makerActor = await auth.authorize('maker', 'finance.pricing.draft');
  const submitted = d.startFinanceReview({ kind: 'pricing', publicRef: 'FPR-ABCDEF0123456789ABCDEF0123456789', version: 1, payload, actor: makerActor });
  const reviewerActor = await auth.authorize('reviewer', 'finance.pricing.review');
  const changesRequested = d.reviewFinanceDraft(submitted, reviewerActor, 'REQUEST_CHANGES', 'Clarify the policy note.');
  const persisted = JSON.parse(JSON.stringify(d.snapshotFinanceWorkflow(changesRequested)));
  const restored = d.restoreFinanceWorkflow(persisted);
  const correction = { ...payload, name: 'Updated platform service fee', version: 2 };
  delete correction.status;
  const resubmitted = d.resubmitFinanceDraft(restored, await auth.authorize('maker', 'finance.pricing.draft'), correction, { now: new Date('2026-11-28T10:00:00.000Z') });

  assert.equal(resubmitted.workflow.status, 'SUBMITTED_FOR_REVIEW');
  assert.equal(resubmitted.workflow.version, 2);
  assert.equal(resubmitted.workflow.supersedesVersion, 1);
  assert.equal(resubmitted.priorVersionImmutable, true);
  const snapshot = d.snapshotFinanceWorkflow(resubmitted.workflow);
  assert.equal(snapshot.participants.maker.staffKey, '11');
  assert.equal(snapshot.participants.reviewer, null);
  assert.equal(snapshot.participants.priorReview.reason, 'Clarify the policy note.');
});
