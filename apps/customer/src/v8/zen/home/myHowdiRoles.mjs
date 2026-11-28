const CHANGE_STATES = new Set(["NEEDS_INFORMATION", "CHANGES_REQUIRED", "INFO_REQUESTED", "CORRECTION_REQUIRED"]);
const REVIEW_STATES = new Set(["PENDING", "SUBMITTED", "PENDING_REVIEW", "UNDER_REVIEW", "IN_REVIEW"]);
const CLOSED_STATES = new Set(["SUSPENDED", "EXPIRED", "REVOKED"]);
const ROLE_STATUS_VALUES = new Set([
  "ACTIVE", "APPROVED", "PENDING", "SUBMITTED", "PENDING_REVIEW", "UNDER_REVIEW", "IN_REVIEW",
  "NEEDS_INFORMATION", "CHANGES_REQUIRED", "INFO_REQUESTED", "CORRECTION_REQUIRED", "REJECTED",
  "SUSPENDED", "EXPIRED", "REVOKED", "WITHDRAWN", "DRAFT", "AVAILABLE", "UNKNOWN",
]);
const APPLICATION_STATUS_VALUES = new Set([
  "draft", "pending_review", "under_review", "needs_information", "approved", "active",
  "rejected", "suspended", "revoked", "expired", "withdrawn", "unknown",
]);
const SOURCE_VALUES = new Set(["available", "schema_unavailable", "reference_registry_unavailable", "not_configured"]);
const EXPECTED_APPLICATION_SOURCES = ["rider", "learn", "organisation", "vendor", "worker", "teacher"];

const ROLE_ALIASES = Object.freeze({
  SELLER: "VENDOR", BUSINESS: "VENDOR", STUDENT: "LEARNER", INSTITUTE: "SCHOOL",
  ORGANIZATION: "ORGANISATION", ORG: "ORGANISATION",
});

function canonicalRoleCode(value) {
  const code = String(value || "").trim().toUpperCase();
  return ROLE_ALIASES[code] || code;
}

function safeText(value, max = 240) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : "";
}

function canonicalApplicationStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  return APPLICATION_STATUS_VALUES.has(status) ? status : "unknown";
}

function normalizeNextAction(action, roleCode) {
  if (!action || typeof action !== "object") return null;
  const code = String(action.code || "").trim().toLowerCase();
  const allowedCodes = new Set(["continue_application", "provide_corrections", "resubmit_application", "complete_verification", "await_review", "open_workspace"]);
  if (!allowedCodes.has(code)) return null;
  const destination = action.destination;
  if (!destination || typeof destination !== "object") return null;
  const area = safeText(destination.area, 40).toLowerCase();
  const view = safeText(destination.view, 60).toLowerCase();
  const verifiedDestinations = {
    VENDOR: [["shop", "vendor"]],
    WORKER: [["works", "become"]],
    TEACHER: [["learn", "home"]],
    SCHOOL: [["myhowdi", "overview"]],
    ORGANISATION: [["myhowdi", "overview"]],
  };
  const matches = (verifiedDestinations[canonicalRoleCode(roleCode)] || []).some(([a, v]) => a === area && v === view);
  if (!matches) return null;
  return { code, destination: { area, view } };
}

function normalizeApplication(application, roleCode, source = "role") {
  if (!application || typeof application !== "object" || Array.isArray(application)) return null;
  const code = canonicalRoleCode(application.role || application.requestedRole || roleCode);
  const status = canonicalApplicationStatus(application.status ?? application.sourceStatus);
  const publicReference = safeText(application.publicReference, 100) || null;
  const correctionRequired = application.correctionRequired === true || status === "needs_information";
  const resubmissionEligible = application.resubmissionEligible === true;
  let nextAction = normalizeNextAction(application.nextAction, code);
  const actionMatchesStatus = {
    continue_application: status === "draft",
    provide_corrections: status === "needs_information" && correctionRequired && resubmissionEligible,
    resubmit_application: ["rejected", "expired"].includes(status) && resubmissionEligible,
    complete_verification: status === "approved" && application.activated !== true,
    await_review: ["pending_review", "under_review"].includes(status),
    open_workspace: status === "active" && application.activated === true,
  };
  if (!nextAction || actionMatchesStatus[nextAction.code] !== true) nextAction = null;
  return {
    role: code,
    status,
    sourceStatus: safeText(application.sourceStatus, 100) || null,
    publicReference,
    referenceType: safeText(application.referenceType, 40) || null,
    requestedAt: application.requestedAt || null,
    updatedAt: application.updatedAt || null,
    decidedAt: application.decidedAt || null,
    reviewProgress: application.reviewProgress && typeof application.reviewProgress === "object" ? application.reviewProgress : null,
    correctionRequired,
    // This field is explicitly applicant-visible in C28. Never fall back to reviewer/admin notes.
    reviewerReason: safeText(application.reviewerReason, 1000) || null,
    approved: application.approved === true || status === "approved" || status === "active",
    activated: application.activated === true,
    resubmissionEligible,
    nextAction,
    _source: source,
  };
}

