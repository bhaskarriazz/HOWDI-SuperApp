"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PATH, PREFLIGHT_SQL, safeCode, createAdminNotificationSummary } = require("../admin-notification-summary.cjs");
const { classify } = require("../admin-route-policy.cjs");

const staff = { auth_method: "staff", staff_id: 22, mfa_verified_at: "2026-11-22T00:00:00Z" };
const ready = { relation_exists: true, columns_exist: true, select_allowed: true, role_restricted: true, schema_create_denied: true, runtime_not_owner: true };
function response() { return { result: null, status(code) { this.code = code; return this; }, json(body) { this.result = { status: this.code, body }; return this; } }; }
function create({ gate = ready, can = { allowed: true } } = {}) {
  const calls = [];
  const audits = [];
  const pool = { async query(sql, values) {
    calls.push({ sql: String(sql), values });
    if (String(sql) === PREFLIGHT_SQL) return { rows: [gate] };
    if (String(sql).includes("GROUP BY module,type")) return { rows: [{ module: "CONNECT", type: "FOLLOW", is_read: false, count: 3, user_id: "hidden", title: "private", body: "secret", reference_id: "private-id" }] };
    if (String(sql).includes("COUNT(*)")) return { rows: [{ total: 8, unread: 3, read: 5 }] };
    return { rows: [{ module: "CONNECT", type: "FOLLOW", is_read: false, count: 3, user_id: "hidden", title: "private", body: "secret", reference_id: "private-id" }] };
  } };
  const api = createAdminNotificationSummary({ pool, authz: { can: async (session, action, scope) => session === staff && action === "platform.config.read" && scope.organizationId === null ? can : { allowed: false } },
    sendJSON: (res, status, body) => { res.result = { status, body }; }, audit: async (...args) => audits.push(args) });
  return { api, calls, audits };
}

test("notification activity API uses staff-only global platform config read", () => {
  const route = classify("GET", PATH);
  assert.deepEqual({ kind: route.kind, action: route.action, staffOnly: route.staffOnly, platformOnly: route.platformOnly },
    { kind: "action", action: "platform.config.read", staffOnly: true, platformOnly: true });
});

test("summary projection does not expose recipient, content or reference fields", async () => {
  const h = create();
  const res = response();
  await h.api.list({ adminSession: staff, query: { days: "7" } }, res);
  assert.equal(res.result.status, 200);
  assert.deepEqual(res.result.body.summary, { total: 8, unread: 3, read: 5 });
  assert.deepEqual(res.result.body.groups, [{ module: "CONNECT", type: "FOLLOW", is_read: false, count: 3 }]);
  assert.equal(res.result.body.delivery_status_available, false);
  assert.equal(res.result.body.templates_available, false);
  for (const secret of ["user_id", "private-id", "secret", "title", "body"]) assert.ok(!JSON.stringify(res.result.body).includes(secret));
  assert.equal(h.audits[0][2], "ADMIN_NOTIFICATION_ACTIVITY_VIEW");
  assert.equal(h.calls.length, 3);
  for (const call of h.calls.slice(1)) {
    assert.match(call.sql.trim(), /^SELECT\b/i);
    assert.doesNotMatch(call.sql, /user_id|title|body|reference_id|SELECT\s+id/i);
    assert.deepEqual(call.values, [7]);
  }
});

test("missing staff MFA, denied role and invalid windows fail before storage", async () => {
  const h = create();
  for (const session of [null, { ...staff, auth_method: "shared" }, { ...staff, mfa_verified_at: null }]) {
    const res = response();
    await h.api.list({ adminSession: session, query: {} }, res);
    assert.equal(res.result.status, 403);
  }
  const denied = create({ can: { allowed: false } });
  const deniedRes = response();
  await denied.api.list({ adminSession: staff, query: {} }, deniedRes);
  assert.equal(deniedRes.result.status, 403);
  assert.equal(denied.calls.length, 0);
  for (const days of ["0", "91", "abc"]) {
    const invalidRes = response();
    await h.api.list({ adminSession: staff, query: { days } }, invalidRes);
    assert.equal(invalidRes.result.status, 400);
  }
  assert.equal(h.calls.length, 0);
});

test("missing or unsafe schema/runtime access fails closed without auditing or reading", async () => {
  for (const gate of [{ ...ready, relation_exists: false }, { ...ready, runtime_not_owner: false }, { ...ready, schema_create_denied: false }]) {
    const h = create({ gate });
    const res = response();
    await h.api.list({ adminSession: staff, query: {} }, res);
    assert.equal(res.result.status, 503);
    assert.equal(h.calls.length, 1);
    assert.equal(h.audits.length, 0);
  }
});

test("audit failure prevents activity data from being returned", async () => {
  const h = create();
  h.api = createAdminNotificationSummary({ pool: { query: async () => ({ rows: [ready] }) }, authz: { can: async () => ({ allowed: true }) },
    sendJSON: (res, status, body) => { res.result = { status, body }; }, audit: async () => { throw new Error("audit unavailable"); } });
  const res = response();
  await h.api.list({ adminSession: staff, query: {} }, res);
  assert.equal(res.result.status, 503);
});

test("group labels containing email or long internal identifiers are replaced", () => {
  assert.equal(safeCode("TEAM@EXAMPLE.COM"), "OTHER");
  assert.equal(safeCode("INTERNAL_123456789"), "OTHER");
  assert.equal(safeCode("SHOP_ORDER"), "SHOP_ORDER");
});

test("only GET summary route is registered", () => {
  const h = create();
  const routes = [];
  h.api.register({ get: (...args) => routes.push(["GET", ...args]), post: (...args) => routes.push(["POST", ...args]) });
  assert.equal(routes.length, 1);
  assert.equal(routes[0][0], "GET");
  assert.equal(routes[0][1], PATH);
});
