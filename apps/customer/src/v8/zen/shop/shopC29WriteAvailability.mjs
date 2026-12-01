// C29 Shop S3 currently closes these non-read order-domain operations in
// backend/v8-customer-gate.cjs. Keep their controls unavailable until the
// backend contract changes; a test-build flag does not override this gate.
const CLOSED_WRITES = Object.freeze({
  checkoutQuote: Object.freeze({ method: "POST", path: "/api/orders/pricing-quote", available: false }),
  orderCreate: Object.freeze({ method: "POST", path: "/api/orders", available: false }),
  receiptConfirmation: Object.freeze({ method: "POST", path: "/api/orders/:id/confirm-receipt", available: false }),
  vendorFulfilment: Object.freeze({ method: "PUT", path: "/api/vendor/orders/:id/status", available: false }),
});

export const SHOP_S3_WRITE_BLOCKER = Object.freeze({
  status: 404,
  code: "SHOP_FEATURE_DISABLED",
  message: "The C29 Shop S3 gate currently refuses this write with 404 SHOP_FEATURE_DISABLED. No state change was sent.",
});

export function shopWriteAvailable(capability) {
  return CLOSED_WRITES[capability]?.available === true;
}

export function shopWriteContract(capability) {
  const contract = CLOSED_WRITES[capability];
  return contract ? { method: contract.method, path: contract.path } : null;
}
