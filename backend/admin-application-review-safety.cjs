'use strict';

// Shared fail-closed reviewer/applicant conflict check for role-application decisions.
// `getReviewerIdentity` is the existing Admin staff-to-Customer identity resolver. It
// includes current and historical identity links; this helper never accepts a body ID.
async function checkReviewerIndependence(getReviewerIdentity, session, applicantUserId) {
  if (!applicantUserId || typeof getReviewerIdentity !== 'function' || !session) {
    return { ok: false, status: 503, code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE' };
  }
  try {
    const identity = await getReviewerIdentity(session);
    if (!identity || !Array.isArray(identity.userIds)) {
      return { ok: false, status: 503, code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE' };
    }
    if (identity.userIds.some((userId) => String(userId) === String(applicantUserId))) {
      return { ok: false, status: 403, code: 'REVIEWER_CONFLICT' };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 503, code: 'REVIEWER_INDEPENDENCE_UNAVAILABLE' };
  }
}

function isLegacyApplicationReviewable(status) {
  return ['new', 'in_review'].includes(String(status || '').trim().toLowerCase());
}

module.exports = { checkReviewerIndependence, isLegacyApplicationReviewable };
