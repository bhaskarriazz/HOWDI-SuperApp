import assert from "node:assert/strict";
import test from "node:test";
import { describeShopReorderError, parseShopCartSnapshot, parseShopOrderReorder } from "./shopOrderReorder.mjs";

const response = () => ({
  status: "success",
  mode: "add_missing_order_items",
  checkout_enabled: false,
  summary: { sourceLines: 4, added: 1, alreadyInCart: 1, unavailable: 1, cartFull: 1 },
  items: [
    { productId: "81", variantId: null, quantity: 2, status: "added" },
    { productId: "82", variantId: "9007199254740993", quantity: 1, status: "already_in_cart" },
    { productId: "83", variantId: null, quantity: 1, status: "unavailable", code: "PRODUCT_UNAVAILABLE" },
    { productId: "84", variantId: null, quantity: 1, status: "cart_full", code: "CART_LINE_LIMIT" },
  ],
});

test("Reorder accepts the exact partial-success contract and retains safe string identities", () => {
  const result = parseShopOrderReorder({ payload: response() });
  assert.equal(result.checkout_enabled, false);
  assert.equal(result.mode, "add_missing_order_items");
  assert.deepEqual(result.summary, { sourceLines: 4, added: 1, alreadyInCart: 1, unavailable: 1, cartFull: 1 });
  assert.equal(result.items[1].variantId, "9007199254740993");
});

test("Reorder rejects checkout-enabled, mismatched, malformed, or unknown item responses", () => {
  assert.throws(() => parseShopOrderReorder({ ...response(), checkout_enabled: true }), /complete Reorder/);
  assert.throws(() => parseShopOrderReorder({ ...response(), summary: { ...response().summary, added: 2 } }), /totals did not match/);
  assert.throws(() => parseShopOrderReorder({ ...response(), items: [{ ...response().items[0], status: "created_order" }] }), /invalid Reorder item/);
});

test("account bag readback is validated and normalized without a write contract", () => {
  assert.deepEqual(parseShopCartSnapshot({ status: "success", lines: [{ product_id: "81", variant_id: "22", quantity: 2, product_name: "Mug", unit_price: 99 }] }), [
    { productId: "81", variantId: "22", quantity: 2, name: "Mug", image: "", maker: "", option: "", unitPrice: 99 },
  ]);
  assert.deepEqual(parseShopCartSnapshot({ payload: { lines: [] } }), []);
  assert.throws(() => parseShopCartSnapshot({ lines: [{ productId: "81", quantity: 11 }] }), /invalid account bag/);
});

test("Reorder maps authenticated, missing, conflict, and unavailable responses", () => {
  assert.equal(describeShopReorderError({ status: 401, code: "CUSTOMER_SESSION_REQUIRED" }).kind, "auth");
  assert.equal(describeShopReorderError({ status: 404, code: "ORDER_NOT_FOUND" }).kind, "missing");
  assert.equal(describeShopReorderError({ status: 409, code: "ORDER_HAS_NO_REORDERABLE_ITEMS" }).kind, "empty");
  assert.equal(describeShopReorderError({ status: 409, code: "OTHER_CONFLICT" }).kind, "conflict");
  assert.equal(describeShopReorderError({ status: 503, code: "SHOP_REORDER_UNAVAILABLE" }).uncertain, true);
});

test("ambiguous transport failures are never labelled as a confirmed mutation", () => {
  assert.equal(describeShopReorderError(Object.assign(new Error("offline"), { sent: false })).kind, "offline");
  assert.equal(describeShopReorderError(Object.assign(new Error("response lost"), { sent: true })).uncertain, true);
  assert.equal(describeShopReorderError(new TypeError("network error")).uncertain, true);
});