function roleStatusFromApplication(status) {
  return ({
    draft: "DRAFT", pending_review: "PENDING", under_review: "UNDER_REVIEW",
    needs_information: "NEEDS_INFORMATION", approved: "APPROVED", active: "UNKNOWN",
    rejected: "REJECTED", suspended: "SUSPENDED", revoked: "REVOKED", expired: "EXPIRED",
    withdrawn: "WITHDRAWN", unknown: "UNKNOWN",
  })[status] || "UNKNOWN";
}

function normalizeRole(role) {
  if (!role || typeof role !== "object" || Array.isArray(role)) return null;
  const code = canonicalRoleCode(role.code || role.role || role.requestedRole);
  if (!code) return null;
  const application = normalizeApplication(role.application, code, "role");
  const statusValue = String(role.status || "").trim().toUpperCase();
  let status = statusValue ? (ROLE_STATUS_VALUES.has(statusValue) ? statusValue : "UNKNOWN") : (application ? roleStatusFromApplication(application.status) : "AVAILABLE");
  // A C28 summary is additive, but it may not contradict the actual role grant.
  // New summaries require both the role grant and the backend's activated flag.
  const activeGrant = status === "ACTIVE" && (!application || application.activated === true);
  if (status === "ACTIVE" && application && !application.activated) status = "UNKNOWN";
  const legacyReason = safeText(role.rejectionReason, 1000);
  return {
    ...role,
    code,
    status,
    activeGrant,
    application,
    applicationExpanded: Boolean(application),
    reason: application ? application.reviewerReason || "" : legacyReason,
    publicBadge: typeof role.publicBadge === "boolean" ? role.publicBadge : null,
    description: safeText(role.description, 300),
    onboardingState: safeText(role.onboardingState, 80),
    mode: safeText(role.mode, 60),
    isPrimary: role.isPrimary === true,
    next: role.next || null,
    requestedAt: role.requestedAt || application?.requestedAt || null,
    decidedAt: role.decidedAt || application?.decidedAt || null,
    applicationReference: howdiRoleApplicationReference({ ...role, application }),
  };
}

function applicationSignature(application) {
  const role = canonicalRoleCode(application.role);
  if (application.publicReference) return `${role}|ref|${application.publicReference}`;
  return `${role}|${application.status}|${application.requestedAt || ""}|${application.updatedAt || ""}`;
}

/** Normalize additive C28 fields while preserving the pre-C28 roles-only response. */
export function normalizeHowdiRoleStatusPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.roles)) return null;
  if (payload.status && payload.status !== "success") return null;
  const byCode = {};
  for (const raw of payload.roles) {
    const role = normalizeRole(raw);
    if (!role) continue;
    byCode[role.code] = role;
  }

  const applications = [];
  const seen = new Set();
  const addApplication = (application) => {
    if (!application) return;
    const key = applicationSignature(application);
    if (seen.has(key)) return;
    seen.add(key);
    applications.push(application);
  };
  for (const role of Object.values(byCode)) addApplication(role.application);
  if (Array.isArray(payload.applications)) {
    for (const raw of payload.applications) {
      if (!raw || typeof raw !== "object") continue;
      addApplication(normalizeApplication(raw, raw.requestedRole || raw.role, "applications"));
    }
  }

  const sourcesProvided = Object.hasOwn(payload, "applicationSources");
  const applicationSources = {};
  if (sourcesProvided && payload.applicationSources && typeof payload.applicationSources === "object" && !Array.isArray(payload.applicationSources)) {
    for (const [key, value] of Object.entries(payload.applicationSources)) {
      const source = String(value || "").trim().toLowerCase();
      applicationSources[String(key).toLowerCase()] = SOURCE_VALUES.has(source) ? source : "unknown";
    }
  }
  if (sourcesProvided) {
    for (const key of EXPECTED_APPLICATION_SOURCES) if (!Object.hasOwn(applicationSources, key)) applicationSources[key] = "unknown";
    if (Object.keys(applicationSources).length === 0) applicationSources.unknown = "unknown";
  }
  const memberships = Array.isArray(payload.memberships) ? payload.memberships.filter((item) => item && typeof item === "object").map((item) => ({
    publicOrganisationCode: safeText(item.publicOrganisationCode, 100) || null,
    kind: safeText(item.kind, 40) || null,
    role: safeText(item.role, 50) || null,
    roleLabel: safeText(item.roleLabel, 100) || null,
    active: item.active === true,
  })) : [];
  return { byCode, applications, memberships, applicationSources, sourcesProvided };
}

