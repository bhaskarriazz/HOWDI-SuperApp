"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { BASE, PREFLIGHT_SQL, cleanRoute, incidentReference, projectIncident, createAdminRuntimeIncidents } = require("../admin-runtime-incidents.cjs");
const { classify } = require("../admin-route-policy.cjs");

const staff = { auth_method: "staff", staff_id: 71, staff_code: "STF-TEST", mfa_verified_at: "2026-11-22T00:00:00Z" };
function response() {
  return { result: null, status(code) { this.code = code; return this; }, json(body) { this.result = { status: this.code, body }; return this; } };
}
function gate(overrides = {}) {
  return { relation_exists: true, columns_exist: true, select_allowed: true, role_restricted: true,
    schema_create_denied: true, runtime_not_owner: true, ...overrides };
}

test("runtime incident route is a staff-only platform audit read", () => {
  const route = classify("GET", BASE);
  assert.deepEqual({ kind: route.kind, action: route.action, staffOnly: route.staffOnly, platformOnly: route.platformOnly },
    { kind: "action", action: "audit.read", staffOnly: true, platformOnly: true });
});

test("incident DTO omits message, metadata, request ID and internal identifiers", () => {
  const row = projectIncident({ event_type: "DB_AUTH_FAILURE", severity: "HIGH", route_path: "/api/orders/123?email=a@b.test",
    method: "POST", created_at: "2026-11-22T00:00:00Z", source_event_key: "3f0fefba-b809-4dcc-8954-849e53727e3f",
    request_id: "private-request", message: "email a@b.test", metadata: { user_id: 42 } });
  assert.deepEqual(row, { incident_ref: incidentReference("3f0fefba-b809-4dcc-8954-849e53727e3f"), event_type: "DB_AUTH_FAILURE", severity: "HIGH",
    route: "/api/orders/:ref", method: "POST", occurred_at: "2026-11-22T00:00:00Z" });
  for (const text of ["3f0fefba-b809-4dcc-8954-849e53727e3f", "private-request", "a@b.test", "user_id", "metadata", "message"]) assert.ok(!JSON.stringify(row).includes(text));
  assert.match(row.incident_ref, /^RI-[a-f0-9]{32}$/);
  assert.equal(incidentReference("internal-id"), null);
  assert.equal(cleanRoute("/api/profile/3f0fefba-b809-4dcc-8954-849e53727e3f"), "/api/profile/:ref");
  assert.equal(projectIncident({ event_type: "user@example.com", severity: "SECRET" }).event_type, "OTHER");
});

test("unauthenticated, non-staff or non-MFA sessions cannot read incident records", async () => {
  let queries = 0;
  const api = createAdminRuntimeIncidents({ pool: { query: async () => { queries += 1; return { rows: [] }; } },
    authz: { can: async () => ({ allowed: true }) }, sendJSON: (_req, status, body) => { _req.result = { status, body }; }, audit: async () => {} });
  for (const session of [null, { ...staff, auth_method: "shared" }, { ...staff, mfa_verified_at: null }]) {
    const res = {};
    await api.list({ adminSession: session, query: {} }, res);
    assert.equal(res.result.status, 403);
  }
  assert.equal(queries, 0);
});

test("authorization uncertainty and denial do not reach storage", async () => {
  let queries = 0;
  const api = createAdminRuntimeIncidents({ pool: { query: async () => { queries += 1; } },
    authz: { can: async () => ({ allowed: false, reason: "ORG_VALIDATION_UNAVAILABLE" }) },
    sendJSON: (res, status, body) => { res.result = { status, body }; }, audit: async () => {} });
  const res = {};
  await api.list({ adminSession: staff, query: {} }, res);
  assert.equal(res.result.status, 503);
  assert.equal(res.result.body.code, "AUTHORIZATION_UNAVAILABLE");
  assert.equal(queries, 0);
});

test("invalid filter values are rejected before queries", async () => {
  let queries = 0;
  const api = createAdminRuntimeIncidents({ pool: { query: async () => { queries += 1; } }, authz: { can: async () => ({ allowed: true }) },
    sendJSON: (res, status, body) => { res.result = { status, body }; }, audit: async () => {} });
  for (const query of [{ severity: "SECRET" }, { hours: "721" }, { limit: "101" }]) {
    const res = {};
    await api.list({ adminSession: staff, query }, res);
    assert.equal(res.result.status, 400);
  }
  assert.equal(queries, 0);
});

