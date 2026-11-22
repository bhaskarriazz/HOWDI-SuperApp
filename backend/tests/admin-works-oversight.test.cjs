"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { assertDisposablePreviewDatabase, readWorkOversight } = require("../admin-works-oversight.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("Works overview is SELECT-only counts and refuses the persistent preview database", async () => {
  const calls = [];
  let database = "howdi_b0_preview";
  const pool = { async query(sql) {
    const text = String(sql); calls.push(text);
    if (text.includes("current_database")) return { rows: [{ name: database }] };
    if (text.includes("works_work_orders")) return { rows: [{ status: "open", total: 3 }, { status: "completed", total: 2 }, { status: "future-private", total: 1 }] };
    if (text.includes("works_cases")) return { rows: [{ status: "in_review", total: 1 }, { status: "closed", total: 4 }] };
    throw new Error("Unexpected query");
  } };
  await assert.rejects(assertDisposablePreviewDatabase(pool), { code: "PREVIEW_DATABASE_REQUIRED" });
  assert.equal(calls.length, 1);
  database = "q004_works_disposable_preview";
  calls.length = 0;
  const overview = await readWorkOversight(pool);
  assert.equal(calls.length, 3);
  for (const sql of calls) assert.match(sql.trim(), /^SELECT\b/i);
  assert.deepEqual(overview, { preview_only: true, production_gate: "CLOSED", money_disabled: true,
    work_orders: { open: 3, completed: 2 }, cases: { in_review: 1, closed: 4 } });
  for (const hidden of ["customer_user_id", "worker_id", "address_line", "budget", "payment", "future-private"]) assert.ok(!JSON.stringify(overview).includes(hidden));
});

test("Works oversight requires staff and platform scope", () => {
  const read = classify("GET", "/api/admin/v8/works/oversight");
  assert.equal(read.action, "works.read");
  assert.equal(read.staffOnly, true);
  assert.equal(read.platformOnly, true);
  const write = classify("POST", "/api/admin/v8/works/oversight");
  assert.equal(write.action, "works.manage");
  assert.equal(write.staffOnly, true);
  assert.equal(write.platformOnly, true);
});

test("Works preview flag, database target and access audit precede aggregate queries", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const marker = source.indexOf("ADMIN_WORKS_OVERSIGHT_VIEW");
  const start = source.lastIndexOf('if (req.method === "GET" && url.pathname', marker);
  const end = source.indexOf("if (isWorksV8Path", marker);
  assert.ok(marker >= 0 && start >= 0 && end > start);
  const route = source.slice(start, end);
  assert.match(route, /worksV8PreviewOn/);
  assert.ok(route.indexOf("assertDisposablePreviewDatabase") < route.indexOf("auditAdminSecurity"));
  assert.ok(route.indexOf("auditAdminSecurity") < route.indexOf("readWorkOversight"));
});
