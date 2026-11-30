# HOWDI Issue #148 — F1 Vendor OS + Customer Shop walkthrough

## Source and entry

- Worktree: `howdi-role-after-login-studio-20261128`
- Branch: `cw2/all-role-after-login-studio-20261128`
- Source base: `5919017c358358fe5d5b4d75299c09b2b89c1d53`
- Entry: `/founder-role-studio.html` (local Vite review entry)
- F1 source commit: `29c25824adc40d90562b0a2d7c8da724182ab9ea`
- Final branch HEAD includes this receipt in a follow-up documentation commit.
- This is a mounted local React review studio, not a native production route or hosted build.

## Implemented in the review studio

The Issue #148 **first slice only** provides a clickable customer/vendor/delivery scenario alongside the existing mounted Seller BZ02 Business OS source screen.

- Customer: search the fictional catalogue, open details, set quantities, review a temporary cart and fictional address, inspect the numeric TEST-MODE breakdown, choose an unpaid COD scenario or simulated wallet outcome, track the local order, cancel before vendor acceptance, confirm local delivery, request a return, inspect history and reorder.
- Vendor: view fictional daily/7-day/month totals; separate received, pending, accepted, preparing, packed, shipped, out-for-delivery, delivered, cancelled and return-requested counts; view units in hand, low stock and out-of-stock counts; add/edit a fictional product draft; edit fixture stock; toggle a local draft/published label; advance the shared local order through accept, prepare and pack; review/accept/decline a local return request.
- Delivery partner: see the carrier-unavailable state and add local out-for-delivery/delivered timeline events. No dispatch or carrier request is made.
- The existing production React `BZ02` Business OS component is mountable from the review panel using deterministic, read-only fictional GET fixtures. The fixture is not an authenticated vendor grant.

## Persistence and service boundary

**Persisted by this slice: nothing.** F1 customer and vendor changes exist only in React memory. They disappear on refresh and are never written to local storage, an account, an API or a ledger.

**Synthetic only:** products, product edits, inventory, financial totals, all orders, address, checkout outcomes, status transitions, carrier timeline, cancellation, return decision and order history. `SIMULATED_PAID` is a local label only and does not represent a captured payment.

**Backend source contracts inspected, but not called by the scenario:** `GET /api/vendor/me`, `GET /api/vendor/orders`, `GET /api/vendor/products`, `GET /api/shop/catalogue/products`, and the existing gated `POST /api/v8/sandbox/checkout/orders` contract. The BZ02 fixture adapter intercepts the allowlisted reads in memory and rejects all mutations before network dispatch. The Playwright run observed zero network API requests.

The checkout service requires an authenticated account and an approved disposable preview database/schema. The local backend/preview environment was unavailable during this work, so there is no authenticated or database-backed checkout acceptance. Product writes, vendor order mutations, address persistence, return policy, carrier tracking, GST calculation, commission, gateway cost and seller receivable/settlement remain backend/provider dependencies. The TEST-MODE amount is indicative only; tax, commission, provider cost and receivable are explicitly unconfigured. `MONEY_DISABLED=true` remains in effect.

## Evidence

Evidence is under `apps/customer/evidence/role-studio/`:

- `f1-browser-verification.json`
- Responsive Light/Dark captures at 390, 768, 1024, 1280 and 1440 px.
- Vendor dashboard summary capture at 1440 px Light.
- Customer quote and local test-order captures.
- Vendor fulfilment and local inventory captures.
- Mounted BZ02 source-screen capture.

Classification: source-rendered Chromium and synthetic component evidence only. It is not authenticated backend acceptance, founder visual approval, beta verification or release approval.

## Handoff boundary

Antigravity/Codex can connect the existing seller/customer screens to the inspected APIs after an authorized authenticated preview runtime and contracts are available. Preserve the fixture mode as visibly synthetic; do not route this local scenario into production navigation or treat it as an account, store, order, payment, dispatch, return, or ledger record.
