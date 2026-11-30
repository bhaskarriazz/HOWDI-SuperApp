import assert from "node:assert/strict";
import test from "node:test";
import { describeProductEditStockError, describeVariantStockError, isValidVariantStock, parseVariantStockReceipt, vendorStockDraft } from "./vendorProductStock.mjs";

test("variant stock form seeds stable string IDs and accepts only API integer bounds", () => {
  assert.deepEqual(vendorStockDraft([{ id: 9007199254740993n.toString(), stock: 4 }, { id: 2, stock: 0 }]), {
    "9007199254740993": "4", "2": "0",
  });
  assert.equal(isValidVariantStock("2147483647"), true);
  assert.equal(isValidVariantStock("2147483648"), false);
  assert.equal(isValidVariantStock("1.5"), false);
  assert.equal(isValidVariantStock(""), false);
});

test("variant stock write requires a matching server receipt and variant readback", () => {
  const receipt = { status: "success", mode: "variant", variant: { id: "9", stock: 6 }, product: { id: "8", stock: 6, variantMatrix: [{ id: "9", stock: 6 }] } };
  assert.deepEqual(parseVariantStockReceipt(receipt, { variantId: "9", stock: 6 }), { product: receipt.product, matrix: receipt.product.variantMatrix });
  assert.throws(() => parseVariantStockReceipt({ ...receipt, variant: { id: "9", stock: 5 } }, { variantId: "9", stock: 6 }), /did not confirm/);
  assert.throws(() => parseVariantStockReceipt({ ...receipt, product: { ...receipt.product, variantMatrix: [] } }, { variantId: "9", stock: 6 }), /readback did not match/);
});

test("full product edit stock conflicts are surfaced with no retry guidance", () => {
  assert.match(describeProductEditStockError({ status: 409, code: "VARIANT_ID_REQUIRED" }).message, /specific variant/);
  assert.match(describeProductEditStockError({ status: 409, body: { code: "AGGREGATE_STOCK_LIMIT" } }).message, /No product changes were saved/);
});

test("variant stock conflicts identify the rejected update and any earlier committed rows", () => {
  assert.equal(describeVariantStockError({ status: 409, code: "VARIANT_ID_REQUIRED" }).uncertain, false);
  const result = describeVariantStockError({ status: 409, code: "AGGREGATE_STOCK_LIMIT" }, 1);
  assert.equal(result.uncertain, false);
  assert.match(result.message, /1 earlier variant update was confirmed saved/);
  assert.equal(describeVariantStockError(Object.assign(new Error("lost response"), { sent: true }), 0).uncertain, true);
  assert.equal(describeVariantStockError(Object.assign(new Error("offline"), { sent: false })).kind, "offline");
});
