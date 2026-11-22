"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { projectFlagConfig, listModuleControls, listFeatureFlags } = require("../admin-platform-control-read.cjs");
const { createAdminServices } = require("../admin-services.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("platform control readers issue SELECT-only queries and omit config payloads and actor IDs", async () => {
  const calls = [];
  const pool = { async query(sql) {
    calls.push(String(sql));
    if (String(sql).includes("howdi_platform_module_controls_v165c")) return { rows: [
      { module: "CONNECT", enabled: true, maintenance_mode: false, maintenance_message: null, updated_at: "2026-11-22T00:00:00Z", updated_by: "secret-actor-id" },
      { module: "UNKNOWN_INTERNAL", enabled: true, maintenance_mode: false, maintenance_message: "private", updated_by: "hidden" },
    ] };
    if (String(sql).includes("howdi_platform_feature_flags_v165c")) return { rows: [
      { flag_key: "connect.feed", module: "CONNECT", enabled: false, updated_at: "2026-11-22T00:00:00Z", config: { rollout_percentage: 25, kill_switch: true, secret: "private-config" }, updated_by: "secret-actor-id" },
    ] };
    throw new Error("Unexpected query");
  } };
  const modules = await listModuleControls(pool);
  const flags = await listFeatureFlags(pool);
  assert.equal(modules.length, 1);
  assert.equal(modules[0].module, "CONNECT");
  assert.equal(flags[0].flag_key, "connect.feed");
  assert.equal(flags[0].rollout_percentage, 25);
  assert.equal(flags[0].kill_switch, true);
  const wire = JSON.stringify({ modules, flags });
  for (const secret of ["secret-actor-id", "private-config", "UNKNOWN_INTERNAL", "updated_by", "config"]) assert.ok(!wire.includes(secret));
  assert.equal(calls.length, 2);
  for (const sql of calls) assert.match(sql.trim(), /^SELECT\b/i);
});

test("feature-flag rollout and kill-switch config is strictly typed and bounded", () => {
  assert.deepEqual(projectFlagConfig({ rollout_percentage: 0, kill_switch: false, other: "hidden" }), { rollout_percentage: 0, kill_switch: false });
  assert.deepEqual(projectFlagConfig({ rollout_percentage: 101, kill_switch: "true" }), { rollout_percentage: null, kill_switch: null });
  assert.deepEqual(projectFlagConfig({ rollout_percentage: "50", kill_switch: false }), { rollout_percentage: null, kill_switch: false });
  assert.deepEqual(projectFlagConfig("not-json"), { rollout_percentage: null, kill_switch: null });
});

test("platform controls require staff and global platform grants", () => {
  for (const method of ["GET", "PUT", "PATCH", "POST", "DELETE"]) {
    const route = classify(method, "/api/admin/v165c/module-controls");
    assert.equal(route.kind, "action");
    assert.equal(route.staffOnly, true);
    assert.equal(route.platformOnly, true);
    assert.equal(route.action, method === "GET" ? "platform.config.read" : "platform.config.write");
  }
  const flags = classify("GET", "/api/admin/v165c/feature-flags");
  assert.equal(flags.staffOnly, true);
  assert.equal(flags.platformOnly, true);
});

test("all non-read platform-control methods fail closed before body parsing or database access", async () => {
  let bodyReads = 0;
  let queries = 0;
  const responses = [];
  const api = createAdminServices({
    pool: { query: async () => { queries += 1; throw new Error("platform-control mutation reached storage"); } },
    sendJSON: (_res, status, body) => { responses.push({ status, body }); },
    getBody: async () => { bodyReads += 1; throw new Error("platform-control mutation parsed a body"); },
    audit: async () => {}, actorOf: () => "synthetic-ops", authz: {},
  });
  const staff = { auth_method: "staff", username: "synthetic-ops" };
  const paths = [
    "/api/admin/v165c/module-controls/CONNECT",
    "/api/admin/v165c/feature-flags/connect.feed",
    "/api/admin/v165c/control-center/reconfigure",
    "/api/admin/v165c/capabilities/refresh",
  ];
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    for (const pathname of paths) {
      const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { responses.push({ status: this.code, body }); return this; } };
      assert.ok(await api.handle({ method, url: pathname }, res, pathname, staff), `${method} ${pathname} should be intercepted`);
      const last = responses.at(-1);
      assert.equal(last.status, 503);
      assert.equal(last.body.code, "PLATFORM_CONTROL_CHANGE_UNAVAILABLE");
    }
  }
  assert.equal(bodyReads, 0);
  assert.equal(queries, 0);
});

test("control-center no longer returns finance aggregates through platform.config.read", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const start = source.indexOf('app.get("/api/admin/v165c/control-center"');
  const end = source.indexOf('\n});', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.doesNotMatch(route, /howdi_admin_finance_queue_v165c|SUM\(amount\)|finance:/i);
});
