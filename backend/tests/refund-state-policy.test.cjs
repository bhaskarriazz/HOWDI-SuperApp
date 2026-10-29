#!/usr/bin/env node
// SHOP-SEC-02 — unit tests for the pure refund-state policy (no DB, no server).
//   node backend/tests/refund-state-policy.test.cjs
const P = require("../refund-state-policy.cjs");
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x)); } };

// refund-state detection
for (const s of ["REFUNDED", "refunded", "Refund_Pending", "PARTIALLY_REFUNDED", "refund"]) t("isRefundState " + s, P.isRefundState(s));
for (const s of ["PAID", "CANCELLED", "RETURNED", "", null, undefined, "DELIVERED"]) t("not refund state " + s, !P.isRefundState(s));
t("body status REFUNDED detected", P.bodyNamesRefundState({ status: "REFUNDED" }));
t("body refundStatus detected", P.bodyNamesRefundState({ status: "APPROVED", refundStatus: "refunded" }));
t("body refund_status detected", P.bodyNamesRefundState({ refund_status: "REFUND_PENDING" }));
t("body payment_status detected", P.bodyNamesRefundState({ payment_status: "REFUNDED" }));
t("any non-empty refundStatus field is a refund-state write", P.bodyNamesRefundState({ status: "APPROVED", refundStatus: "processed-by-nobody" }) && P.bodyNamesRefundState({ refund_status: "x" }));
t("empty refundStatus field ignored", !P.bodyNamesRefundState({ status: "APPROVED", refundStatus: "" }));
t("benign body not detected", !P.bodyNamesRefundState({ status: "SHIPPED", note: "refund later" }));
t("non-object bodies safe", !P.bodyNamesRefundState(null) && !P.bodyNamesRefundState([]) && !P.bodyNamesRefundState("REFUNDED"));

// order status decisions
const od = (current, paymentStatus, requested) => P.orderStatusDecision({ current, paymentStatus, requested });
t("order REFUNDED refused 409", (() => { const d = od("PLACED", "PENDING", "REFUNDED"); return !d.ok && d.status === 409 && d.code === "REFUND_STATE_NOT_SETTABLE"; })());
t("order refunded (lower) refused", !od("PLACED", "PAID", "refunded").ok);
t("order REFUND_PENDING refused", !od("PLACED", "PAID", "REFUND_PENDING").ok);
t("order unknown label 400", (() => { const d = od("PLACED", "PENDING", "BANANA"); return !d.ok && d.status === 400 && d.code === "INVALID_ORDER_STATUS"; })());
for (const pay of ["PAID", "PARTIALLY_REFUNDED", "REFUND_PENDING", "REFUNDED"]) {
  t("CANCELLED refused on " + pay, (() => { const d = od("DELIVERED", pay, "CANCELLED"); return !d.ok && d.status === 409 && d.code === "PAID_ORDER_REQUIRES_REFUND_WORKFLOW"; })());
  t("RETURNED refused on " + pay, !od("DELIVERED", pay, "RETURNED").ok);
}
for (const pay of ["PENDING", "FAILED", "", null]) t("CANCELLED allowed on " + pay, od("PLACED", pay, "CANCELLED").ok === true);
t("forward step allowed", od("PLACED", "PAID", "CONFIRMED").ok && !od("PLACED", "PAID", "CONFIRMED").noop);
t("same status is a no-op", od("SHIPPED", "PAID", "shipped").noop === true);
t("DELIVERED allowed on PAID", od("SHIPPED", "PAID", "DELIVERED").ok);
t("allowed list has no refund state", P.ORDER_STATUS_ALLOWED.every((s) => !P.isRefundState(s)) && !P.ORDER_STATUS_ALLOWED.includes("REFUNDED"));

// return status decisions
const rd = (o) => P.returnStatusDecision(o);
t("return REFUNDED refused", (() => { const d = rd({ current: "REQUESTED", requested: "REFUNDED" }); return !d.ok && d.status === 409 && d.code === "REFUND_STATE_NOT_SETTABLE"; })());
t("return REFUND_PENDING refused", !rd({ current: "REQUESTED", requested: "REFUND_PENDING" }).ok);
t("body refundStatus refused even with valid status", (() => { const d = rd({ current: "REQUESTED", requested: "APPROVED", refundStatus: "processed" }); return !d.ok && d.code === "REFUND_STATE_NOT_SETTABLE"; })());
t("empty refundStatus ignored", rd({ current: "REQUESTED", requested: "APPROVED", refundStatus: "" }).ok);
t("qc allowlist PASSED", rd({ current: "RECEIVED", requested: "QC_PASSED", qcStatus: "passed" }).qc === "PASSED");
t("qc allowlist rejects junk 400", (() => { const d = rd({ current: "RECEIVED", requested: "QC_PASSED", qcStatus: "whatever" }); return !d.ok && d.status === 400 && d.code === "INVALID_QC_STATUS"; })());
t("return unknown label 400", rd({ current: "REQUESTED", requested: "FLYING" }).status === 400);
t("return same status + same qc is a no-op", rd({ current: "APPROVED", currentQc: "PASSED", requested: "approved", qcStatus: "PASSED" }).noop === true);
t("return same status but new qc is a change", rd({ current: "APPROVED", currentQc: null, requested: "APPROVED", qcStatus: "FAILED" }).noop !== true);
t("return allowed list has no refund state", P.RETURN_STATUS_ALLOWED.every((s) => !P.isRefundState(s)));

// R3: admin payment transaction status operation
for (const s of ["PENDING", "INITIATED", "PROCESSING", "PAID", "FAILED"]) t("payment admin allows " + s, P.paymentStatusAllowedViaAdmin(s));
for (const s of ["REFUNDED", "REFUND_PENDING", "refunded", "PARTIALLY_REFUNDED", "CANCELLED", ""]) t("payment admin refuses " + s, !P.paymentStatusAllowedViaAdmin(s));

console.log(`refund-state-policy: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
