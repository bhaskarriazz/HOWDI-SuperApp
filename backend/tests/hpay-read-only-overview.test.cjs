"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getHpayReadOnlyOverview } = require("../hpay-read-only-overview.cjs");

function makePool() {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql: String(sql), params });
      const q = String(sql).replace(/\s+/g, " ").toLowerCase();
      if (q.includes("from hpay_reconciliation_issues")) {
        return { rows: [{ open: 1, acknowledged: 0, in_review: 1, resolved: 4, unresolved_critical: 1, unresolved_warning: 0, entity_reference: "private-ref" }] };
      }
      if (q.includes("from hpay_reconciliation_runs")) {
        return { rows: [{ id: 77, run_number: "REC-7", status: "ATTENTION", issue_count: 2, created_at: "2026-11-21T00:00:00Z", created_by: "private-actor" }] };
      }
      if (q.includes("from hpay_finance_closes") && q.includes("case status")) {
        return { rows: [{ id: 12, close_number: "CLOSE-3", period_start: "2026-11-01", period_end: "2026-11-30", status: "CLOSED", total_finance_value: "1400.00", admin_note: "private-note" }] };
      }
      if (q.includes("from hpay_finance_closes")) {
        return { rows: [{ id: 12, close_number: "CLOSE-3", period_start: "2026-11-01", period_end: "2026-11-30", status: "CLOSED", total_finance_value: "1400.00" }] };
      }
      if (q.includes("from vendor_settlements")) {
        return { rows: [{ gross: "1000", fees: "50", deductions: "20", net: "930", paid: "500", unpaid: "430", vendor_profile_id: 999 }] };
      }
      if (q.includes("hpay_universal_settlements s")) {
        return { rows: [{ program_key: "worker_services", program_name: "Worker Services", gross: "300", fees: "15", deductions: "5", net: "280", paid: "0", unpaid: "280", account_id: 999 }] };
      }
      if (q.includes("from hpay_finance_adjustments")) {
        return { rows: [{ program_key: "vendor_commerce", amount: "10", reason: "private-reason" }] };
      }
      throw new Error(`Unexpected SQL in test: ${q}`);
    },
  };
}

test("oversight uses SELECT-only queries and returns a bounded aggregate DTO", async () => {
  const pool = makePool();
  const result = await getHpayReadOnlyOverview(pool);
  assert.equal(result.latestRun.number, "REC-7");
  assert.equal(result.exceptionSummary.open, 1);
  assert.equal(result.close.number, "CLOSE-3");
  assert.equal(result.programTotals[0].net, 940);
  assert.equal(result.programTotals[1].program, "Worker Services");
  assert.equal(result.programTotals[1].net, 280);
  assert.equal(pool.calls.length, 7);
  for (const { sql } of pool.calls) {
    assert.match(sql.trim(), /^SELECT\b/i, "each query must be a read-only SELECT");
    assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|FOR\s+UPDATE)\b/i);
  }
  const wire = JSON.stringify(result);
  for (const secret of ["private-actor", "private-ref", "private-note", "private-reason", "vendor_profile_id", "account_id", "entity_reference"]) {
    assert.ok(!wire.includes(secret), `response leaked ${secret}`);
  }
});

test("empty databases return empty summaries without querying settlement details", async () => {
  const pool = {
    calls: [],
    async query(sql) {
      this.calls.push(String(sql));
      return { rows: [] };
    },
  };
  const result = await getHpayReadOnlyOverview(pool);
  assert.equal(result.latestRun, null);
  assert.equal(result.close, null);
  assert.deepEqual(result.programTotals, []);
  assert.equal(pool.calls.length, 3);
  assert.ok(pool.calls.every((sql) => /^\s*SELECT\b/i.test(sql)));
});
