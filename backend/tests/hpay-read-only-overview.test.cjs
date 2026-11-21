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
      if (q.includes("from payment_refunds")) {
        return { rows: [{ status: "REQUESTED", currency: "INR", records: "2", amount: "120.50", refund_code: "private-refund", requested_by: "private-actor" }] };
      }
      if (q.includes("from vendor_payout_batches")) {
        return { rows: [{ status: "DRAFT", batches: "1", settlements: "3", gross: "400", payout: "380", payout_reference: "private-payout" }] };
      }
      if (q.includes("from howdi_connect_tips")) {
        return { rows: [{ source: "post", status: "PENDING", currency: "INR", records: "4", amount: "80", from_user_id: 123 }] };
      }
      if (q.includes("from vendor_settlement_rules")) {
        return { rows: [{ rule_name: "Default", commission_type: "percentage", commission_value: "5", settlement_hold_days: "7", payment_gateway_fee_percent: "2", payment_gateway_fee_flat: "1", tax_withholding_percent: "1", is_active: true, id: 99 }] };
      }
      if (q.includes("from howdi_hpay_ledger_v164a")) {
        return { rows: [{ direction: "CREDIT", event_type: "TIP", status: "POSTED", currency: "INR", records: "4", amount: "80", user_id: "private-user", reference_id: "private-ledger-ref" }] };
      }
      if (q.includes("from howdi_hpay_payment_intents_v164a")) {
        return { rows: [{ module: "SHOP", payment_source: "WALLET", status: "PENDING", currency: "INR", records: "2", amount: "100", payer_user_id: "private-user", provider_reference: "private-provider-ref" }] };
      }
      if (q.includes("from howdi_hpay_refunds_v164a")) {
        return { rows: [{ status: "REQUESTED", records: "1", user_id: "private-user", reason: "private-reason" }] };
      }
      if (q.includes("from howdi_hpay_transfers_v164a")) {
        return { rows: [{ status: "PENDING", currency: "INR", records: "1", amount: "25", sender_user_id: "private-a", receiver_user_id: "private-b" }] };
      }
      if (q.includes("from payment_transactions")) {
        return { rows: [{ status: "FAILED", currency: "INR", records: "3", amount: "240", customer_user_id: 900, provider_payment_id: "private-payment" }] };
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
  assert.equal(result.operationalRecords.refunds.byStatus[0].amount, 120.5);
  assert.equal(result.operationalRecords.payoutBatches.byStatus[0].payout, 380);
  assert.equal(result.operationalRecords.tips.byStatus[0].records, 4);
  assert.equal(result.operationalRecords.commissionRule.current.value, 5);
  assert.equal(result.operationalRecords.ledger.byStatus[0].amount, 80);
  assert.equal(result.operationalRecords.paymentIntents.byStatus[0].records, 2);
  assert.equal(result.operationalRecords.walletRefunds.byStatus[0].records, 1);
  assert.equal(result.operationalRecords.transfers.byStatus[0].amount, 25);
  assert.equal(result.operationalRecords.transactions.byStatus[0].records, 3);
  assert.equal(pool.calls.length, 16);
  for (const { sql } of pool.calls) {
    assert.match(sql.trim(), /^SELECT\b/i, "each query must be a read-only SELECT");
    assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|FOR\s+UPDATE)\b/i);
  }
  const wire = JSON.stringify(result);
  for (const secret of ["private-actor", "private-ref", "private-note", "private-reason", "private-refund", "private-payout", "vendor_profile_id", "account_id", "entity_reference", "from_user_id", "payout_reference", "private-user", "private-ledger-ref", "private-provider-ref", "private-a", "private-b", "private-payment", "customer_user_id"]) {
    assert.ok(!wire.includes(secret), `response leaked ${secret}`);
  }
});

test("empty databases return empty summaries and optional finance tables as empty aggregates", async () => {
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
  assert.deepEqual(result.operationalRecords.refunds.byStatus, []);
  assert.equal(result.operationalRecords.commissionRule.current, null);
  assert.equal(pool.calls.length, 12);
  assert.ok(pool.calls.every((sql) => /^\s*SELECT\b/i.test(sql)));
});

test("optional aggregates distinguish unavailable privileges from zero records", async () => {
  const pool = {
    calls: [],
    async query(sql) {
      this.calls.push(String(sql));
      const q = String(sql).replace(/\s+/g, " ").toLowerCase();
      if (q.includes("hpay_reconciliation_runs") || q.includes("hpay_finance_closes")) return { rows: [] };
      const error = new Error("restricted");
      error.code = q.includes("payment_refunds") ? "42501" : "42P01";
      throw error;
    },
  };
  const result = await getHpayReadOnlyOverview(pool);
  assert.equal(result.operationalRecords.refunds.available, false);
  assert.deepEqual(result.operationalRecords.refunds.byStatus, []);
  assert.equal(result.operationalRecords.payoutBatches.available, false);
  assert.equal(result.operationalRecords.tips.available, false);
  assert.equal(result.operationalRecords.commissionRule.available, false);
  assert.equal(result.operationalRecords.ledger.available, false);
  assert.equal(result.operationalRecords.paymentIntents.available, false);
  assert.equal(result.operationalRecords.walletRefunds.available, false);
  assert.equal(result.operationalRecords.transfers.available, false);
  assert.equal(result.operationalRecords.transactions.available, false);
});
