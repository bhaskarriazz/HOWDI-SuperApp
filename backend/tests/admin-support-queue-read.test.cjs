"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { listSupportQueue } = require("../admin-support-queue-read.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("support queue returns a bounded safe projection without internal identifiers or notes", async () => {
  const queries = [];
  const pool = { async query(sql) {
    queries.push(String(sql));
    return { rows: [{ id: 71, module: "learn", user_id: "user-uuid", reference_type: "booking", reference_id: "booking-uuid",
      subject: "Class support\u0000 request", priority: "high", status: "open", assigned_admin_user_id: "staff-uuid",
      sla_due_at: null, internal_notes: "private note", created_at: "2026-11-22T00:00:00Z", updated_at: "2026-11-22T00:00:00Z" }] };
  } };
  const items = await listSupportQueue(pool);
  assert.equal(queries.length, 1);
  assert.match(queries[0].trim(), /^SELECT\b/i);
  assert.match(queries[0], /LIMIT 100/);
  assert.deepEqual(items[0], { module: "LEARN", subject: "Class support request", priority: "HIGH", status: "OPEN",
    sla_due_at: null, created_at: "2026-11-22T00:00:00Z", updated_at: "2026-11-22T00:00:00Z" });
  const wire = JSON.stringify(items);
  for (const privateValue of ["user-uuid", "booking-uuid", "staff-uuid", "private note", "reference_id", "assigned_admin_user_id"]) assert.ok(!wire.includes(privateValue));
});

test("support queue access is staff-only and platform-scoped", () => {
  const read = classify("GET", "/api/admin/v165c/support");
  assert.equal(read.action, "support.case.read");
  assert.equal(read.staffOnly, true);
  assert.equal(read.platformOnly, true);
  const write = classify("POST", "/api/admin/v165c/support");
  assert.equal(write.action, "support.case.update");
  assert.equal(write.staffOnly, true);
  assert.equal(write.platformOnly, true);
});

test("support queue handler audits before reading and fails closed", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const start = source.indexOf('pathname==="/api/admin/v165c/support"');
  const end = source.indexOf("\n            }", start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.ok(route.indexOf("auditAdminSecurity") < route.indexOf("listSupportQueue"));
  assert.match(route, /required:true/);
  assert.match(route, /sendJSON\(res,503/);
  assert.match(route, /SUPPORT_QUEUE_UNAVAILABLE/);
});
