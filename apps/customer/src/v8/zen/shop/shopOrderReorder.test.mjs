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

test("Reorder accepts grouped repeated product variants and backend-permitted quantities above ten", () => {
  const grouped = {
    ...response(),
    summary: { sourceLines: 2, added: 1, alreadyInCart: 0, unavailable: 0, cartFull: 0 },
    items: [{ productId: "81", variantId: "blue", quantity: 12, status: "added" }],
  };
  const result = parseShopOrderReorder(grouped);
  assert.equal(result.summary.sourceLines, 2);
  assert.deepEqual(result.items, [{
    productId: "81", variantId: "blue", quantity: 12, status: "added", code: "", message: "",
  }]);
});

test("unavailable Reorder outcomes may omit quantity and product identifiers while retaining strict totals", () => {
  const partial = {
    ...response(),
    summary: { sourceLines: 3, added: 0, alreadyInCart: 0, unavailable: 3, cartFull: 0 },
    items: [
      { productId: "81", status: "unavailable", quantity: null },
      { variantId: "blue", status: "unavailable", quantity: 2 },
      { status: "unavailable", quantity: "" },
    ],
  };
  const result = parseShopOrderReorder(partial);
  assert.deepEqual(result.items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })), [
    { productId: "81", variantId: null, quantity: null },
    { productId: null, variantId: "blue", quantity: 2 },
    { productId: null, variantId: null, quantity: null },
  ]);
  assert.throws(() => parseShopOrderReorder({
    ...partial,
    items: [{ productId: { malformed: true }, status: "unavailable", quantity: null }],
  }), /invalid Reorder item result/);
  assert.throws(() => parseShopOrderReorder({
    ...partial,
    summary: { ...partial.summary, sourceLines: 2 },
  }), /totals did not match/);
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
  assert.equal(parseShopCartSnapshot({ lines: [{ productId: "81", quantity: 12 }] })[0].quantity, 12);
  assert.throws(() => parseShopCartSnapshot({ lines: [{ productId: "81", quantity: 0 }] }), /invalid account bag/);
  assert.throws(() => parseShopCartSnapshot({ lines: [{ productId: "81", quantity: Number.MAX_SAFE_INTEGER + 1 }] }), /invalid account bag/);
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
