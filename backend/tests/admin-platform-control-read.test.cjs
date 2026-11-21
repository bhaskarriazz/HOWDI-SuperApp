"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { listModuleControls, listFeatureFlags } = require("../admin-platform-control-read.cjs");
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
      { flag_key: "connect.feed", module: "CONNECT", enabled: false, updated_at: "2026-11-22T00:00:00Z", config: { secret: "private-config" }, updated_by: "secret-actor-id" },
    ] };
    throw new Error("Unexpected query");
  } };
  const modules = await listModuleControls(pool);
  const flags = await listFeatureFlags(pool);
  assert.equal(modules.length, 1);
  assert.equal(modules[0].module, "CONNECT");
  assert.equal(flags[0].flag_key, "connect.feed");
  const wire = JSON.stringify({ modules, flags });
  for (const secret of ["secret-actor-id", "private-config", "UNKNOWN_INTERNAL", "updated_by", "config"]) assert.ok(!wire.includes(secret));
  assert.equal(calls.length, 2);
  for (const sql of calls) assert.match(sql.trim(), /^SELECT\b/i);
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

test("control-center no longer returns finance aggregates through platform.config.read", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const start = source.indexOf('app.get("/api/admin/v165c/control-center"');
  const end = source.indexOf('\n});', start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.doesNotMatch(route, /howdi_admin_finance_queue_v165c|SUM\(amount\)|finance:/i);
});
