"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createOrgV8 } = require("../org/org-routes-v8.cjs");

const SPACES = {
  "1001:ORG-AAAAAA": { tenant_id: "11", public_code: "ORG-AAAAAA", kind: "store", bundle: "manager", capability: "orders.view" },
  "1001:ORG-AAAAAA:2": { tenant_id: "11", public_code: "ORG-AAAAAA", kind: "store", bundle: "manager", capability: "members.view" },
  "2001:ORG-BBBBBB": { tenant_id: "22", public_code: "ORG-BBBBBB", kind: "school", bundle: "employee", capability: "employee.read" },
  "2001:ORG-BBBBBB:2": { tenant_id: "22", public_code: "ORG-BBBBBB", kind: "school", bundle: "employee", capability: "attendance.self" },
};

function createHarness() {
  const calls = [];
  const db = {
    async asUser(userId, fn) {
      return fn({ async query(sql, params = []) {
        calls.push({ scope: "user", sql: String(sql), params });
        if (String(sql).includes("to_regclass")) return { rows: [{ ok: false }] };
        const rows = [];
        for (let i = 0; i < 3; i += 1) {
          const row = SPACES[`${userId}:${params[1]}${i ? `:${i + 1}` : ""}`];
          if (row) rows.push(row);
        }
        return { rows };
      } });
    },
    async asTenant(ctx, fn) {
      return fn({ async query(sql, params = []) {
        const text = String(sql); calls.push({ scope: "tenant", sql: text, params, tenantId: ctx.tenantId });
        if (text.includes("FROM howdi_org.howdi_org_capabilities")) {
          return { rows: [{ code: "attendance.self", description: "Own attendance" }, { code: "employee.read", description: "Read employees" }, { code: "members.view", description: "View members" }, { code: "orders.view", description: "View orders" }] };
        }
        if (text.includes("FROM howdi_org.howdi_org_role_bundles")) {
          return { rows: [{ code: "manager", label: "Manager", capability: "orders.view" }, { code: "employee", label: "Employee", capability: "attendance.self" }] };
        }
        throw new Error("Unexpected tenant query");
      } });
    },
  };
  const api = createOrgV8({
    pool: { async query() { return { rows: [] }; } },
    db,
    ready: async () => ({ ok: true }),
    viewer: async (req) => req.authenticatedAccount ? { id: req.authenticatedAccount } : null,
    resolveHandles: async () => new Map(),
    resolveHandle: async () => null,
  });
  return { api, calls };
}

async function get(api, account, space, extraHeaders = {}, query = "") {
  let response;
  const res = { headersSent: false, writeHead(status) { this.statusCode = status; this.headersSent = true; }, end(body) { response = { status: this.statusCode, json: JSON.parse(body) }; } };
  const req = { method: "GET", authenticatedAccount: account, headers: { "x-howdi-space": space, ...extraHeaders } };
  const handled = await api.handle(req, res, new URL(`http://localhost/api/v8/org/capabilities${query}`));
  assert.equal(handled, true);
  return response;
}

test("effective capabilities are derived from authenticated membership in the selected space", async () => {
  const { api, calls } = createHarness();
  const manager = await get(api, "1001", "ORG-AAAAAA");
  assert.equal(manager.status, 200);
  assert.deepEqual(manager.json, { status: "success", space: "ORG-AAAAAA", bundles: ["manager"], effective_capabilities: ["members.view", "orders.view"] });
  assert.ok(calls.some((call) => call.scope === "user" && call.params[0] === "1001" && call.params[1] === "ORG-AAAAAA"));

  const employee = await get(api, "2001", "ORG-BBBBBB", { "x-howdi-role": "owner", "x-org-capabilities": "members.manage,org.admin", "x-user-id": "1001" }, "?role=owner&user_id=1001");
  assert.equal(employee.status, 200);
  assert.deepEqual(employee.json.effective_capabilities, ["attendance.self", "employee.read"]);
  assert.deepEqual(employee.json.bundles, ["employee"]);
  assert.equal(employee.json.space, "ORG-BBBBBB");
  assert.doesNotMatch(JSON.stringify(employee.json), /members\.manage|org\.admin|1001|2001|tenant_id|user_id/);
});

test("a valid account cannot retrieve capabilities for a space where its membership is absent", async () => {
  const { api } = createHarness();
  const denied = await get(api, "2001", "ORG-AAAAAA");
  assert.equal(denied.status, 403);
  assert.equal(denied.json.code, "NOT_A_MEMBER");
});

test("missing selected and stored Space context fails closed", async () => {
  const { api } = createHarness();
  let response;
  const res = { headersSent: false, writeHead(status) { this.statusCode = status; this.headersSent = true; }, end(body) { response = { status: this.statusCode, json: JSON.parse(body) }; } };
  const req = { method: "GET", authenticatedAccount: "1001", headers: {} };
  // The mock has no persisted context; production resolves it from the account-scoped context table.
  await api.handle(req, res, new URL("http://localhost/api/v8/org/capabilities"));
  assert.equal(response.status, 400);
  assert.equal(response.json.code, "SPACE_REQUIRED");
});