test("missing schema or unsafe runtime role fails closed before incident reads", async () => {
  let dataReads = 0;
  const api = createAdminRuntimeIncidents({ pool: { query: async (sql) => String(sql) === PREFLIGHT_SQL ? { rows: [gate({ runtime_not_owner: false })] } : (dataReads++, { rows: [] }) },
    authz: { can: async () => ({ allowed: true }) }, sendJSON: (res, status, body) => { res.result = { status, body }; }, audit: async () => {} });
  const res = {};
  await api.list({ adminSession: staff, query: {} }, res);
  assert.equal(res.result.status, 503);
  assert.equal(res.result.body.code, "INCIDENTS_UNAVAILABLE");
  assert.equal(dataReads, 0);
});

test("successful list is audited, bounded and selects no sensitive incident columns", async () => {
  const calls = [];
  const audits = [];
  const pool = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    if (String(sql) === PREFLIGHT_SQL) return { rows: [gate()] };
    if (String(sql).includes("COUNT(*)")) return { rows: [{ total: 3, high: 1, critical: 1 }] };
    return { rows: [{ source_event_key: "3f0fefba-b809-4dcc-8954-849e53727e3f", event_type: "AUTH_REJECTED", severity: "HIGH", route_path: "/api/auth/login/123", method: "POST", created_at: "2026-11-22T00:00:00Z",
      request_id: "private", message: "private", metadata: { email: "private@example.test" } }] };
  } };
  const api = createAdminRuntimeIncidents({ pool, authz: { can: async (session, action, scope) => ({ allowed: session === staff && action === "audit.read" && scope.organizationId === null }) },
    sendJSON: (res, status, body) => { res.result = { status, body }; }, audit: async (...args) => { audits.push(args); } });
  const res = {};
  await api.list({ adminSession: staff, query: { severity: "HIGH", hours: "24", limit: "10" } }, res);
  assert.equal(res.result.status, 200);
  assert.deepEqual(res.result.body.counts, { total: 3, high: 1, critical: 1 });
  assert.equal(res.result.body.incidents[0].route, "/api/auth/login/:ref");
  assert.match(res.result.body.incidents[0].incident_ref, /^RI-[a-f0-9]{32}$/);
  assert.equal(res.result.body.lifecycle, "READ_ONLY_EVENT_FEED");
  assert.equal(audits.length, 1);
  assert.equal(audits[0][2], "ADMIN_RUNTIME_INCIDENTS_VIEW");
  assert.equal(calls.length, 3);
  assert.ok(calls[1].sql.startsWith("SELECT"));
  assert.ok(calls[2].sql.startsWith("SELECT"));
  for (const call of calls.slice(1)) assert.doesNotMatch(call.sql, /request_id|message|metadata|user_id|token|password/i);
  assert.deepEqual(calls[2].values, [24, "HIGH", 10]);
});

test("audit failure prevents event data from being returned", async () => {
  let dataReads = 0;
  const api = createAdminRuntimeIncidents({ pool: { query: async (sql) => {
    if (String(sql) === PREFLIGHT_SQL) return { rows: [gate()] };
    dataReads += 1;
    return { rows: [] };
  } }, authz: { can: async () => ({ allowed: true }) }, sendJSON: (res, status, body) => { res.result = { status, body }; },
  audit: async () => { throw new Error("audit unavailable"); } });
  const res = {};
  await api.list({ adminSession: staff, query: {} }, res);
  assert.equal(res.result.status, 503);
  assert.equal(dataReads, 0);
});

test("registered interface exposes only GET", () => {
  const handlers = [];
  const api = createAdminRuntimeIncidents({ pool: { query: async () => ({ rows: [] }) }, authz: {}, sendJSON() {}, audit: async () => {} });
  api.register({ get: (...args) => handlers.push(["GET", ...args]), post: (...args) => handlers.push(["POST", ...args]), patch: (...args) => handlers.push(["PATCH", ...args]), delete: (...args) => handlers.push(["DELETE", ...args]) });
  assert.equal(handlers.length, 1);
  assert.equal(handlers[0][0], "GET");
  assert.equal(handlers[0][1], BASE);
});
