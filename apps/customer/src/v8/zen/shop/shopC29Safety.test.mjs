import test from "node:test";
import assert from "node:assert/strict";
import { canFulfilVendorOrder, checkoutFingerprint, isQuoteUnexpired, pendingVendorAction, quoteForFingerprint } from "./shopC29Safety.mjs";

const vendor = { id: "vendor-a", status: "active" };
const codOrder = overrides => ({
  id: "order-a", vendorProfileId: "vendor-a", status: "PLACED", paymentMethod: "COD",
  confirmationState: "CONFIRMED_COD", capabilities: { can_accept: true, can_pack: false },
  items: [{ status: "NEW" }], ...overrides,
});

test("vendor acceptance requires active verified vendor, exact action grant, confirmed COD and NEW order", () => {
  assert.equal(canFulfilVendorOrder(codOrder(), "ACCEPTED", { vendor, activationVerified: true }), true);
  assert.equal(canFulfilVendorOrder(codOrder({ capabilities: {} }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ capabilities: { can_accept: false } }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder(), "ACCEPTED", { vendor: { ...vendor, status: "pending" }, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder(), "ACCEPTED", { vendor, activationVerified: false }), false);
});

test("payment label alone, pending/unconfirmed payment, mixed items and wrong vendor fail closed", () => {
  assert.equal(canFulfilVendorOrder(codOrder({ confirmationState: undefined }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ confirmationState: "AWAITING_PAYMENT" }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ items: [{ status: "NEW" }, { status: "ACCEPTED" }] }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ vendorProfileId: "vendor-b" }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ status: "CONFIRMED" }), "ACCEPTED", { vendor, activationVerified: true }), false);
});

test("packing requires all vendor items accepted and the exact server action gate", () => {
  const order = codOrder({ status: "CONFIRMED", capabilities: { can_accept: false, can_pack: true }, items: [{ status: "ACCEPTED" }, { status: "ACCEPTED" }] });
  assert.equal(pendingVendorAction(order), "PACKED");
  assert.equal(canFulfilVendorOrder(order, "PACKED", { vendor, activationVerified: true }), true);
  assert.equal(canFulfilVendorOrder({ ...order, capabilities: { can_pack: undefined } }, "PACKED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder({ ...order, items: [{ status: "ACCEPTED" }, { status: "NEW" }] }, "PACKED", { vendor, activationVerified: true }), false);
});

test("only homogeneous NEW/PENDING or ACCEPTED items produce a status action", () => {
  assert.equal(pendingVendorAction({ items: [{ status: "NEW" }, { status: "PENDING" }] }), "ACCEPTED");
  assert.equal(pendingVendorAction({ items: [{ status: "ACCEPTED" }] }), "PACKED");
  assert.equal(pendingVendorAction({ items: [] }), null);
  assert.equal(pendingVendorAction({ items: [{ status: "NEW" }, { status: "ACCEPTED" }] }), null);
  assert.equal(pendingVendorAction({ items: [{}, { status: "NEW" }] }), null);
  assert.equal(pendingVendorAction({ items: [{ status: "UNKNOWN" }] }), null);
});

test("checkout fingerprint binds current session, items, address and unsupported gift note", () => {
  const initial = checkoutFingerprint("session-a", [{ product_id: "p1", quantity: 1 }], "address-a", false);
  assert.notEqual(initial, checkoutFingerprint("session-b", [{ product_id: "p1", quantity: 1 }], "address-a", false));
  assert.notEqual(initial, checkoutFingerprint("session-a", [{ product_id: "p1", quantity: 2 }], "address-a", false));
  assert.notEqual(initial, checkoutFingerprint("session-a", [{ product_id: "p1", quantity: 1 }], "address-b", false));
  assert.notEqual(initial, checkoutFingerprint("session-a", [{ product_id: "p1", quantity: 1 }], "address-a", true));
});

test("late quote records are not current for changed checkout and expired quotes are rejected", () => {
  const a = checkoutFingerprint("session-a", [{ product_id: "p1", quantity: 1 }], "address-a");
  const b = checkoutFingerprint("session-a", [{ product_id: "p1", quantity: 2 }], "address-a");
  const record = { fingerprint: a, quote: { quote_token: "synthetic-quote" } };
  assert.equal(quoteForFingerprint(record, a), record.quote);
  assert.equal(quoteForFingerprint(record, b), null);
  assert.equal(isQuoteUnexpired({ expires_at: new Date(2_000).toISOString() }, 1_999), true);
  assert.equal(isQuoteUnexpired({ expires_at: new Date(2_000).toISOString() }, 2_000), false);
  assert.equal(isQuoteUnexpired({ expires_at: "invalid" }, 1_000), false);
});
