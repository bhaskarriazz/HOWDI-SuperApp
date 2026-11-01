"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../admin-route-policy.cjs");
const { requireAdminRouteGate } = require("../admin-route-gate.cjs");

test("shared Admin compatibility is exact and method-bound", () => {
  for (const [method, path] of [
    ["GET", "/api/admin/staff/me"],
    ["GET", "/api/admin/categories"],
    ["POST", "/api/admin/staff/logout"],
  ]) assert.equal(policy.sharedSessionAllowed(method, path), true, `${method} ${path}`);
  for (const [method, path] of [
    ["HEAD", "/api/admin/staff/me"], ["POST", "/api/admin/staff/me"],
    ["GET", "/api/admin/staff"], ["GET", "/api/admin/subcategories"],
    ["POST", "/api/admin/staff"], ["POST", "/api/admin/staff/1/suspend"],
    ["POST", "/api/admin/staff/logout/"], ["GET", "/api/admin/categories/"],
    ["PUT", "/api/admin/categories"], ["OPTIONS", "/api/admin/categories"],
  ]) assert.equal(policy.sharedSessionAllowed(method, path), false, `${method} ${path}`);
  assert.equal(policy.sharedSessionAllowed("GET", "/api/admin/categories?active=1"), true);
});

test("Admin route dispatch fails closed when route-gate wiring is absent", async () => {
  const calls = [];
  const allowed = await requireAdminRouteGate({ adminStaff: null, req: {}, res: {}, pathname: "/api/admin/categories", session: {},
    sendJSON: (_res, status, body) => calls.push({ status, body }) });
  assert.equal(allowed, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].status, 503);
  assert.equal(calls[0].body.code, "ADMIN_AUTHZ_UNAVAILABLE");
});

test("Admin route dispatch fails closed when authorization evaluation throws", async () => {
  const calls = [];
  const allowed = await requireAdminRouteGate({ adminStaff: { routeGate: async () => { throw new Error("synthetic failure"); } },
    req: {}, res: {}, pathname: "/api/admin/categories", session: {},
    sendJSON: (_res, status, body) => calls.push({ status, body }) });
  assert.equal(allowed, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].status, 503);
  assert.equal(calls[0].body.code, "ADMIN_AUTHZ_UNAVAILABLE");
});

test("Admin route dispatch propagates allow and deny results", async () => {
  const req = {}, res = {}, session = { auth_method: "staff" };
  assert.equal(await requireAdminRouteGate({ adminStaff: { routeGate: async (...args) => args[0] === req && args[1] === res && args[3] === session },
    req, res, pathname: "/api/admin/categories", session, sendJSON: () => assert.fail("unexpected response") }), true);
  assert.equal(await requireAdminRouteGate({ adminStaff: { routeGate: async () => false },
    req, res, pathname: "/api/admin/categories", session, sendJSON: () => assert.fail("unexpected response") }), false);
});
