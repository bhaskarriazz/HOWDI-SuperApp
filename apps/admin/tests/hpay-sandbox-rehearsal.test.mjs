import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/screens/HpayFinanceReadOnly.jsx", import.meta.url), "utf8");

test("finance console offers only fixed synthetic scenarios and calls the guarded dry-run route", () => {
  assert.match(source, /DUPLICATE_WEBHOOK/);
  assert.match(source, /OUT_OF_ORDER_CALLBACK/);
  assert.match(source, /REFUND_SETTLEMENT_RACE/);
  assert.match(source, /LEDGER_TOTAL_MISMATCH/);
  assert.match(source, /DISPUTE_REFUND_REVIEW/);
  assert.match(source, /RESERVATION_REVERSAL_REVIEW/);
  assert.match(source, /call\("\/api\/admin\/hpay\/sandbox\/reconciliation"/);
  assert.match(source, /scenario_id: sandboxScenario/);
  assert.doesNotMatch(source, /paymentMethod|providerSecret|refundAmount|payoutAmount/i);
});

test("finance console discloses synthetic-only evidence and keeps stale staff responses fenced", () => {
  assert.match(source, /fixed synthetic scenarios/i);
  assert.match(source, /not live reconciliation evidence/i);
  assert.match(source, /financial records were written/i);
  assert.match(source, /adminSessionBoundary\(\)/);
  assert.match(source, /requestId !== sandboxRequest\.current/);
});
