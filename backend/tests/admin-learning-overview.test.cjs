"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { getLearningOverview } = require("../admin-learning-overview.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("overview aggregates only counts and returns no record or financial fields", async () => {
  const calls = [];
  const fixtures = [
    { total: "5", active: 4, published: 3, unpublished: 2 },
    { total: 40, enrolled: 12, in_progress: 10, completed: 18 },
    { total: 6, submitted: 1, under_review: 1, approved: 3, changes_required: 1, rejected: 0, suspended: 0 },
    { total: 2, open: 1, high_or_critical_open: 1 },
  ];
  const pool = { async query(sql) { calls.push(String(sql)); return { rows: [fixtures[calls.length - 1]] }; } };
  const overview = await getLearningOverview(pool);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((sql) => /^\s*SELECT\b/i.test(sql)));
  const wire = JSON.stringify(overview);
  for (const forbidden of ["user_id", "teacher_profile", "howdi_id", "email", "amount", "payout", "ledger", "course_id"]) assert.ok(!wire.includes(forbidden));
  assert.deepEqual(overview, {
    courses: { total: 5, active: 4, published: 3, unpublished: 2 },
    enrollments: { total: 40, enrolled: 12, in_progress: 10, completed: 18 },
    teachers: { total: 6, submitted: 1, under_review: 1, approved: 3, changes_required: 1, rejected: 0, suspended: 0 },
    incidents: { total: 2, open: 1, high_or_critical_open: 1 },
  });
});

test("overview normalizes invalid aggregate values to zero", async () => {
  const pool = { async query() { return { rows: [{ total: "not-a-count", active: -1 }] }; } };
  const result = await getLearningOverview(pool);
  assert.deepEqual(result.courses, { total: 0, active: 0, published: 0, unpublished: 0 });
  assert.deepEqual(result.enrollments, { total: 0, enrolled: 0, in_progress: 0, completed: 0 });
});

test("overview requires a platform staff Learn read grant", () => {
  const read = classify("GET", "/api/admin/learn-earn/overview");
  assert.deepEqual({ kind: read.kind, action: read.action, staffOnly: read.staffOnly, platformOnly: read.platformOnly }, {
    kind: "action", action: "learn.read", staffOnly: true, platformOnly: true,
  });
  assert.equal(classify("POST", "/api/admin/learn-earn/overview").action, "learn.manage");
});

test("overview handler audits before data access and fails closed", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const start = source.indexOf('pathname==="/api/admin/learn-earn/overview"');
  const end = source.indexOf("\n            }", start);
  assert.ok(start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.ok(route.indexOf("auditAdminSecurity") < route.indexOf("getLearningOverview"));
  assert.match(route, /required:true/);
  assert.match(route, /sendJSON\(res,503/);
  assert.match(route, /LEARNING_OVERVIEW_UNAVAILABLE/);
});

test("Learn sidebar route is connected to the read-only aggregate screen", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../apps/admin/src/App.jsx"), "utf8");
  const screen = fs.readFileSync(path.join(__dirname, "../../apps/admin/src/screens/LearningOverview.jsx"), "utf8");
  assert.match(app, /"x\/learn": \{ label: "Learn & Earn", need: "learn\.read", C: LearningOverview/);
  assert.match(screen, /\/api\/admin\/learn-earn\/overview/);
  assert.match(screen, /Read-only aggregate view/);
  assert.doesNotMatch(screen, /method:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
});