/** Classify access only from an actual active role grant; application approval is never enough. */
export function classifyHowdiRole(role) {
  if (!role) return "available";
  const status = String(role.status || "").trim().toUpperCase();
  const onboarding = String(role.onboardingState || "").trim().toUpperCase();
  if (role.activeGrant === true || (status === "ACTIVE" && (!role.application || role.application.activated === true))) return "active";
  const appStatus = canonicalApplicationStatus(role.application?.status);
  if (appStatus === "unknown" && role.application) return "unknown";
  if (appStatus === "needs_information" || CHANGE_STATES.has(status) || CHANGE_STATES.has(onboarding)) return "changes-required";
  if (appStatus === "rejected" || status === "REJECTED") return "rejected";
  if (appStatus === "approved" || ["APPROVED", "VERIFICATION"].includes(onboarding) || status === "APPROVED") return "approved-pending-activation";
  if (appStatus === "under_review" || appStatus === "pending_review" || REVIEW_STATES.has(status)) return "in-review";
  if (["suspended", "expired", "revoked", "withdrawn"].includes(appStatus) || CLOSED_STATES.has(status) || status === "WITHDRAWN") return "inactive";
  if (status === "AVAILABLE" || status === "DRAFT" || !status) return "available";
  return "unknown";
}

export function classifyHowdiApplication(application) {
  const status = canonicalApplicationStatus(application?.status);
  if (status === "needs_information") return "changes-required";
  if (status === "rejected") return "rejected";
  if (["pending_review", "under_review"].includes(status)) return "in-review";
  if (status === "approved") return "approved-pending-activation";
  if (status === "active") return application?.activated === true ? "active" : "activation-unconfirmed";
  if (["suspended", "expired", "revoked", "withdrawn"].includes(status)) return "inactive";
  if (status === "draft") return "draft";
  return "unknown";
}

export function groupHowdiRoleEntries(entries = []) {
  const groups = {
    activePublic: [], activePrivate: [], activeVisibilityUnknown: [], changesRequired: [], inReview: [],
    approvedPendingActivation: [], rejected: [], inactive: [], available: [], unknown: [],
  };
  for (const entry of entries) {
    const group = classifyHowdiRole(entry.role);
    if (group === "active") {
      if (entry.role?.publicBadge === true) groups.activePublic.push(entry);
      else if (entry.role?.publicBadge === false) groups.activePrivate.push(entry);
      else groups.activeVisibilityUnknown.push(entry);
      continue;
    }
    const target = {
      "changes-required": "changesRequired", "in-review": "inReview", "approved-pending-activation": "approvedPendingActivation",
      rejected: "rejected", inactive: "inactive", available: "available", unknown: "unknown",
    }[group];
    groups[target].push(entry);
  }
  return groups;
}

export function howdiApplicationStatusLabel(application) {
  const group = classifyHowdiApplication(application);
  if (group === "changes-required") return application ? "Correction required" : "Changes requested";
  if (group === "in-review") return "Under review";
  if (group === "approved-pending-activation") return "Approved · not active";
  if (group === "rejected") return "Rejected";
  if (group === "inactive") return String(application?.status || "inactive").replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
  if (group === "draft") return "Draft";
  if (group === "activation-unconfirmed") return "Activation not confirmed";
  if (group === "active") return "Active";
  return "Status unavailable";
}

export function howdiRoleStatusLabel(role) {
  const group = classifyHowdiRole(role);
  if (group === "active") return "Active";
  if (group === "changes-required") return role?.application ? "Correction required" : "Changes requested";
  if (group === "in-review") return "Under review";
  if (group === "approved-pending-activation") return "Approved · not active";
  if (group === "rejected") return "Rejected";
  if (group === "inactive") return String(role?.status || role?.application?.status || "Inactive").replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
  if (group === "available") return "Not active";
  return "Status unavailable";
}

export function formatHowdiRoleDate(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

/** Show only references supplied by the backend; keep the legacy public applicationCode compatibility. */
export function howdiRoleApplicationReference(role) {
  const publicValue = role?.application?.publicReference ?? role?.publicReference;
  if (typeof publicValue === "string" && publicValue.trim() && publicValue.trim().length <= 100) return publicValue.trim();
  const value = role?.applicationCode ?? role?.application_code;
  return typeof value === "string" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/i.test(value.trim()) && value.trim().length <= 80 ? value.trim() : null;
}

export function howdiVerifiedNextAction(application) {
  return application?.nextAction || null;
}
