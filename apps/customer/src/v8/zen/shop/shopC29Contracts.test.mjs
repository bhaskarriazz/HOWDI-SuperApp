import test from "node:test";
import assert from "node:assert/strict";
import {
  allShipmentsDelivered,
  canIncreaseCartQuantity,
  orderItemsFromBag,
  parseCreatedOrder,
  parseOrderQuote,
  parseReceiptConfirmation,
  parseVendorOrderReport,
  receiptFromOrderReadModel,
} from "./shopC29Contracts.mjs";

const report = period => ({
  status: "success", version: "C29-B1-REPORT-1", period, window: { startsAt: "2026-11-01T00:00:00.000Z" },
  orders: { total: 2, cancelled: 0, exceptions: 0, providerConfirmed: 0, fulfilmentCounts: { NEW: 2 } },
  inventory: { publishedProducts: 3, lowStockProducts: 1, outOfStockProducts: 0 },
  sales: { currency: "INR", units: 2, placedLineTotal: 240, recordedPlatformCommission: 12,
    expectedVendorNetBeforeProviderFeesTaxRefunds: null, estimatedNetUnavailableReason: "COMMERCIAL_SNAPSHOT_INCOMPLETE",
    providerFeeStatus: "NOT_DEDUCTED_UNLESS_CONFIGURED", settlementStatus: "NOT_A_SETTLEMENT_OR_PAYMENT_CONFIRMATION" },
  sandbox: { moneyOperations: "disabled", realPayments: false },
});

test("vendor report accepts owner report DTO, keeps unavailable net null", () => {
  const parsed = parseVendorOrderReport(report("week"), "week");
  assert.equal(parsed.sales.expectedVendorNetBeforeProviderFeesTaxRefunds, null);
  assert.equal(parsed.sandbox.realPayments, false);
});

test("vendor report rejects missing or unsafe financial values instead of substituting zero", () => {
  const bad = report("day"); bad.sales.recordedPlatformCommission = null;
  assert.throws(() => parseVendorOrderReport(bad, "day"), /invalid totals/);
  assert.throws(() => parseVendorOrderReport({ ...report("day"), sandbox: { moneyOperations: "enabled", realPayments: true } }, "day"), /safeguards/);
});

test("vendor report period must match selected filter", () => {
  assert.throws(() => parseVendorOrderReport(report("week"), "month"), /period/);
});

test("checkout payload contains only valid authenticated bag product references and quantities", () => {
  assert.deepEqual(orderItemsFromBag([{ productId: 42, variantId: "8", quantity: 2 }]), [
    { product_id: "42", variant_id: "8", quantity: 2 },
  ]);
  assert.throws(() => orderItemsFromBag([{ productId: "", quantity: 1 }]), /invalid/);
  assert.deepEqual(orderItemsFromBag([{ productId: "2", quantity: 11 }, { productId: "3", quantity: 99 }]), [
    { product_id: "2", variant_id: null, quantity: 11 },
    { product_id: "3", variant_id: null, quantity: 99 },
  ]);
  assert.throws(() => orderItemsFromBag([{ productId: "2", quantity: 0 }]), /invalid/);
});

test("cart increase follows the server's validated stock-aware maximum", () => {
  const available = { status: "ok", maxQuantity: 99 };
  assert.equal(canIncreaseCartQuantity(10, available), true);
  assert.equal(canIncreaseCartQuantity(11, available), true);
  assert.equal(canIncreaseCartQuantity(98, available), true);
  assert.equal(canIncreaseCartQuantity(99, available), false);
  assert.equal(canIncreaseCartQuantity(100, available), false);
  assert.equal(canIncreaseCartQuantity(10, { status: "ok", maxQuantity: 10 }), false);
  assert.equal(canIncreaseCartQuantity(9, { status: "insufficient_stock", available: 20 }), false);
  assert.equal(canIncreaseCartQuantity(1, { status: "ok" }), false);
});

test("quote must include an unexpired server token and authoritative totals", () => {
  assert.equal(parseOrderQuote({ status: "success", quote_token: "q".repeat(32), expires_at: new Date(Date.now() + 60_000).toISOString(),
    pricing: { subtotal: 100, discountTotal: 0, shippingTotal: 10, taxTotal: 0, grandTotal: 110 } }).pricing.grandTotal, 110);
  assert.throws(() => parseOrderQuote({ status: "success", quote_token: "q", expires_at: new Date(Date.now() - 60_000).toISOString(), pricing: {} }), /unexpired/);
});

test("order and receipt are accepted only from server-confirmed DTOs", () => {
  const order = parseCreatedOrder({ status: "success", order: { id: "1f59405e-8b85-4cc2-a3ef-2cab0aef6c68", order_number: "HOWDI-1", status: "PLACED", payment_status: "PENDING", grand_total: 110 } });
  assert.equal(order.status, "PLACED");
  assert.deepEqual(parseReceiptConfirmation({ status: "success", receipt: { status: "CUSTOMER_CONFIRMED", shipmentCount: 1 } }), { status: "CUSTOMER_CONFIRMED", shipmentCount: 1 });
  assert.throws(() => parseCreatedOrder({ status: "success", order: { id: "x" } }), /complete order/);
  assert.throws(() => parseReceiptConfirmation({ status: "success", receipt: { status: "DELIVERED", shipmentCount: 1 } }), /confirm receipt/);
});

test("receipt action requires every server-listed shipment to be delivered", () => {
  assert.equal(allShipmentsDelivered({ shipments: [{ status: "DELIVERED" }] }), true);
  assert.equal(allShipmentsDelivered({ shipments: [{ status: "DELIVERED" }, { status: "IN_TRANSIT" }] }), false);
  assert.equal(allShipmentsDelivered({ shipments: [] }), false);
});

test("receipt confirmation is restored only when every shipment read model contains the persisted event", () => {
  const orderReadModel = { payment_status: "PENDING", fulfillment: { split_shipment: true, shipment_count: 2, shipments: [
    { shipment_number: 1, status: "DELIVERED", events: [{ type: "SHIPPED", status: "SHIPPED", note: null, at: "2026-11-28T09:00:00Z" },
      { type: "CUSTOMER_RECEIPT_CONFIRMED", status: "DELIVERED", note: null, at: "2026-11-28T10:00:00Z" }] },
    { shipment_number: 2, status: "DELIVERED", events: [{ type: "CUSTOMER_RECEIPT_CONFIRMED", status: "DELIVERED", note: null, at: "2026-11-28T10:00:00Z" }] },
  ] } };
  assert.deepEqual(receiptFromOrderReadModel(orderReadModel), { status: "CUSTOMER_CONFIRMED", shipmentCount: 2 });
  assert.equal(orderReadModel.payment_status, "PENDING", "receipt projection is non-financial");
  assert.equal(receiptFromOrderReadModel({ fulfillment: { shipments: [
    { events: [{ type: "CUSTOMER_RECEIPT_CONFIRMED", status: "DELIVERED", note: null, at: "2026-11-28T10:00:00Z" }] }, { events: [] },
  ] } }), null);
  assert.equal(receiptFromOrderReadModel({ fulfillment: { shipments: [] } }), null);
});
