"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { sharedSessionAllowed } = require("../admin-route-policy.cjs");
const { createAdminStaff } = require("../admin-staff.cjs");

test("shared Admin session allowlist is exact and method-bound", () => {
  for (const [method, path] of [
    ["GET", "/api/admin/staff/me"],
    ["GET", "/api/admin/categories"],
    ["POST", "/api/admin/staff/logout"],
  ]) assert.equal(sharedSessionAllowed(method, path), true, `${method} ${path}`);

  for (const [method, path] of [
    ["HEAD", "/api/admin/staff/me"],
    ["POST", "/api/admin/staff/me"],
    ["GET", "/api/admin/staff"],
    ["GET", "/api/admin/subcategories"],
    ["POST", "/api/admin/staff"],
    ["POST", "/api/admin/staff/1/suspend"],
    ["POST", "/api/admin/staff/logout/"],
    ["GET", "/api/admin/categories/"],
    ["PUT", "/api/admin/categories"],
    ["OPTIONS", "/api/admin/categories"],
  ]) assert.equal(sharedSessionAllowed(method, path), false, `${method} ${path}`);

  assert.equal(sharedSessionAllowed("GET", "/api/admin/categories?active=1"), true);
});

test("actual Admin route gate enforces shared-session allowlist before self or action shortcuts", async () => {
  const responses = [];
  const queries = [];
  const authzCalls = [];
  const staff = createAdminStaff({
    pool: { query: async (sql) => { queries.push(sql); return { rows: [], rowCount: 0 }; } },
    sendJSON: (_res, status, body) => responses.push({ status, body }),
    getBody: async () => ({}), getRequestIp: () => "127.0.0.1",
    adminTokenHash: (x) => String(x), newAdminSessionToken: () => "synthetic",
    getAdminSessionFromRequest: async () => null,
    authz: { can: async (...args) => { authzCalls.push(args); return { allowed: true }; } }, env: {},
  });
  const shared = { auth_method: "shared", id: "00000000-0000-4000-8000-000000000001", username: "test-shared" };
  for (const [method, path] of [["GET", "/api/admin/staff/me"], ["GET", "/api/admin/categories"], ["POST", "/api/admin/staff/logout"]]) {
    const ok = await staff.routeGate({ method, url: path, headers: {} }, {}, path, shared);
    assert.equal(ok, true, `${method} ${path}`);
  }
  for (const [method, path] of [["GET", "/api/admin/staff"], ["GET", "/api/admin/subcategories"], ["POST", "/api/admin/staff"], ["POST", "/api/admin/authz/check"]]) {
    const ok = await staff.routeGate({ method, url: path, headers: {} }, {}, path, shared);
    assert.equal(ok, false, `${method} ${path}`);
    assert.equal(responses.at(-1).status, 403);
    assert.equal(responses.at(-1).body.code, "SHARED_IDENTITY_NOT_AUTHORISED");
  }
  assert.deepEqual(authzCalls, [], "shared compatibility does not invoke grant or bypass logic");
  assert.ok(queries.every((sql) => /INSERT INTO howdi_staff_audit/.test(sql)), "denials only write denial-audit rows");
});
