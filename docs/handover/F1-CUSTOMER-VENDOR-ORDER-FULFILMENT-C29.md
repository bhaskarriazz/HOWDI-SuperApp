# F1 Customer–Vendor–Order–Fulfilment frontend handoff

**Work branch:** `cw2/f1-customer-vendor-order-fulfilment-20261201`  
**Source base:** `2c762288e69a5c562cc65edbd83403ae17252240`  
**Scope:** C29 existing frontend and API contracts only. No backend, database, payment, provider, or identity changes.

## Master Tracker crosswalk

Source: Master Tracker workbook, `Beta Feature Inventory` tab. The rows below are the tracker’s 10-Nov snapshot; its status labels are historical inventory, not runtime or visual acceptance.

| Tracker ID / row | Existing HOWDI screen | F1 status in this batch |
| --- | --- | --- |
| `JOURNEY-CUSTOMER` / 664 | Sign-up → Home → Shop | Existing customer/product/cart/order reads preserved; no end-to-end authenticated acceptance claimed. |
| `G06` / 54 | My HOWDI | Existing session identity, role/application summary reads (`GET /api/my-howdi/roles`, plus the legacy rider application read), role routes and sign-out preserved. G06 has no separate account-edit API contract; profile editing remains on its existing G05 route. This batch adds no account persistence. |
| `ADR1` / 52 | Address book | Existing `GET /api/addresses/me`, `POST /api/addresses`, `PUT /api/addresses/:id`, and `DELETE /api/addresses/:id` flow preserved; successful edits close and reload the account-scoped address list. Address ownership remains server-side. Historical Tracker visual status is still pending and is not upgraded here. |
| `SH02` / 100, `SH03` / 101 | Product discovery and detail | Existing catalogue reads and product actions preserved. |
| `SH04` / 102 | Bag | Existing account-scoped persistent cart and cart validation preserved. |
| `SH05` / 103 | Checkout | Quote and order controls disabled while the server’s C29 S3 write gate returns `404 SHOP_FEATURE_DISABLED`. |
| `SH06` / 104, `SH07` / 105 | Order tracking; return/refund support | Existing order history and support-ticket receipt preserved. Direct receipt confirmation and real return/refund mutations remain blocked. |
| `JOURNEY-VENDOR` / 665 | Vendor register → catalogue → orders | Existing application and catalogue work preserved; this batch adds read-only shipment-event history to `BZ05`. No end-to-end authenticated acceptance claimed. |
| `BZ01` / 351, `BZ03` / 353, `BZ04` / 354, `BZ05` / 355 | Application, catalogue, Product Studio, Orders | Application draft/resume/submit and catalog/product APIs preserved. `BZ05` now reads shipment events and disables globally refused status writes. |

## Changed screens and persisted outcomes

### BZ05 — Vendor Orders

- **Source:** `apps/customer/src/v8/zen/roles/ZenBizA.jsx`; parser: `apps/customer/src/v8/zen/shop/shopVendorShipmentEvents.mjs`.
- **Read APIs:** `GET /api/vendor/orders`, `GET /api/vendor/returns`, and, on an explicit click, `GET /api/vendor/shipments/:shipmentId/events`.
- **Read outcome:** The new event panel displays only event records returned by the server. The route authenticates the Vendor, matches `order_shipments.vendor_profile_id` to that Vendor, and strips provider-record correlation markers before returning notes. Event reads create no state change. Empty history is shown as empty; failed reads show the API error and require a manual retry.
- **Permissions/session:** The existing `VendorGate` requires an active, verified capability. The event request is keyed to `moduleSessionKey`, aborted on unmount, and discarded if the session changes. Server-side shipment ownership remains authoritative.
- **Disabled write:** `PUT /api/vendor/orders/:id/status` is refused by the global `commerceWrite` S3 gate before its handler, even if `GET /api/vendor/orders` includes a per-order action grant. Accept/Pack are disabled and labeled unavailable. No write is attempted.
- **Unchanged boundary:** Returns are read-only. No vendor return approval, courier booking, shipment transition, tracking poll, or refund is initiated.

### SH05 — Customer Checkout

- **Source:** `apps/customer/src/v8/zen/shop/ShopOrderCheckout.jsx`; write gate: `apps/customer/src/v8/zen/shop/shopC29WriteAvailability.mjs`.
- **Reads preserved:** `GET /api/addresses/me`; account bag and current catalogue remain owned by their existing APIs.
- **Disabled writes:** `POST /api/orders/pricing-quote` is closed because it writes a quote lock; `POST /api/orders` is also closed. Both are covered by the backend’s non-read `/api/orders/**` S3 rule. The quote and order controls are disabled in every frontend build, including the test-order build flag, and click handlers repeat the guard.
- **Persisted outcome:** None for quotation or order creation. The UI names the exact `404 SHOP_FEATURE_DISABLED` blocker and states that no quote, order, or payment request was sent. Sample cart totals remain labeled display-only.
- **Permissions/session:** Address state, quote records, and idempotency key remain bound to the current customer session and cart/address fingerprint.

### SH06 — Customer Order Tracking

- **Source:** `apps/customer/src/v8/zen/shop/ShopOrders.jsx`.
- **Read API:** `GET /api/orders/me` remains the source of order, shipment, and any previously recorded receipt data.
- **Disabled write:** `POST /api/orders/:id/confirm-receipt` is closed by the same `/api/orders/**` S3 rule. The action is hidden; a delivered order with no recorded receipt shows the exact blocker. A receipt already present in the server read model remains displayed as confirmed.
- **Permissions/session:** The existing screen key uses `moduleSessionKey` and order ID; stale account responses are discarded. Reorder continues to require cart sync, server result parsing, and cart readback.

## Existing truthful support outcomes

- `SH07` return/cancellation review uses the existing authenticated `POST /api/support/tickets` and `GET /api/support/tickets/me` paths. A confirmed result is a support ticket code/status only; it does not cancel the order, create a return, book a courier, or issue a refund.
- Direct order cancellation, return creation, refunds, checkout quotation/order creation, receipt confirmation, vendor order transitions, and shipment writes remain blocked by C29 S3. `MONEY_DISABLED=true` remains in force.

## Focused verification and acceptance level

- Unit tests cover the C29 write gate map and strict shipment-event DTO parsing, including malformed records and provider-marker removal.
- The existing Shop safety tests remain the evidence for order-action DTO grants, session-bound checkout fingerprints, and no automatic replay.
- A customer production build and the pure backend gate unit test are required for this batch. These are synthetic/source checks only; authenticated PostgreSQL and hosted acceptance are still outstanding.

## Exact remaining blockers

1. The backend/release owner must explicitly reopen or replace the C29 S3 order-write contract before checkout quotes, order creation, receipt confirmation, cancellation, returns/refunds, and vendor fulfilment mutations can be enabled.
2. Authenticated disposable PostgreSQL verification is not available or authorized in this batch; no database startup, provider call, production data write, or money activity was performed.
3. Hosted Customer/Vendor role, tenant, Account A→B, status-transition, and readback acceptance remains pending.
