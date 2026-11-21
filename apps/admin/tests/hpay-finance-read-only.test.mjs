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
  } });
  assert.equal(model.latestRun.number, "REC-17");
  assert.equal(model.programTotals[0].net, 940);
  assert.equal(model.exceptionSummary.unresolvedCritical, 1);
  assert.equal(model.close.number, "CLOSE-11");
  const wire = JSON.stringify(model);
  for (const secret of ["secret@example.test", "private-ref", "private note", "private-staff", "account_id", "user_id", "8001", "9001"]) assert.ok(!wire.includes(secret), `view model leaked ${secret}`);
});

test("HPay screen calls only the aggregate GET endpoint and offers no write action", () => {
  const source = fs.readFileSync(path.join(root, "src/screens/HpayFinanceReadOnly.jsx"), "utf8");
  assert.equal((source.match(/call\(/g) || []).length, 1);
  assert.match(source, /call\("\/api\/admin\/hpay\/oversight"\)/);
  assert.doesNotMatch(source, /\/api\/admin\/hpay\/(?:reconciliation|finance-statements|exceptions)/);
  assert.doesNotMatch(source, /method\s*:\s*["'](?:POST|PUT|PATCH|DELETE)["']/i);
  assert.doesNotMatch(source, /reconciliation\/run|finance-close|payout-batches|adjustments\/|exceptions\/\$\{/i);
  assert.match(source, /data-testid="hpay-read-only"/);
});

test("HPay Admin route is finance.read-only gated and money operations stay disabled", () => {
  const app = fs.readFileSync(path.join(root, "src/App.jsx"), "utf8");
  assert.match(app, /"x\/hpay":\s*\{\s*label:\s*"HPay\/Finance",\s*need:\s*"finance\.read",\s*C:\s*HpayFinanceReadOnly/);
  const screen = fs.readFileSync(path.join(root, "src/screens/HpayFinanceReadOnly.jsx"), "utf8");
  assert.match(screen, /MONEY_DISABLED=true/);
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
