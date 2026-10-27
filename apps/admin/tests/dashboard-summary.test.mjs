import test from "node:test";
import assert from "node:assert/strict";
import { countMetric, listMetric, serviceState } from "../src/screens/dashboard-summary.js";

test("service state reports connection, access, loading and outage distinctly", () => {
  assert.equal(serviceState({ kind: "ok" }), "Connected");
  assert.equal(serviceState({ kind: "denied" }), "No access");
  assert.equal(serviceState({ kind: "loading" }), "Checking");
  assert.equal(serviceState({ kind: "unavailable" }), "Unavailable");
  assert.equal(serviceState({ kind: "error" }), "Unavailable");
});

test("exact API totals are displayed as live totals", () => {
  assert.deepEqual(countMetric({ kind: "ok", data: { total: 18 } }, (d) => d.total), { value: "18", detail: "Live total" });
  assert.deepEqual(countMetric({ kind: "ok", data: { total: 0 } }, (d) => d.total), { value: "0", detail: "Live total" });
});

test("invalid totals and malformed lists fail closed instead of appearing as zero", () => {
  assert.equal(countMetric({ kind: "ok", data: {} }, (d) => d.total).value, "Unavailable");
  assert.equal(countMetric({ kind: "ok", data: { total: null } }, (d) => d.total).value, "Unavailable");
  assert.equal(listMetric({ kind: "ok", data: { rows: null } }, (d) => d.rows).value, "Unavailable");
});

test("bounded queues mark a full 100-row response as a lower bound", () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ status: i < 7 ? "new" : "closed" }));
  const result = listMetric({ kind: "ok", data: { rows } }, (d) => d.rows, (row) => row.status === "new", "pending applications");
  assert.equal(result.value, "7+");
  assert.match(result.detail, /^At least 7 pending applications; source is capped at 100 rows\./);
});

test("uncapped queue lists are reported exactly", () => {
  const result = listMetric({ kind: "ok", data: { rows: [{}, {}] } }, (d) => d.rows, null, "open cases");
  assert.deepEqual(result, { value: "2", detail: "2 open cases returned" });
});
