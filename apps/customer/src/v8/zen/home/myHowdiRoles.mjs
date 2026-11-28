const CHANGE_STATES = new Set(["CHANGES_REQUIRED", "INFO_REQUESTED", "NEEDS_INFORMATION"]);
const REVIEW_STATES = new Set(["PENDING", "SUBMITTED", "UNDER_REVIEW", "IN_REVIEW"]);
const CLOSED_STATES = new Set(["SUSPENDED", "EXPIRED", "REVOKED"]);

/** Classify only the server state and metadata; never infer a role grant in the client. */
export function classifyHowdiRole(role) {
  if (!role) return "available";
  const status = String(role.status || "").trim().toUpperCase();
  const onboarding = String(role.onboardingState || "").trim().toUpperCase();
  if (status === "ACTIVE") return "active";
  if (status === "REJECTED") return "rejected";
  if (CHANGE_STATES.has(onboarding)) return "changes-required";
  if (status === "APPROVED" || ["APPROVED", "VERIFICATION"].includes(onboarding)) return "approved-pending-activation";
  if (REVIEW_STATES.has(status)) return "in-review";
  if (CLOSED_STATES.has(status)) return "inactive";
  if (status === "AVAILABLE" || !status) return "available";
  return "unknown";
}

export function groupHowdiRoleEntries(entries = []) {
  const groups = {
    activePublic: [],
    activePrivate: [],
    activeVisibilityUnknown: [],
    changesRequired: [],
    inReview: [],
    approvedPendingActivation: [],
    rejected: [],
    inactive: [],
    available: [],
    unknown: [],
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
      "changes-required": "changesRequired",
      "in-review": "inReview",
      "approved-pending-activation": "approvedPendingActivation",
      rejected: "rejected",
      inactive: "inactive",
      available: "available",
      unknown: "unknown",
    }[group];
    groups[target].push(entry);
  }
  return groups;
}

export function howdiRoleStatusLabel(role) {
  const group = classifyHowdiRole(role);
  if (group === "active") return "Active";
  if (group === "changes-required") return "Changes requested";
  if (group === "in-review") return "In review";
  if (group === "approved-pending-activation") return "Approved · verification pending";
  if (group === "rejected") return "Not approved";
  if (group === "inactive") return String(role?.status || "Inactive").replaceAll("_", " ");
  if (group === "available") return "Not active";
  return "Status unavailable";
}

export function formatHowdiRoleDate(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

/** The current GET /api/my-howdi/roles contract returns application references via application.publicReference or applicationCode. */
export function howdiRoleApplicationReference(role) {
  const value = role?.applicationCode ?? role?.application_code ?? role?.application?.publicReference ?? role?.application?.reference;
  return typeof value === "string" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/i.test(value.trim()) && value.trim().length <= 80 ? value.trim() : null;
}
