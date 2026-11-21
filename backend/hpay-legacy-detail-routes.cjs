"use strict";

const RETIRED = new Set([
  "/api/admin/hpay/transactions",
  "/api/admin/hpay/requests",
  "/api/admin/hpay/accounts",
  "/api/admin/hpay/risk-events",
]);

const RETIRED_RESPONSE = Object.freeze({
  status: "error",
  code: "HPAY_DETAIL_API_RETIRED",
  message: "Record-level HPay detail is unavailable. Use the aggregate read-only HPay oversight endpoint.",
});

function createHpayLegacyDetailRoutes({ sendJSON }) {
  if (typeof sendJSON !== "function") throw new TypeError("sendJSON is required");

  async function handle(req, res, url) {
    const pathname = url?.pathname || String(req.url || "").split(/[?#]/, 1)[0];
    const normalized = pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
    if (req.method !== "GET" || !RETIRED.has(normalized)) return false;

    res?.setHeader?.("Cache-Control", "no-store");
    sendJSON(res, 410, RETIRED_RESPONSE);
    return true;
  }

  return { handle };
}

module.exports = { createHpayLegacyDetailRoutes, RETIRED_RESPONSE, RETIRED_ROUTES: [...RETIRED] };
