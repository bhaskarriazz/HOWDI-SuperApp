# CW2 Shop completion handoff — 12 November 2026

Base: `35a95d64499e0a5f076d90056f336bf0e05f6004`. Isolated branch: `cw2/shop-completion-20261112`.

Implemented: live-session request and local-bag fencing; private route/form reset on account/session changes; purchase-bound reviews, public approved reviews, wishlist controls/list; reuse of delivered Business OS screens under the guarded Shop context. Existing seller screens, accepted bag storage/claim policy, fulfilment, shipment/webhook security, checkout closure, App/ZenHost/ZenKit and Spark PR80 are preserved.

## New API contract

- `POST /api/shop/reviews`: `order_item_id`, integer `rating` 1–5, nonblank `text` <=2000, optional approved `tags`, boolean `thank_maker`, `idempotency_key` 16–100 word/hyphen characters. Session-derived customer must own a DELIVERED item. 200 pending/replay; 400 invalid; 401 missing/revoked; 404 inaccessible purchase; 409 changed-key payload, already reviewed or undelivered. Transaction-scoped customer lock prevents duplicates. Audit failure rolls back the review.
- `GET /api/shop/reviews/mine`: own reviews only, bounded 100.
- `GET /api/shop/products/:numericId/reviews`: existing catalogue resolver must authorize visibility; approved-only, latest 50 plus total count/average; public @handle, no owner/order/session/request identifiers.
- `GET /api/admin/shop/reviews`: pending queue, bounded 100.
- `POST /api/admin/shop/reviews/REV-.../decision`: APPROVED/REJECTED plus reason <=500. Individual active staff session, verified MFA and existing GLOBAL `shop.moderate` grant. Organisation/shared identities refused. Status and append-only event commit atomically. Concurrent/repeated decisions conflict.

## Shared-source dependency — NOT APPLIED

`shop-reviews-registration.patch` contains exact proposed changes to `backend/server.js` and `backend/admin-route-policy.cjs`. Catalogue helpers are request-local; registration deliberately occurs inside the existing HTTP handler. Codex Main owns coordination/integration. There is no protected-file lease or production registration in this branch. Tests compile those exact additions in memory against the actual server and route policy; protected disk files stay unchanged. Do not mistake this for published source integration.

`backend/schema/shop-reviews.sql` is an UNNUMBERED owner-bootstrap proposal, not a migration allocation. It depends only on existing users, orders, order_items and public profiles. It was applied exclusively to CW2 disposable PG16 fixtures. No 0036, production SQL or financial activation. Runtime never performs DDL. Main must reconcile bootstrap ownership and runtime table/sequence grants before registering production routes.

Admin UI/intake integration is still required. No new Admin transport was added: it must use Main's accepted staff-session boundary and RBAC, with no stale action dispatched under another staff identity.

## Reproduction

Root `npm ci --ignore-scripts`; Customer build `npm run build --workspace apps/customer`. Existing backend has no lockfile; declared backend dependencies were installed with `--package-lock=false` and versions captured in evidence. Backend dependency locking remains a release prerequisite owned by Main.

New PG tests require explicit owner and restricted-runtime URLs identifying the SAME loopback `cw2_*_preview` database. `tests/disposable-shop-learn.cjs` refuses other targets. Owner applies schema only to its newly created synthetic fixture. Never run these fixtures against production or use the disputed migration runner.

`SHOP_REVIEWS_PG_URL` + `SHOP_REVIEWS_RUNTIME_PG_URL`: `node --test backend/tests/shop-reviews-pg.test.cjs`.

Actual HTTP fixture: set `WORKER_PG_URL`, `TEST_RUNTIME_DATABASE_URL`, `TEST_SERVER_FILE=<checkout>/backend/tests/shop-reviews-server.cjs`, `HOWDI_PREVIEW_SCHEMA_READY=1`, `MONEY_DISABLED=true`, then `node backend/tests/shop-reviews-http.cjs`.

Browser: run the locked Customer Vite server on loopback, open `/tests/browser/shop-learn/`; run `apps/customer/tests/shop-learn-mounted.browser.mjs` with `MODULE_TARGET=shop`, `FIXTURE_BASE`, `EVIDENCE_DIR`, optional `PLAYWRIGHT_MODULE`/`CHROMIUM_PATH`. Browser responses are explicit synthetic fixtures; actual HTTP/PG evidence is separate. Filters `FOCUS_CASE`/`FOCUS_WIDTH` rerun only affected cases. Playwright used 1.65.0; Chromium version is in the handoff manifest.

## Preserved operational holds

`MONEY_DISABLED=true`; checkout/order creation, returns/cancellation financial paths remain closed. This branch does not enable real orders, charges, payouts or refund processing. Known inherited legacy `GET /api/shop/products?q=...` returns 500; new Zen discovery uses the verified catalogue API. Shared-server owner must resolve the legacy route separately. Hosted verification and integration acceptance are not claimed.

## Existing reporting integration completed

The shared ContentReport control now connects products/courses to the existing `/api/connect/trust-moderation/report` endpoint and the existing Admin moderation queue. It reuses approved `REPORT_REASONS`, normalizes the self-harm label to the accepted `SELF_HARM` wire format, never supplies a reporter identity and uses the module's live session fence. Confirmed, error/retry, guest and pending-logout states are explicit. Reports do not promise automatic content removal. Labels have a minimum 44px target and the existing ZSheet contains focus.

Authenticated restricted-PG HTTP: 14/14 PASS, including spoofed reporter ignored, retry deduplication, product/course persistence, revoked session refusal and visibility in the existing individual-MFA/global-grant Admin queue. Mounted browser: seven new report cases per module (four widths, two stale-dispatch boundaries, error/retry), zero page errors. No shared handler, schema or Admin source was modified. Remaining Admin dependencies concern new Shop review intake/UI and privileged Teacher approval/course enforcement, rather than the already working report queue.
