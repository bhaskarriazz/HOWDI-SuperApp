"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAdminStaff } = require("../admin-staff.cjs");

const REQUIRED_COLUMNS = {
  howdi_staff: ["id", "staff_code", "email", "display_name", "role", "status", "password_hash", "invite_token_hash", "invite_expires_at", "mfa_secret_enc", "mfa_pending_enc", "mfa_enrolled_at", "mfa_last_step", "failed_attempts", "locked_until", "organization_id"],
  howdi_staff_pending: ["id", "token_hash", "staff_id", "step", "tries", "expires_at", "used"],
  howdi_staff_audit: ["id", "at", "actor_staff_id", "actor_label", "session_id", "action", "target_staff_id", "organization_id", "ip_address", "metadata"],
  howdi_staff_recovery_codes: ["id", "staff_id", "code_hash", "key_id", "used_at"],
  howdi_break_glass_custodians: ["id", "staff_id", "designated_by", "designated_at", "expires_at", "revoked_at", "revoked_by"],
  howdi_admin_sessions: ["id", "username", "token_hash", "ip_address", "user_agent", "is_active", "created_at", "last_seen_at", "expires_at", "revoked_at", "revoked_reason", "staff_id", "auth_method", "mfa_verified_at"],
  howdi_admin_security_audit: ["id", "session_id", "username", "action", "method", "path", "ip_address", "metadata", "created_at"],
  howdi_staff_grants: ["id", "staff_id", "action", "organization_id", "granted_by_staff_id", "granted_by_shared", "granted_at", "revoked_at", "revoked_by_staff_id"],
  howdi_admin_approvals: ["id", "action", "organization_id", "payload", "payload_hash", "status", "maker_staff_id", "maker_session_id", "checker_staff_id", "checker_session_id", "decided_at", "decision_note", "expires_at", "created_at"],
};

function makeHarness({ grants = [], approverRole = "founder", approverHasGrant = true, custodian = true } = {}) {
  const queries = [];
  const writes = [];
  const now = new Date();
  const readinessRows = Object.entries(REQUIRED_COLUMNS).flatMap(([table_name, columns]) => columns.map((column_name) => ({ table_name, column_name })));
  const pool = {
    async query(sql, params = []) {
      const text = String(sql).trim();
      queries.push({ text, params });
      if (/^SELECT table_name,column_name/i.test(text)) return { rows: readinessRows };
      if (/^INSERT INTO howdi_staff_audit/i.test(text)) { writes.push(text); return { rows: [], rowCount: 1 }; }
      if (/^SELECT c\.id, c\.staff_id/i.test(text)) return { rows: [{ id: 1, staff_id: 2, staff_code: "STF-2" }] };
      if (/^SELECT 1 FROM howdi_break_glass_custodians/i.test(text)) return { rows: custodian ? [{ ok: 1 }] : [] };
      if (/^SELECT mfa_verified_at FROM howdi_admin_sessions/i.test(text)) return { rows: [{ mfa_verified_at: now }] };
      if (/^SELECT s\.id AS session_id, st\.id AS staff_id/i.test(text)) return { rows: [{ session_id: "approver-session", staff_id: 8, role: approverRole, staff_code: "STF-8", mfa_verified_at: now }] };
      if (/^SELECT \* FROM howdi_staff WHERE id=\$1/i.test(text)) return { rows: [{ id: Number(params[0]), status: "active", role: "operations" }] };
      if (/^(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP)\b/i.test(text)) writes.push(text);
      return { rows: [], rowCount: 0 };
    },
    async connect() { throw new Error("No client connection is expected in these denial-path tests."); },
  };
  const allowedStaffIds = new Set(grants.map(String));
  const authz = {
    async can(session, action, { organizationId } = {}) {
      assert.equal(action, "staff.manage.founder");
      assert.equal(organizationId, null);
      return allowedStaffIds.has(String(session.staff_id)) && (session.staff_id !== 8 || approverHasGrant)
        ? { allowed: true, reason: "GLOBAL_GRANT" }
        : { allowed: false, reason: "NO_GRANT" };
    },
  };
  const responses = [];
  const sendJSON = (_res, status, body) => { responses.push({ status, body }); };
  const service = createAdminStaff({
    pool, sendJSON, getBody: async (req) => req.body || {}, getRequestIp: () => "127.0.0.1",
    adminTokenHash: (token) => token, newAdminSessionToken: () => "unused",
    getAdminSessionFromRequest: async () => null, authz, env: { NODE_ENV: "production" },
  });
  const session = ({ id = "requester-session", staff_id = 7, staff_role = "founder" } = {}) => ({
    id, staff_id, staff_role, staff_code: `STF-${staff_id}`, auth_method: "staff", mfa_verified_at: now,
  });
  async function request(method, pathname, actor, body = {}) {
    const req = { method, url: pathname, headers: { "user-agent": "targeted-test" }, body };
    const res = {};
    const gate = await service.routeGate(req, res, pathname, actor);
    if (gate) await service.handle(req, res, pathname, actor);
    return responses.at(-1);
  }
  return { request, queries, writes, session, responses };
}

