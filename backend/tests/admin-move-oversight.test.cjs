"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assertDisposablePreviewDatabase, readMoveOversight } = require("../admin-move-oversight.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("Move aggregates are SELECT-only, bounded to sanitized counts and reject the persistent preview database", async () => {
  const queries = [];
  let dbName = "howdi_b0_preview";
  const pool = { async query(sql) {
    const text = String(sql); queries.push(text);
    if (text.includes("current_database")) return { rows: [{ name: dbName }] };
    if (text.includes("FROM howdi_rides")) return { rows: [{ total: 5, requested: 1, accepted: 1, in_trip: 1, completed: 1, cancelled: 1, expired: 0 }] };
    if (text.includes("FROM howdi_ride_applications")) return { rows: [{ state: "submitted", total: 2 }, { state: "approved", total: 1 }] };
    if (text.includes("FROM howdi_ride_cases")) return { rows: [{ open: 1, closed: 2 }] };
    if (text.includes("FROM howdi_ride_zones")) return { rows: [{ vehicle_class: "Auto", paused: true, total: 1 }, { vehicle_class: "Private Internal", paused: false, total: 9 }] };
    throw new Error("Unexpected query");
  } };

  await assert.rejects(assertDisposablePreviewDatabase(pool), { code: "PREVIEW_DATABASE_REQUIRED" });
  assert.equal(queries.length, 1, "rejects target before querying any Move data");
  dbName = "cw2_q004_move_test_preview";
  queries.length = 0;
  const data = await readMoveOversight(pool);
  assert.equal(queries.length, 5);
  for (const sql of queries) assert.match(sql.trim(), /^SELECT\b/i);
  assert.deepEqual(data.rides, { total: 5, requested: 1, accepted: 1, in_trip: 1, completed: 1, cancelled: 1, expired: 0 });
  assert.deepEqual(data.applications, { submitted: 2, approved: 1 });
  assert.deepEqual(data.cases, { open: 1, closed: 2 });
  assert.deepEqual(data.zone_classes, [{ vehicle_class: "AUTO", paused: true, total: 1 }]);
  assert.equal(data.production_gate, "CLOSED");
  assert.equal(data.financial_operations, false);
  for (const hidden of ["customer_id", "driver_id", "user_id", "HR-", "reason", "payment_state", "PRIVATE INTERNAL"]) assert.ok(!JSON.stringify(data).includes(hidden));
});

test("Move oversight is staff-only and platform-scoped; mutations keep manage permission", () => {
  const read = classify("GET", "/api/admin/v8/rides/oversight");
  assert.equal(read.action, "rides.read");
  assert.equal(read.staffOnly, true);
  assert.equal(read.platformOnly, true);
  const write = classify("POST", "/api/admin/v8/rides/oversight");
  assert.equal(write.action, "rides.manage");
  assert.equal(write.staffOnly, true);
  assert.equal(write.platformOnly, true);
});

test("oversight validates database target before auditing and querying aggregates", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const marker = source.indexOf("ADMIN_MOVE_OVERSIGHT_VIEW");
  const start = source.lastIndexOf("if (await shopReviews.handle", marker);
  const end = source.indexOf("if (await ridesV8.handle", marker);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.ok(route.indexOf("assertDisposablePreviewDatabase") < route.indexOf("auditAdminSecurity"));
  assert.ok(route.indexOf("auditAdminSecurity") < route.indexOf("readMoveOversight"));
  assert.match(route, /ridesV8\.enabled\(\)/);
  assert.match(route, /viaSharedToken/);
});
