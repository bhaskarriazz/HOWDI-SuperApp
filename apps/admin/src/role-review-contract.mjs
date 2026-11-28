export const ROLE_REVIEW_STATUSES = Object.freeze([
  ["submitted", "Pending review"],
  ["info_requested", "Information requested"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
]);
export const ROLE_REVIEW_ROLES = Object.freeze([
  ["teacher", "Teacher"],
  ["institute", "Institute / College"],
  ["startup", "Startup"],
]);

const ROLE_REFERENCE = /^RAP-[0-9A-F]{12}$/;
const DECISION_STATUS = Object.freeze({ approve: "approved", reject: "rejected", request_info: "info_requested" });

export function roleQueuePath({ status = "submitted", role = "all" } = {}) {
  if (!ROLE_REVIEW_STATUSES.some(([value]) => value === status)) throw new TypeError("Unsupported role application status.");
  const params = new URLSearchParams({ status });
  if (role !== "all") {
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(String(role))) throw new TypeError("Invalid role filter.");
    params.set("role", role);
  }
  return `/api/admin/v8/roles/applications?${params.toString()}`;
}

export function parseRoleApplicationQueue(data) {
  if (!data || !Array.isArray(data.items)) throw new TypeError("The role application queue response is invalid.");
  if (data.items.some((item) => !item || !ROLE_REFERENCE.test(String(item.public_key || "")))) {
    throw new TypeError("A role application is missing its verified public reference.");
  }
  return data.items;
}

function searchText(item) {
  const applicant = item.applicant || {};
  const fields = Object.values(item.fields || {}).filter((value) => ["string", "number", "boolean"].includes(typeof value));
  return [item.public_key, item.label, item.role, item.status, applicant.legal_name, applicant.display_name, applicant.public_handle, ...fields]
    .filter((value) => value !== undefined && value !== null)
    .join(" ")
    .toLocaleLowerCase();
}

export function pageRoleApplications(items, { query = "", sort = "oldest", page = 1, pageSize = 10 } = {}) {
  const needle = String(query).trim().toLocaleLowerCase();
  const filtered = items.filter((item) => !needle || searchText(item).includes(needle));
  const sorted = [...filtered].sort((a, b) => {
    if (sort === "name") {
      const an = String(a.applicant?.legal_name || a.applicant?.display_name || "").toLocaleLowerCase();
      const bn = String(b.applicant?.legal_name || b.applicant?.display_name || "").toLocaleLowerCase();
      return an.localeCompare(bn) || String(a.public_key).localeCompare(String(b.public_key));
    }
    const ad = Date.parse(a.submitted_at || "") || 0;
    const bd = Date.parse(b.submitted_at || "") || 0;
    return (sort === "newest" ? bd - ad : ad - bd) || String(a.public_key).localeCompare(String(b.public_key));
  });
  const safeSize = Math.max(1, Math.min(100, Number(pageSize) || 10));
  const pageCount = Math.max(1, Math.ceil(sorted.length / safeSize));
  const currentPage = Math.max(1, Math.min(pageCount, Number(page) || 1));
  const start = (currentPage - 1) * safeSize;
  return { items: sorted.slice(start, start + safeSize), total: sorted.length, page: currentPage, pageCount, pageSize: safeSize };
}

export function confirmedRoleDecision(data, publicReference, decision) {
  const app = data?.application;
  const expectedStatus = DECISION_STATUS[decision];
  if (!app || !expectedStatus || app.public_key !== publicReference || app.status !== expectedStatus || !Array.isArray(app.history)) return null;
  const hasAudit = app.history.some((event) => event?.action === expectedStatus && String(event.actor || "").toLocaleLowerCase().startsWith("admin"));
  return hasAudit ? app : null;
}

export function isRoleApplicationReference(value) {
  return ROLE_REFERENCE.test(String(value || ""));
}
