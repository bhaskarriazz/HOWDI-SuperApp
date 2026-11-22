import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { buildHpayReadModel } from "../src/screens/hpay-read-model.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(root, "../..");
const require = createRequire(import.meta.url);
const { classify } = require(path.join(repo, "backend/admin-route-policy.cjs"));

test("HPay view model projects only masked reconciliation and finance summaries", () => {
  const model = buildHpayReadModel({ overview: {
    latestRun: { number: "REC-17", status: "ATTENTION", issues: 2, createdAt: "2026-11-21T00:00:00Z", actor_email: "secret@example.test" },
    recentRuns: [{ number: "REC-17", status: "ATTENTION", issues: 2, createdAt: "2026-11-21T00:00:00Z", id: 8001, entity_reference: "private-ref" }],
    close: { number: "CLOSE-11", start: "2026-11-01", end: "2026-11-30", status: "PREPARED", total: "900.25", id: 55, created_by: "private-staff" },
    periods: [{ number: "CLOSE-11", start: "2026-11-01", end: "2026-11-30", status: "PREPARED", total: "900.25", staff_note: "private note" }],
    programTotals: [{ program: "Worker Services", gross: "1000", fees: "50", deductions: "10", net: "940", paid: "500", unpaid: "440", account_id: 99 }],
    exceptionSummary: { open: 1, acknowledged: 2, inReview: 3, resolved: 4, unresolvedCritical: 1, unresolvedWarning: 0, user_id: 123 },
    operationalRecords: {
      refunds: { available: true, byStatus: [{ status: "REQUESTED", currency: "INR", records: 2, amount: 120.5, refund_code: "private-refund" }] },
      payoutBatches: { available: true, byStatus: [{ status: "DRAFT", batches: 1, settlements: 3, payout: 380, payout_reference: "private-payout" }] },
      tips: { available: true, byStatus: [{ source: "post", status: "PENDING", currency: "INR", records: 4, amount: 80, from_user_id: 123 }] },
      commissionRule: { available: true, current: { name: "Default", type: "percentage", value: 5, settlementHoldDays: 7, active: true, id: 99 } },
      ledger: { available: true, byStatus: [{ direction: "CREDIT", eventType: "TIP", status: "POSTED", currency: "INR", records: 4, amount: 80, user_id: 23 }] },
      paymentIntents: { available: true, byStatus: [{ module: "SHOP", source: "WALLET", status: "PENDING", currency: "INR", records: 2, amount: 100, payer_user_id: 23 }] },
      walletRefunds: { available: true, byStatus: [{ status: "REQUESTED", records: 1, reason: "private-reason" }] },
      transfers: { available: true, byStatus: [{ status: "PENDING", currency: "INR", records: 1, amount: 25, sender_user_id: 23 }] },
      transactions: { available: true, byStatus: [{ status: "FAILED", currency: "INR", records: 3, amount: 240, customer_user_id: 23, provider_payment_id: "private-payment" }] },
    },
  } });
  assert.equal(model.latestRun.number, "REC-17");
  assert.equal(model.programTotals[0].net, 940);
  assert.equal(model.exceptionSummary.unresolvedCritical, 1);
  assert.equal(model.close.number, "CLOSE-11");
  assert.equal(model.operationalRecords.refunds.rows[0].records, 2);
  assert.equal(model.operationalRecords.payoutBatches.rows[0].payout, 380);
  assert.equal(model.operationalRecords.tips.rows[0].source, "post");
  assert.equal(model.operationalRecords.commissionRule.current.value, 5);
  assert.equal(model.operationalRecords.ledger.rows[0].eventType, "TIP");
  assert.equal(model.operationalRecords.paymentIntents.rows[0].module, "SHOP");
  assert.equal(model.operationalRecords.walletRefunds.rows[0].records, 1);
  assert.equal(model.operationalRecords.transfers.rows[0].amount, 25);
  assert.equal(model.operationalRecords.transactions.rows[0].records, 3);
  const wire = JSON.stringify(model);
  for (const secret of ["secret@example.test", "private-ref", "private note", "private-staff", "account_id", "user_id", "8001", "9001", "private-refund", "private-payout", "from_user_id", "payer_user_id", "sender_user_id", "private-reason", "customer_user_id", "private-payment"]) assert.ok(!wire.includes(secret), `view model leaked ${secret}`);
});

