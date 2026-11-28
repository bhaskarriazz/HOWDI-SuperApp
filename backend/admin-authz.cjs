"use strict";
// ADM-SEC-002 Batch 2 — Admin authorisation foundation (default-deny RBAC, organisation scope, maker/checker primitives).
//  * A ROLE LABEL IS NOT A PERMISSION. Authority exists only as explicit rows in howdi_staff_grants (action + scope), looked up on every call
//    (no cache), so a grant change or suspension applies on the next request.
//  * Scope: organization_id NULL = platform/global grant; otherwise the grant only matches that organisation. A request for organisation X is
//    satisfied by a grant for X or by an explicit global grant — never by a grant for another organisation.
//  * Money-flagged actions are in the catalogue but DENIED (MONEY_DISABLED) and cannot be granted until HOWDI_ADMIN_MONEY_ENABLED=1, which nothing sets.
//  * Maker/checker: proposal and decision are different permissions held by different identities; the server refuses the same staff id,
//    the same session, an expired/decided request, an altered payload, and a decision outside the proposal's organisation.
// The templates below are PROVISIONAL (founder review pending). The organisation id is an opaque tenant id from the Organisation OS; its
// existence is not checked here (that database is separate and default-off).
const crypto = require("node:crypto");

// action -> { risk: standard|sensitive|money, money, checker (needs maker/checker), global_only (never org-scoped) }
const CATALOG = {
  "staff.read": { risk: "standard" }, "staff.invite": { risk: "sensitive" }, "staff.invite.founder": { risk: "sensitive", global_only: true },
  "staff.suspend": { risk: "sensitive" }, "staff.mfa.reset": { risk: "sensitive" }, "staff.reactivate": { risk: "sensitive" }, "staff.revoke": { risk: "sensitive" },
  "staff.manage.founder": { risk: "sensitive", global_only: true }, "staff.grant": { risk: "sensitive" }, "staff.grant.global": { risk: "sensitive", global_only: true },
  "audit.read": { risk: "standard" },
  "users.read.masked": { risk: "standard" }, "users.read.pii": { risk: "sensitive" },
  "support.case.read": { risk: "standard" }, "support.case.update": { risk: "standard" },
  "support.access.read": { risk: "standard" }, "support.access.request": { risk: "sensitive" },
  "orders.read": { risk: "standard" }, "shop.moderate": { risk: "standard" }, "content.moderate": { risk: "standard" },
  "learn.teacher.review": { risk: "standard" }, "learn.teacher.kyc": { risk: "sensitive" },
  "ops.config.change.initiate": { risk: "sensitive", checker: "ops.config.change.approve" }, "ops.config.change.approve": { risk: "sensitive" },
  "finance.read": { risk: "sensitive" },
  // FIN-CTRL-02 actions are explicit and platform-scoped. Listing an action here
  // does not grant it to any staff member; active grant rows remain authoritative.
  "finance.pricing.read": { risk: "sensitive", global_only: true },
  "finance.pricing.draft": { risk: "sensitive", global_only: true },
  "finance.pricing.review": { risk: "sensitive", global_only: true },
  "finance.pricing.approve": { risk: "sensitive", global_only: true },
  "finance.coupon.read": { risk: "sensitive", global_only: true },
  "finance.coupon.create": { risk: "sensitive", global_only: true },
  "finance.coupon.edit": { risk: "sensitive", global_only: true },
  "finance.coupon.review": { risk: "sensitive", global_only: true },
  "finance.coupon.approve": { risk: "sensitive", global_only: true },
  "finance.coupon.pause": { risk: "sensitive", global_only: true },
  // Batch 3 domain actions (non-money). *.read are standard; writes/management are sensitive.
  "catalog.read": { risk: "standard" }, "catalog.write": { risk: "sensitive" }, "orders.manage": { risk: "sensitive" }, "users.manage": { risk: "sensitive" },
  "vendors.review": { risk: "sensitive" }, "works.read": { risk: "standard" }, "works.manage": { risk: "sensitive" }, "learn.read": { risk: "standard" }, "learn.manage": { risk: "sensitive" },
  "rides.read": { risk: "standard" }, "rides.manage": { risk: "sensitive" }, "roles.review": { risk: "standard" }, "verification.review": { risk: "sensitive" },
  "platform.config.read": { risk: "standard" }, "platform.config.write": { risk: "sensitive" }, "org.admin": { risk: "sensitive" },
  // Approving a reviewer's staff-to-HOWDI identity link (Organisation review independence). Held only by independently authorised
  // supervisors; the module also requires staff.grant and that the approver is neither the person linked nor their identity verifier.
  "org.reviewer_identity.approve": { risk: "sensitive", global_only: true },
  "boost.read": { risk: "standard" }, "boost.review": { risk: "sensitive" }, "boost.manage": { risk: "sensitive" },
  "subscriptions.read": { risk: "standard" }, "subscriptions.change.initiate": { risk: "sensitive", checker: "subscriptions.change.approve" }, "subscriptions.change.approve": { risk: "sensitive" },
  "safety.read": { risk: "standard" }, "safety.manage": { risk: "sensitive" },
  "moderation.read": { risk: "standard", global_only: true }, "moderation.manage": { risk: "sensitive", global_only: true }, "moderation.assign": { risk: "sensitive", global_only: true },
  "vibes.admin.read": { risk: "standard" }, "vibes.admin.manage": { risk: "sensitive" },
  "finance.refund.initiate": { risk: "money", money: true, checker: "finance.refund.approve" }, "finance.refund.approve": { risk: "money", money: true },
  "finance.payout.initiate": { risk: "money", money: true, checker: "finance.payout.approve" }, "finance.payout.approve": { risk: "money", money: true },
  "hpay.manage": { risk: "money", money: true }, "settlement.run": { risk: "money", money: true },
};
// FIN-CTRL-02 actions are deliberately excluded from the provisional template
// list. Adding an action to the catalogue never auto-grants it by role label.
const FINANCE_CONTROL_ACTIONS = new Set([
  "finance.pricing.read", "finance.pricing.draft", "finance.pricing.review", "finance.pricing.approve",
  "finance.coupon.read", "finance.coupon.create", "finance.coupon.edit", "finance.coupon.review", "finance.coupon.approve", "finance.coupon.pause",
]);
const NONMONEY = Object.keys(CATALOG).filter((a) => !CATALOG[a].money && !FINANCE_CONTROL_ACTIONS.has(a));
const MONEY = Object.keys(CATALOG).filter((a) => CATALOG[a].money);
// Role metadata/reference matrix. `global` roles are platform-level; other roles are tied to ONE organisation at invite time.
// The actions arrays are documentation/test fixtures only and are never applied by role assignment.
const TEMPLATES = {
  founder: { global: true, actions: [...NONMONEY, ...MONEY] },
  super_admin: { global: true, actions: ["staff.read", "staff.invite", "staff.suspend", "staff.reactivate", "staff.revoke", "staff.mfa.reset", "staff.grant", "audit.read", "users.read.masked", "support.case.read", "support.case.update", "orders.read", "shop.moderate", "content.moderate", "learn.teacher.review", "ops.config.change.initiate", "catalog.read", "works.read", "learn.read", "rides.read", "roles.review", "platform.config.read", "vibes.admin.read", "orders.manage", "catalog.write", "works.manage", "learn.manage", "rides.manage", "vendors.review", "verification.review", "vibes.admin.manage", "boost.read", "boost.review", "boost.manage", "subscriptions.read", "subscriptions.change.initiate", "safety.read", "safety.manage", "moderation.read", "moderation.manage", "moderation.assign"] },
  operations: { global: false, actions: ["orders.read", "shop.moderate", "content.moderate", "learn.teacher.review", "support.case.read", "ops.config.change.initiate", "catalog.read", "works.read", "learn.read", "rides.read", "roles.review", "platform.config.read", "vibes.admin.read", "orders.manage", "catalog.write", "works.manage", "learn.manage", "rides.manage", "vendors.review", "vibes.admin.manage", "boost.read", "boost.review", "boost.manage", "subscriptions.read", "safety.read", "safety.manage"] },
  support: { global: false, actions: ["users.read.masked", "support.case.read", "support.case.update", "support.access.read", "support.access.request", "orders.read", "works.read"] },
  finance: { global: false, actions: ["finance.read", "subscriptions.read", "orders.read", "finance.refund.initiate", "finance.refund.approve", "finance.payout.initiate", "finance.payout.approve"] },
  reviewer: { global: false, actions: ["audit.read", "staff.read", "users.read.masked", "orders.read", "support.case.read", "finance.read", "catalog.read", "works.read", "learn.read", "vibes.admin.read", "boost.read", "subscriptions.read", "safety.read"] },
};
const moneyEnabled = (env = process.env) => String(env.HOWDI_ADMIN_MONEY_ENABLED || "") === "1";
const SHARED_BOOTSTRAP = new Set(["staff.read", "staff.invite"]);   // founder assignment always requires an individual Founder session
const APPROVAL_TTL_H = 24;
const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
const hashPayload = (payload) => digest("howdi:admin-approval:v2\0" + JSON.stringify(payload, (_key, value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
}));

