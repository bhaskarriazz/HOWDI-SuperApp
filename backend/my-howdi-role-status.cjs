'use strict';

const STATUS_MAP = Object.freeze({
  draft: 'draft', new: 'pending_review', submitted: 'pending_review', pending: 'pending_review',
  in_review: 'under_review', under_review: 'under_review', review: 'under_review',
  info_requested: 'needs_information', changes_required: 'needs_information', correction_requested: 'needs_information',
  approved: 'approved', provisioned: 'approved', handed_over: 'approved', active: 'active',
  rejected: 'rejected', suspended: 'suspended', restricted: 'suspended', revoked: 'revoked',
  expired: 'expired', withdrawn: 'withdrawn', cancelled: 'withdrawn',
});

const DESTINATIONS = Object.freeze({
  VENDOR: { area: 'shop', view: 'vendor' }, WORKER: { area: 'works', view: 'become' },
  TEACHER: { area: 'learn', view: 'home' }, ORGANISATION: { area: 'myhowdi', view: 'overview' },
  SCHOOL: { area: 'myhowdi', view: 'overview' },
});

function canonicalApplicationStatus(sourceStatus) {
  const value = String(sourceStatus || '').trim().toLowerCase();
  return STATUS_MAP[value] || 'unknown';
}

function roleStatusForApplication(applicationStatus, activated) {
  if (activated) return 'ACTIVE';
  switch (applicationStatus) {
    case 'draft': return 'AVAILABLE';
    case 'needs_information': return 'NEEDS_INFORMATION';
    case 'rejected': return 'REJECTED';
    case 'suspended': return 'SUSPENDED';
    case 'revoked': return 'REVOKED';
    case 'expired': return 'EXPIRED';
    case 'approved': return 'APPROVED';
    case 'pending_review':
    case 'under_review': return 'PENDING';
    default: return 'UNKNOWN';
  }
}

function buildApplicationSummary(input = {}) {
  const role = String(input.role || '').trim().toUpperCase();
  const applicationStatus = canonicalApplicationStatus(input.sourceStatus);
  const activated = input.activated === true;
  const grantStatus = String(input.grantStatus || '').trim().toUpperCase();
  const accessSuspended = ['SUSPENDED', 'REVOKED', 'EXPIRED'].includes(grantStatus);
  const approved = input.approved === true || ['approved', 'active'].includes(applicationStatus);
  const correctionRequired = applicationStatus === 'needs_information';
  const canResubmit = !accessSuspended && input.canResubmit === true && ['needs_information', 'rejected', 'expired'].includes(applicationStatus);
  const destination = input.destination !== undefined ? input.destination : (DESTINATIONS[role] || null);
  let nextAction = null;
  if (destination && !accessSuspended) {
    if (activated) nextAction = { code: 'open_workspace', destination };
    else if (applicationStatus === 'draft') nextAction = { code: 'continue_application', destination };
    else if (correctionRequired) nextAction = canResubmit ? { code: 'provide_corrections', destination } : null;
    else if (['rejected', 'expired'].includes(applicationStatus) && canResubmit) nextAction = { code: 'resubmit_application', destination };
    else if (applicationStatus === 'approved') nextAction = { code: 'complete_verification', destination };
    else if (['pending_review', 'under_review'].includes(applicationStatus)) nextAction = { code: 'await_review', destination };
  }

  return {
    role,
    status: applicationStatus,
    sourceStatus: input.sourceStatus == null ? null : String(input.sourceStatus),
    publicReference: typeof input.publicReference === 'string' && input.publicReference.trim() ? input.publicReference.trim() : null,
    referenceType: input.referenceType || (input.publicReference ? 'application' : null),
    requestedAt: input.requestedAt || null,
    updatedAt: input.updatedAt || null,
    decidedAt: input.decidedAt || null,
    reviewProgress: input.reviewProgress || null,
    correctionRequired,
    reviewerReason: correctionRequired || applicationStatus === 'rejected' ? (input.applicantReason || null) : null,
    approved,
    activated,
    resubmissionEligible: canResubmit,
    nextAction,
  };
}

module.exports = { canonicalApplicationStatus, roleStatusForApplication, buildApplicationSummary };
