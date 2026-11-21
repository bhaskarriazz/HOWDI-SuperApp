"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { listLearningIncidents } = require("../admin-learning-incidents.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("incident projection is SELECT-only and omits internal relationship identifiers", async () => {
  const calls = [];
  const pool = { async query(sql) {
    calls.push(String(sql));
    return { rows: [{
      id: "incident-uuid", incident_code: "INC-104", booking_id: "booking-uuid",
      teacher_profile_id: "teacher-uuid", user_id: "customer-id", incident_type: "MISSED_CLASS",
      severity: "high", responsible_party: "review", reason: "Late\u0000 arrival",
      status: "open", resolution: null, created_at: "2026-11-22T00:00:00Z", resolved_at: null,
    }] };
  } };
  const items = await listLearningIncidents(pool);
  assert.equal(calls.length, 1);
  assert.match(calls[0].trim(), /^SELECT\b/i);
  assert.match(calls[0], /LIMIT 100/);
  assert.deepEqual(items[0], {
    case_ref: "INC-104", incident_type: "MISSED_CLASS", severity: "HIGH",
    responsible_party: "REVIEW", reason: "Late  arrival", status: "OPEN",
    resolution: null, created_at: "2026-11-22T00:00:00Z", resolved_at: null,
  });
  const wire = JSON.stringify(items);
  for (const internal of ["incident-uuid", "booking-uuid", "teacher-uuid", "customer-id", "booking_id", "teacher_profile_id", "user_id"]) {
    assert.ok(!wire.includes(internal));
  }
});

test("incident route is staff-only and platform-scoped, with read and update grants separated", () => {
  const read = classify("GET", "/api/admin/learn-earn/incidents");
  assert.deepEqual({ action: read.action, staffOnly: read.staffOnly, platformOnly: read.platformOnly }, {
    action: "support.case.read", staffOnly: true, platformOnly: true,
  });
  const write = classify("POST", "/api/admin/learn-earn/incidents/INC-104/resolve");
  assert.equal(write.action, "support.case.update");
  assert.equal(write.staffOnly, true);
  assert.equal(write.platformOnly, true);
});

test("Admin handler requires a security audit before querying and fails closed", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const start = source.indexOf('pathname==="/api/admin/learn-earn/incidents"');
  const end = source.indexOf("\n            }", start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.ok(route.indexOf("auditAdminSecurity") < route.indexOf("listLearningIncidents"));
  assert.match(route, /required:true/);
  assert.match(route, /sendJSON\(res,503/);
  assert.match(route, /INCIDENTS_UNAVAILABLE/);
});
