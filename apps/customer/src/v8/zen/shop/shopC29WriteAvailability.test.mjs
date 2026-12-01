import test from "node:test";
import assert from "node:assert/strict";
import { shopWriteAvailable, shopWriteContract, SHOP_S3_WRITE_BLOCKER } from "./shopC29WriteAvailability.mjs";

test("C29 S3-blocked checkout and fulfilment writes remain unavailable in every frontend build", () => {
  assert.deepEqual(shopWriteContract("checkoutQuote"), { method: "POST", path: "/api/orders/pricing-quote" });
  assert.deepEqual(shopWriteContract("orderCreate"), { method: "POST", path: "/api/orders" });
  assert.deepEqual(shopWriteContract("receiptConfirmation"), { method: "POST", path: "/api/orders/:id/confirm-receipt" });
  assert.deepEqual(shopWriteContract("vendorFulfilment"), { method: "PUT", path: "/api/vendor/orders/:id/status" });
  for (const key of ["checkoutQuote", "orderCreate", "receiptConfirmation", "vendorFulfilment"]) {
    assert.equal(shopWriteAvailable(key), false, `${key} must not dispatch while the S3 gate is closed`);
  }
  assert.equal(SHOP_S3_WRITE_BLOCKER.status, 404);
  assert.equal(SHOP_S3_WRITE_BLOCKER.code, "SHOP_FEATURE_DISABLED");
  assert.match(SHOP_S3_WRITE_BLOCKER.message, /No state change was sent/);
});

test("unknown write capabilities fail closed", () => {
  assert.equal(shopWriteAvailable("futureWrite"), false);
  assert.equal(shopWriteContract("futureWrite"), null);
});
