import test from "node:test";
import assert from "node:assert/strict";
import { canFulfilVendorOrder, checkoutFingerprint, isQuoteUnexpired, pendingVendorAction, quoteForFingerprint, vendorActionResultConfirmed } from "./shopC29Safety.mjs";

const vendor = { id: "vendor-a", status: "active" };
const codOrder = overrides => ({
  id: "order-a", vendorProfileId: "vendor-a", status: "PLACED", paymentStatus: "PENDING", paymentMethod: "COD",
  confirmationState: "CONFIRMED_COD", capabilities: { can_accept: true, can_pack: false },
  items: [{ status: "NEW" }], ...overrides,
});
// Exact C29 PR #151 @ fe405269 GET /api/vendor/orders projection.
const codexC29VendorWireOrder = {
  id: "order-a", orderNumber: "HOWDI-TEST-1", customerName: "Synthetic buyer", status: "PLACED",
  orderStatus: "PLACED", paymentStatus: "PENDING", paymentMethod: "COD", confirmationState: "CONFIRMED_COD",
  capabilities: { can_accept: true, can_pack: false }, grandTotal: 120, vendorTotal: 100, currency: "INR",
  shippingAddress: {}, items: [{ id: "line-a", productId: "p1", variantId: null, name: "Mug", qty: 1,
    unitPrice: 100, lineTotal: 100, status: "NEW", reservedAt: null }], shipments: [],
  createdAt: "2026-11-29T09:00:00.000Z", updatedAt: "2026-11-29T09:00:00.000Z",
};

test("Codex C29 COD wire DTO authorizes Accept only with active vendor, confirmed COD and explicit grant", () => {
  assert.equal(canFulfilVendorOrder(codexC29VendorWireOrder, "ACCEPTED", { vendor, activationVerified: true }), true);
  assert.equal(canFulfilVendorOrder(codOrder(), "ACCEPTED", { vendor, activationVerified: true }), true);
  assert.equal(canFulfilVendorOrder(codOrder({ capabilities: {} }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ capabilities: { can_accept: false } }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder(), "ACCEPTED", { vendor: { ...vendor, status: "pending" }, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder(), "ACCEPTED", { vendor, activationVerified: false }), false);
});

test("payment label alone, malformed payment state, mixed items and wrong vendor fail closed", () => {
  assert.equal(canFulfilVendorOrder(codOrder({ confirmationState: undefined }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ confirmationState: "AWAITING_PAYMENT" }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ paymentStatus: "UNKNOWN" }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ items: [{ status: "NEW" }, { status: "ACCEPTED" }] }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ vendorProfileId: "vendor-b" }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ status: "DELIVERED" }), "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder(codOrder({ status: "CONFIRMED" }), "ACCEPTED", { vendor, activationVerified: true }), true, "Codex may issue a vendor-line grant while the aggregate order is already confirmed");
});

test("server action grants match line status even when another vendor has advanced the overall order", () => {
  const mixedVendorOrder = codOrder({
    status: "PACKED", orderStatus: "PACKED", paymentStatus: "PENDING", confirmationState: "CONFIRMED_COD",
    capabilities: { can_accept: false, can_pack: true }, items: [{ status: "ACCEPTED" }],
  });
  assert.equal(canFulfilVendorOrder(mixedVendorOrder, "PACKED", { vendor, activationVerified: true }), true);
  assert.equal(canFulfilVendorOrder({ ...mixedVendorOrder, status: "DELIVERED", orderStatus: "DELIVERED" }, "PACKED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder({ ...mixedVendorOrder, orderStatus: "CONFIRMED" }, "PACKED", { vendor, activationVerified: true }), false, "conflicting order status aliases fail closed");
  const newLineInAdvancedOrder = { ...codexC29VendorWireOrder, status: "PACKED", orderStatus: "PACKED" };
  assert.equal(canFulfilVendorOrder(newLineInAdvancedOrder, "ACCEPTED", { vendor, activationVerified: true }), true);
});

test("TEST online confirmation is distinct from paid/settled money and requires server grant", () => {
  const simulated = codOrder({ status: "PLACED", paymentMethod: "UPI", paymentStatus: "SIMULATED", confirmationState: "CONFIRMED_SIMULATED" });
  assert.equal(canFulfilVendorOrder(simulated, "ACCEPTED", { vendor, activationVerified: true }), true);
  assert.equal(canFulfilVendorOrder({ ...simulated, paymentStatus: "PAID" }, "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder({ ...simulated, paymentMethod: "COD" }, "ACCEPTED", { vendor, activationVerified: true }), false);
  assert.equal(canFulfilVendorOrder({ ...simulated, capabilities: { can_accept: false, can_pack: false } }, "ACCEPTED", { vendor, activationVerified: true }), false);
});

test("vendor mutation accepts Codex confirmed and idempotent response envelopes only", () => {
  const success = { status: "success", changed: true, idempotent: false, fulfillmentStatus: "ACCEPTED", orderStatus: "CONFIRMED", capabilities: { can_accept: false, can_pack: true } };
  assert.equal(vendorActionResultConfirmed(success, "ACCEPTED"), true);
  assert.equal(vendorActionResultConfirmed({ ...success, changed: false, idempotent: true }, "ACCEPTED"), true);
  assert.equal(vendorActionResultConfirmed({ ...success, status: "ACCEPTED" }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, fulfillmentStatus: "PACKED" }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, idempotent: false, changed: false }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, idempotent: true, changed: true }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, orderStatus: "DELIVERED" }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, orderStatus: "PROCESSING" }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, capabilities: { can_accept: false, can_pack: false } }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, capabilities: undefined }, "ACCEPTED"), false);
  assert.equal(vendorActionResultConfirmed({ ...success, orderStatus: "PACKED" }, "ACCEPTED"), true, "a different vendor's packed line may advance the aggregate order");
  const packed = { ...success, changed: true, idempotent: undefined, fulfillmentStatus: "PACKED", orderStatus: "PACKED", capabilities: { can_accept: false, can_pack: false } };
  assert.equal(vendorActionResultConfirmed(packed, "PACKED"), true);
  assert.equal(vendorActionResultConfirmed({ ...packed, orderStatus: "CONFIRMED" }, "PACKED"), false);
});

test("latest C29 order projection includes confirmed state and action grants, never fabricated by the frontend", () => {
  assert.equal(pendingVendorAction(codexC29VendorWireOrder), "ACCEPTED");
  assert.equal(canFulfilVendorOrder(codexC29VendorWireOrder, "ACCEPTED", { vendor, activationVerified: true }), true);
  assert.deepEqual(codexC29VendorWireOrder.capabilities, { can_accept: true, can_pack: false });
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