test("HPay screen reads aggregate data and posts only a fixed-fixture sandbox rehearsal", () => {
  const source = fs.readFileSync(path.join(root, "src/screens/HpayFinanceReadOnly.jsx"), "utf8");
  assert.equal((source.match(/call\(/g) || []).length, 3);
  assert.match(source, /call\("\/api\/admin\/hpay\/oversight"\)/);
  assert.match(source, /call\("\/api\/admin\/hpay\/reconciliation\/exceptions\?days=30&limit=50"\)/);
  assert.match(source, /call\("\/api\/admin\/hpay\/sandbox\/reconciliation"/);
  assert.match(source, /scenario_id: sandboxScenario/);
  assert.match(source, /FINANCIAL_CONTROL_SUITE/);
  assert.match(source, /DISPUTE_REFUND_REVIEW/);
  assert.match(source, /RESERVATION_REVERSAL_REVIEW/);
  assert.match(source, /Synthetic finance control results/);
  assert.doesNotMatch(source, /\/api\/admin\/hpay\/(?:finance-statements|exceptions)/);
  assert.doesNotMatch(source, /method\s*:\s*["'](?:PUT|PATCH|DELETE)["']/i);
  assert.doesNotMatch(source, /reconciliation\/run|finance-close|payout-batches|adjustments\/|exceptions\/\$\{/i);
  assert.match(source, /data-testid="hpay-read-only"/);
  assert.match(source, /RECORDED FINANCIAL OPERATIONS/);
  assert.match(source, /HPay ledger entries/);
  assert.match(source, /Payment intents/);
  assert.match(source, /Commerce payment transactions/);
  assert.match(source, /DEFAULT COMMISSION RULE/);
});

test("HPay Admin route is finance.read-only gated and money operations stay disabled", () => {
  const app = fs.readFileSync(path.join(root, "src/App.jsx"), "utf8");
  assert.match(app, /"x\/hpay":\s*\{\s*label:\s*"HPay\/Finance",\s*need:\s*"finance\.read",\s*C:\s*HpayFinanceReadOnly/);
  const screen = fs.readFileSync(path.join(root, "src/screens/HpayFinanceReadOnly.jsx"), "utf8");
  assert.match(screen, /MONEY_DISABLED=true/);
  for (const scenario of ["PAYOUT_DUAL_CONTROL", "REFUND_REPLAY", "SUBSCRIPTION_ORG_ISOLATION", "BOOST_BUDGET_CAP", "TIP_DISPUTE_REVIEW"]) {
    assert.match(screen, new RegExp(scenario));
  }
  assert.match(screen, /cannot create reconciliation runs, adjustments, subscriptions, refunds, or payouts/);
  assert.deepEqual(classify("GET", "/api/admin/hpay/oversight"), { kind: "money", read: true });
  assert.deepEqual(classify("POST", "/api/admin/hpay/oversight"), { kind: "money", read: false });
});

test("server mounts the safe oversight route for GET only", () => {
  const source = fs.readFileSync(path.join(repo, "backend/server.js"), "utf8");
  assert.match(source, /const hpayReadOnlyOverview = require\("\.\/hpay-read-only-overview\.cjs"\)/);
  assert.match(source, /req\.method==="GET" && \(pathname==="\/api\/admin\/hpay\/oversight"/);
  assert.doesNotMatch(source, /req\.method==="POST" && \(pathname==="\/api\/admin\/hpay\/oversight"/);
});