test("Founder role without staff.manage.founder cannot read break-glass custodians", async () => {
  const h = makeHarness();
  const response = await h.request("GET", "/api/admin/staff/break-glass/custodians", h.session());
  assert.equal(response.status, 403);
  assert.equal(h.queries.some((q) => /^SELECT c\.id, c\.staff_id/i.test(q.text)), false);
});

test("explicitly granted Founder can read break-glass custodians", async () => {
  const h = makeHarness({ grants: [7] });
  const response = await h.request("GET", "/api/admin/staff/break-glass/custodians", h.session());
  assert.equal(response.status, 200);
  assert.equal(h.queries.some((q) => /^SELECT c\.id, c\.staff_id/i.test(q.text)), true);
});

test("non-Founder cannot manage custodians even when holding the Founder action grant", async () => {
  const h = makeHarness({ grants: [7] });
  const response = await h.request("POST", "/api/admin/staff/break-glass/custodians", h.session({ staff_role: "operations" }), { staff_id: 9 });
  assert.equal(response.status, 403);
  assert.equal(h.queries.some((q) => /^SELECT mfa_verified_at FROM howdi_admin_sessions/i.test(q.text)), false);
  assert.equal(h.writes.every((sql) => /^INSERT INTO howdi_staff_audit/i.test(sql)), true);
});

test("Founder without the explicit grant cannot request a break-glass reset", async () => {
  const h = makeHarness();
  const response = await h.request("POST", "/api/admin/staff/99/break-glass", h.session(), { reason: "Approved account recovery", approver_token: "approver-token" });
  assert.equal(response.status, 403);
  assert.equal(h.queries.some((q) => /^SELECT 1 FROM howdi_break_glass_custodians/i.test(q.text)), false);
  assert.equal(h.writes.some((sql) => /howdi_staff(?:\s|$)|howdi_admin_sessions|howdi_staff_recovery_codes/i.test(sql) && !/^INSERT INTO howdi_staff_audit/i.test(sql)), false);
});

test("break-glass reset refuses a non-Founder approver with a custodian grant", async () => {
  const h = makeHarness({ grants: [7, 8], approverRole: "operations" });
  const response = await h.request("POST", "/api/admin/staff/99/break-glass", h.session(), { reason: "Approved account recovery", approver_token: "approver-token" });
  assert.equal(response.status, 403);
  assert.equal(h.queries.some((q) => /^SELECT \* FROM howdi_staff WHERE id=\$1/i.test(q.text)), false);
  assert.equal(h.writes.some((sql) => /howdi_staff(?:\s|$)|howdi_admin_sessions|howdi_staff_recovery_codes/i.test(sql) && !/^INSERT INTO howdi_staff_audit/i.test(sql)), false);
});

test("break-glass reset refuses a Founder approver without the explicit grant", async () => {
  const h = makeHarness({ grants: [7, 8], approverRole: "founder", approverHasGrant: false });
  const response = await h.request("POST", "/api/admin/staff/99/break-glass", h.session(), { reason: "Approved account recovery", approver_token: "approver-token" });
  assert.equal(response.status, 403);
  assert.equal(h.queries.some((q) => /^SELECT \* FROM howdi_staff WHERE id=\$1/i.test(q.text)), false);
});
