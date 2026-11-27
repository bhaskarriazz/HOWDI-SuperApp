// The Admin v8 role-application API currently exposes only these review states.
// Keep the UI's filter vocabulary aligned with the server contract.
export const ROLE_APPLICATION_STATES = Object.freeze([
  { id: "submitted", label: "Pending review" },
  { id: "info_requested", label: "Needs information" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
]);

// Matches ROLE_FORMS in backend/learn-v8.cjs. Other vendor/worker/rider
// applications use separate lifecycle APIs and are intentionally not listed.
export const ROLE_APPLICATION_ROLES = Object.freeze([
  { id: "teacher", label: "Teacher" },
  { id: "institute", label: "Institute / College" },
  { id: "startup", label: "Startup" },
]);

export function buildRoleQueuePath({ status, role = "" } = {}) {
  const validStatus = ROLE_APPLICATION_STATES.some((item) => item.id === status) ? status : "submitted";
  const validRole = ROLE_APPLICATION_ROLES.some((item) => item.id === role) ? role : "";
  const query = new URLSearchParams({ status: validStatus });
  if (validRole) query.set("role", validRole);
  return `/api/admin/v8/roles/applications?${query.toString()}`;
}

export function filterRoleApplications(items, { role = "", query = "", sort = "oldest" } = {}) {
  const needle = String(query).trim().toLocaleLowerCase();
  const rows = (Array.isArray(items) ? items : []).filter((item) => {
    if (!item || typeof item !== "object" || typeof item.public_key !== "string") return false;
    if (role && item.role !== role) return false;
    if (!needle) return true;
    const name = item.applicant?.legal_name || item.applicant?.display_name || "";
    return [name, item.public_key, item.role, item.label].some((value) => String(value || "").toLocaleLowerCase().includes(needle));
  });
  const direction = sort === "newest" ? -1 : 1;
  const timestamp = (value) => {
    const parsed = Date.parse(value || "");
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return rows.sort((a, b) => direction * (timestamp(a.submitted_at) - timestamp(b.submitted_at)));
}

export function expectedApplicationStatus(decision) {
  return ({ approve: "approved", reject: "rejected", request_info: "info_requested" })[decision] || null;
}

export function validDecisionReason(decision, reason) {
  return decision === "approve" || (decision === "reject" || decision === "request_info") && String(reason || "").trim().length >= 5;
}