function payloadHashMatches(payload, storedHash) {
  if (hashPayload(payload) === storedHash) return true;
  // Older proposals remain verifiable only when all top-level values are primitives.
  // The former global property list could omit data inside nested values.
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      Object.values(payload).some((value) => value !== null && typeof value === "object")) return false;
  return digest(JSON.stringify(payload, Object.keys(payload).sort())) === storedHash;
}

function createAdminAuthz({ pool, env = process.env, getOrgPool = () => null }) {
  // Organisation identity + status come ONLY from the authoritative Organisation OS records (howdi_org.howdi_org_tenants).
  // Unavailable / unknown / not-active => denied (fail closed). The lookup is never cached across requests.
  async function validateOrg(orgId) {
    let op = null; try { op = getOrgPool(); } catch { op = null; }
    if (!op) return { ok: false, reason: "ORG_VALIDATION_UNAVAILABLE" };
    try {
      const r = await op.query(`SELECT status FROM howdi_org.howdi_org_tenants WHERE id=$1`, [orgId]);
      if (!r.rows[0]) return { ok: false, reason: "ORG_NOT_FOUND" };
      return r.rows[0].status === "active" ? { ok: true } : { ok: false, reason: "ORG_NOT_ACTIVE" };
    } catch { return { ok: false, reason: "ORG_VALIDATION_UNAVAILABLE" }; }
  }
  const enforced = () => String(env.HOWDI_ADMIN_REQUIRE_STAFF || "") === "1";
  async function ensureSchema() {
    await pool.query(`ALTER TABLE howdi_staff ADD COLUMN IF NOT EXISTS organization_id BIGINT`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_staff_grants (
      id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), action VARCHAR(80) NOT NULL, organization_id BIGINT,
      granted_by_staff_id BIGINT, granted_by_shared BOOLEAN NOT NULL DEFAULT FALSE, granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ, revoked_by_staff_id BIGINT)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_staff_grants_active_uidx ON howdi_staff_grants(staff_id,action,COALESCE(organization_id,0)) WHERE revoked_at IS NULL`);
    await pool.query(`CREATE TABLE IF NOT EXISTS howdi_admin_approvals (
      id BIGSERIAL PRIMARY KEY, action VARCHAR(80) NOT NULL, organization_id BIGINT, payload JSONB NOT NULL DEFAULT '{}'::jsonb, payload_hash VARCHAR(64) NOT NULL,
      status VARCHAR(10) NOT NULL DEFAULT 'pending', maker_staff_id BIGINT NOT NULL REFERENCES howdi_staff(id), maker_session_id UUID,
      checker_staff_id BIGINT REFERENCES howdi_staff(id), checker_session_id UUID, decided_at TIMESTAMPTZ, decision_note VARCHAR(300),
      expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT howdi_admin_approvals_status_chk CHECK (status IN ('pending','approved','rejected','cancelled','expired')),
      CONSTRAINT howdi_admin_approvals_distinct_chk CHECK (checker_staff_id IS NULL OR checker_staff_id<>maker_staff_id))`);
  }
  // can(session, action, {organizationId}) -> {allowed, reason}
  async function can(session, action, { organizationId = null } = {}) {
    const def = CATALOG[action];
    if (!def) return { allowed: false, reason: "UNKNOWN_ACTION" };
    if (def.money && !moneyEnabled(env)) return { allowed: false, reason: "MONEY_DISABLED" };
    if (!session) return { allowed: false, reason: "NO_SESSION" };
    const org = organizationId == null ? null : Number(organizationId);
    if (org !== null && (!Number.isSafeInteger(org) || org <= 0)) return { allowed: false, reason: "BAD_SCOPE" };
    if (def.global_only && org !== null) return { allowed: false, reason: "GLOBAL_ONLY" };
    if (session.auth_method !== "staff") {
      if (!(SHARED_BOOTSTRAP.has(action) && !enforced())) return { allowed: false, reason: "SHARED_IDENTITY_NOT_AUTHORISED" };
      if (org !== null) { const v = await validateOrg(org); if (!v.ok) return { allowed: false, reason: v.reason }; }
      return { allowed: true, reason: "SHARED_BOOTSTRAP" };
    }
    if (org !== null) { const v = await validateOrg(org); if (!v.ok) return { allowed: false, reason: v.reason }; }
    const r = await pool.query(`SELECT g.organization_id FROM howdi_staff_grants g JOIN howdi_staff s ON s.id=g.staff_id
      WHERE g.staff_id=$1 AND g.action=$2 AND g.revoked_at IS NULL AND s.status='active' AND (g.organization_id IS NULL OR ($3::bigint IS NOT NULL AND g.organization_id=$3::bigint)) LIMIT 1`, [session.staff_id, action, org]);
    return r.rows[0] ? { allowed: true, reason: r.rows[0].organization_id == null ? "GLOBAL_GRANT" : "ORG_GRANT" } : { allowed: false, reason: "NO_GRANT" };
  }
  // organisations (and whether global) where the caller holds `action`; used to filter lists
  async function scopeOf(session, action) {
    if (!session || session.auth_method !== "staff") return { global: false, orgs: [] };
    if (CATALOG[action] && CATALOG[action].money && !moneyEnabled(env)) return { global: false, orgs: [] };
    const r = await pool.query(`SELECT g.organization_id FROM howdi_staff_grants g JOIN howdi_staff s ON s.id=g.staff_id WHERE g.staff_id=$1 AND g.action=$2 AND g.revoked_at IS NULL AND s.status='active'`, [session.staff_id, action]);
    return { global: r.rows.some((x) => x.organization_id == null), orgs: r.rows.filter((x) => x.organization_id != null).map((x) => Number(x.organization_id)) };
  }
  // ---- maker / checker
  async function propose(session, action, organizationId, payload) {
    const def = CATALOG[action];
    if (!def || !def.checker) return { error: "NOT_A_CHECKED_ACTION", status: 400 };
    const d = await can(session, action, { organizationId }); if (!d.allowed) return { error: d.reason, status: 403 };
    const clean = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
    if (JSON.stringify(clean).length > 4000) return { error: "PAYLOAD_TOO_LARGE", status: 400 };
    const row = (await pool.query(`INSERT INTO howdi_admin_approvals(action,organization_id,payload,payload_hash,maker_staff_id,maker_session_id,expires_at) VALUES($1,$2,$3::jsonb,$4,$5,$6,NOW()+($7||' hours')::interval) RETURNING *`,
      [action, organizationId == null ? null : Number(organizationId), JSON.stringify(clean), hashPayload(clean), session.staff_id, session.id, String(APPROVAL_TTL_H)])).rows[0];
    return { row };
  }
  async function decide(session, id, decision, note) {
    if (decision !== "approve" && decision !== "reject") return { error: "INVALID_DECISION", status: 400 };
    const a = (await pool.query(`SELECT * FROM howdi_admin_approvals WHERE id=$1`, [id])).rows[0];
    if (!a) return { error: "NOT_FOUND", status: 404 };
    const approveAction = CATALOG[a.action] && CATALOG[a.action].checker; if (!approveAction) return { error: "NOT_A_CHECKED_ACTION", status: 400 };
    const d = await can(session, approveAction, { organizationId: a.organization_id }); if (!d.allowed) return { error: d.reason, status: 403, audit: { action: a.action, approval: a.id } };
    if (Number(a.maker_staff_id) === Number(session.staff_id) || String(a.maker_session_id) === String(session.id)) return { error: "SELF_APPROVAL_FORBIDDEN", status: 403, audit: { action: a.action, approval: a.id } };
    if (!payloadHashMatches(a.payload, a.payload_hash)) return { error: "PAYLOAD_ALTERED", status: 409 };
    if (a.status !== "pending") return { error: "ALREADY_" + a.status.toUpperCase(), status: 409 };
    const to = decision === "approve" ? "approved" : "rejected";
    // Lock the exact reviewed version first. Check the database clock after acquiring that lock.
    const row = (await pool.query(`WITH locked AS MATERIALIZED (
      SELECT id,expires_at FROM howdi_admin_approvals
      WHERE id=$1 AND status='pending' AND maker_staff_id<>$3
        AND payload_hash=$6 AND payload=$7::jsonb AND action=$8
        AND organization_id IS NOT DISTINCT FROM $9::bigint
        AND maker_staff_id=$10 AND maker_session_id IS NOT DISTINCT FROM $11::uuid
        AND maker_session_id IS DISTINCT FROM $4::uuid
      FOR UPDATE
    ), decision AS MATERIALIZED (
      SELECT id,expires_at>clock_timestamp() AS live FROM locked
    )
    UPDATE howdi_admin_approvals a
      SET status=CASE WHEN d.live THEN $2 ELSE 'expired' END,
        checker_staff_id=CASE WHEN d.live THEN $3 ELSE NULL END,
        checker_session_id=CASE WHEN d.live THEN $4::uuid ELSE NULL END,
        decided_at=CASE WHEN d.live THEN clock_timestamp() ELSE NULL END,
        decision_note=CASE WHEN d.live THEN $5 ELSE NULL END
      FROM decision d WHERE a.id=d.id RETURNING a.*`, [
      id, to, session.staff_id, session.id, String(note || "").slice(0, 300) || null,
      a.payload_hash, JSON.stringify(a.payload), a.action, a.organization_id,
      a.maker_staff_id, a.maker_session_id,
    ])).rows[0];
    if (row?.status === "expired") return { error: "EXPIRED", status: 409 };
    return row ? { row } : { error: "ALREADY_DECIDED", status: 409 };
  }
  return { ensureSchema, can, scopeOf, propose, decide, moneyEnabled: () => moneyEnabled(env), enforced };
}
module.exports = { createAdminAuthz, CATALOG, TEMPLATES, NONMONEY, MONEY, hashPayload };
