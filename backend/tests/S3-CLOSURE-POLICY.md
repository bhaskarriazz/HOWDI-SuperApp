# Shop S3 closure — active test policy

**Gate (must pass):** `S3_PG_URL=<disposable pg> node backend/tests/s3-closure-gate.cjs`
(also `npm run test:s3-gate` with the same variable). It runs the gate unit tests, the S3 closure profile
(`shop-s3-closure-pg`), v8-customer-pg 06 (legacy `/api/orders/**`), 07 (raw entry points), 09 (extended closure) and
08 (the Vibes checkout authorization correction, tested **without** the gate).

**Historical baseline (kept, not a gate):** `tests/shop-s2-pg` — the 179 pre-closure assertions and their logs. It
exercises the legacy quote/order endpoints and therefore fails 30 assertions on a closed server **by design**. Nothing
in it was edited or deleted.

**Closed under S3 (server-side, before any handler):** every non-read request under `/api/orders/**`;
Vibes `checkout-journey/start|complete`, `cart-checkout-start`, `direct-checkout/issue|link-order`,
`selection/validate|consume`, `live/:room/checkout-start`; every non-read request under `/api/vendor/orders`,
`/api/vendor/returns`, `/api/vendor/shipments`. **Open by classification:** all GETs; `POST /api/shop/cart/validate`;
cart-sync, save-for-later, live cart add and analytics/attribution events (no order, payment, refund or return state).
Reopening S3 requires a founder decision; the authorization checks in 08 stay in force regardless.
