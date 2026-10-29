"use strict";
// SHOP-SEC-02 — refund-state policy shared by the Admin order/return status handlers, the Admin payment-status
// operation and the Admin route gate. Pure functions, no I/O, so the decisions can be unit-tested without a server.
//
// Rule: a refund state (REFUNDED, REFUND_PENDING, PARTIALLY_REFUNDED, …) is NEVER written by a status-label endpoint.
// It is produced only by the verified refund workflow (payment_refunds PROCESSED → payment_transactions REFUNDED →
// orders.payment_status REFUNDED), which stays under MONEY_DISABLED.

const REFUND_STATE_RE = /REFUND/i;
const isRefundState = (s) => REFUND_STATE_RE.test(String(s || ""));

// Labels the Admin order status endpoint may still set (REFUNDED removed).
const ORDER_STATUS_ALLOWED = ["PLACED", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "RETURNED"];
// Order labels that assert money has left or must leave the platform: refused while the payment is settled or a refund is in flight.
const ORDER_FINANCIAL_LABELS = new Set(["CANCELLED", "RETURNED"]);
const SETTLED_PAYMENT_STATES = new Set(["PAID", "PARTIALLY_REFUNDED", "REFUND_PENDING", "REFUNDED"]);
// Labels the Admin return status endpoint may still set (REFUND_PENDING, REFUNDED removed).
const RETURN_STATUS_ALLOWED = ["REQUESTED", "APPROVED", "REJECTED", "PICKUP_SCHEDULED", "IN_TRANSIT", "RECEIVED", "QC_PASSED", "QC_FAILED", "CLOSED"];
const QC_STATUS_ALLOWED = ["PASSED", "FAILED"];
// Admin payment-transaction status operation: refund states removed (refunds go through payment_refunds only).
const PAYMENT_STATUS_ALLOWED_VIA_ADMIN = ["PENDING", "INITIATED", "PROCESSING", "PAID", "FAILED"];

// Body fields a caller might use to smuggle a refund state through a status route; checked by the route gate (Option 3).
const REFUND_BODY_FIELDS = ["status", "refundStatus", "refund_status", "paymentStatus", "payment_status"];
// Fields whose very presence (non-empty) is a refund-state write, whatever the value.
const REFUND_ONLY_FIELDS = ["refundStatus", "refund_status"];
function bodyNamesRefundState(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  if (REFUND_ONLY_FIELDS.some((k) => body[k] != null && String(body[k]).trim() !== "")) return true;
  return REFUND_BODY_FIELDS.some((k) => typeof body[k] === "string" && isRefundState(body[k]));
}

// Decision for PUT|PATCH /api/admin/orders/:id/status. Returns {ok:true, noop?:true} or {ok:false, status, code, message}.
function orderStatusDecision({ current, paymentStatus, requested }) {
  const r = String(requested || "").toUpperCase();
  if (isRefundState(r)) return { ok: false, status: 409, code: "REFUND_STATE_NOT_SETTABLE", message: "Refund states are set only by the verified refund workflow." };
  if (!ORDER_STATUS_ALLOWED.includes(r)) return { ok: false, status: 400, code: "INVALID_ORDER_STATUS", message: "Invalid order status" };
  const pay = String(paymentStatus || "").toUpperCase();
  if (ORDER_FINANCIAL_LABELS.has(r) && SETTLED_PAYMENT_STATES.has(pay)) {
    return { ok: false, status: 409, code: "PAID_ORDER_REQUIRES_REFUND_WORKFLOW", message: `An order with payment ${pay} cannot be marked ${r} here; use the cancellation/refund workflow.` };
  }
  if (String(current || "").toUpperCase() === r) return { ok: true, noop: true };
  return { ok: true };
}

// Decision for PUT /api/admin/returns/:id/status.
function returnStatusDecision({ current, currentQc, requested, qcStatus, refundStatus }) {
  const r = String(requested || "").toUpperCase();
  if (isRefundState(r) || (refundStatus != null && String(refundStatus).trim() !== "")) {
    return { ok: false, status: 409, code: "REFUND_STATE_NOT_SETTABLE", message: "Return refund state is derived from the refund ledger and cannot be set here." };
  }
  if (!RETURN_STATUS_ALLOWED.includes(r)) return { ok: false, status: 400, code: "INVALID_RETURN_STATUS", message: "Invalid return status" };
  const qc = String(qcStatus || "").toUpperCase();
  if (qc && !QC_STATUS_ALLOWED.includes(qc)) return { ok: false, status: 400, code: "INVALID_QC_STATUS", message: "QC status must be PASSED or FAILED" };
  const sameQc = !qc || qc === String(currentQc || "").toUpperCase();
  if (String(current || "").toUpperCase() === r && sameQc) return { ok: true, noop: true, qc: qc || null };
  return { ok: true, qc: qc || null };
}

function paymentStatusAllowedViaAdmin(s) {
  const v = String(s || "").toUpperCase();
  return !isRefundState(v) && PAYMENT_STATUS_ALLOWED_VIA_ADMIN.includes(v);
}

module.exports = {
  isRefundState, bodyNamesRefundState, orderStatusDecision, returnStatusDecision, paymentStatusAllowedViaAdmin,
  ORDER_STATUS_ALLOWED, RETURN_STATUS_ALLOWED, QC_STATUS_ALLOWED, PAYMENT_STATUS_ALLOWED_VIA_ADMIN, SETTLED_PAYMENT_STATES, REFUND_BODY_FIELDS,
};
