# Phase 3 — Move maps and synthetic checkout

Task HOWDI-PHASE-3-20261117 · Owner CW2 · 18 November 2026 (Asia/Kolkata).
Base `7c85372e417de808d80ae362974319e5fa42a115`, branch `cw2/phase3-maps-sandbox-20261118`.
Founder instruction: continue and complete implementation. This is an isolated source candidate; deployment, existing database changes and production money remain outside this delivery.

## Implemented

**Move maps:** opt-in geographic OpenStreetMap raster tiles in the existing Move map footprint, attribution, keyboard/drag pan, zoom, bounded route geometry, and step-by-step planned road directions from OSRM. Decorative location dots are not overlaid as a fake GPS fix. Tiles and endpoint sharing start only after the load button. Only visible tiles are requested, without prefetching or a bulk/offline tile cache. Route requests are authenticated, rate limited, deadline limited, response-size limited, and pinned to the fixed public OSRM host; redirects are rejected. No client-supplied upstream URLs or authorization headers are forwarded.

Pickup/drop inputs accept explicit `latitude,longitude` strings (for example `17.24,80.15` and `17.26,80.17`). Ordinary addresses are not guessed or geocoded, and the approved saved-address DTO is unchanged. Missing coordinates or a provider failure gives an honest unavailable state, not invented directions. The directions are planned steps, not live GPS guidance, traffic, rerouting, live driver telemetry, dispatch or an emergency service. OpenStreetMap/OSRM public services are suitable here for bounded non-production preview verification; production infrastructure, policies and quotas need their own decision.

**Sandbox checkout:** opt-in entry from the existing held SH05 checkout to a separate synthetic checkout, two explicitly synthetic catalogue items, a fake wallet, server-priced totals, success/decline simulation, persisted test orders and private order history. The real bag, saved delivery addresses, products, stock, vendor balances and payment tables are not consumed or changed by the sandbox. The catalogue intentionally does not accept real product IDs. This is not activation of the held Shop S3 checkout.

One PostgreSQL transaction creates the test account if needed, locks per account across processes, checks the canonical request hash, debits only the test balance when affordable/simulated-success, and inserts the test order. The same idempotency key replays the original order; different intent with the same key gets 409. A failed insert rolls back the debit. Failed or unaffordable simulations do not debit. No top-up, refund, payout, production order, stock reservation or fulfillment is implemented by the sandbox.

Both modules are delegated through the existing customer bridge; `backend/server.js` and the shared shell/router are unchanged. The financial hold has one narrowly documented exact POST exception for the synthetic order endpoint; all other holds remain. The optional previews fail closed without interrupting existing bridge initialization when unprovisioned.

## Default-off activation contract

Both services require **all** of: `NODE_ENV=test` or `development`, `HOWDI_PREVIEW_SANDBOX=1`, `MONEY_DISABLED=true`, and an actual PostgreSQL database name matching `howdi_*_preview`. They also require their own flags:

```text
HOWDI_MOVE_MAPS=1
HOWDI_MOVE_OSRM=1          # separate explicit upstream routing opt-in
HOWDI_SANDBOX_CHECKOUT=1
```

An authorized operator must provision `backend/sql/phase3-sandbox-checkout.sql` only on an approved disposable database (`howdi_disposable_preview`, `howdi_sandbox_preview`, or `howdi_disposable_*`) before enabling checkout. Both `howdi_b0_preview` and `howdi_b0_runtime` are explicitly denied. It creates exactly two sandbox-only tables and one index; it is not migration 0036 and was not applied to any existing preview/production database here. Startup performs SELECT-based readiness checks, not DDL. A restricted runtime needs SELECT/INSERT/UPDATE on the sandbox account table and SELECT/INSERT on the sandbox order table; no elevated database role, legacy-table privileges or production-wallet permissions are needed. Schema name is public under the existing architecture; provision grants through the approved operator process.

In this proxy-controlled workspace, Node 24 needs `NODE_USE_ENV_PROXY=1` to use its configured outbound proxy. Direct Node fetch timed out. No proxy URL, credential or certificate value is stored in this repository. Normal production networking is not inferred from this workspace.

## Verified evidence

- **40/40 test nodes PASS:** new service/gate and map-math tests plus existing SR-02 and V8 checkout-containment regressions. A Mercator longitude error was found by the initial round-trip/dateline tests and fixed; the assertions were retained.
- **13 PostgreSQL/HTTP subcases PASS** (14 Node nodes including wrapper): actual customer bridge, existing financial/legacy guards and a restricted PostgreSQL runtime. Verified auth/suspension checks, read-only configuration, server pricing, private history, exact replay/conflict, ten concurrent copies => one order/debit, simulated decline, insufficient funds, forced-insert rollback + same-key retry, unchanged legacy sentinel data, map consent/route/error/rate behavior, and immediate closure when production or money flags change. DDL/legacy reads/order updates were denied to that runtime.
- **43 existing frontend test nodes PASS**, including mounted Move entry screens, Move/session isolation, Shop bag preservation and request fencing. Some existing script files additionally report internal subcases; counts are not added together as product completion metrics.
- **Browser at 390 / 768 / 1280 / 1440 px PASS:** actual Shop ZenHost -> Node HTTP -> restricted PostgreSQL, including a deliberately lost response then same-key replay, private readback, declined test payment and account switching. Map checks cover opt-in before any tiles, route steps, pan/zoom, attribution, missing-coordinate honesty and account clearing. Browser tile/routing content is synthetic and visibly labelled in screenshots.
- **Actual public-provider smoke PASS:** OpenStreetMap returned tile `13/5919/3697` as a 256x256 PNG. The actual `createMoveMaps` handler, using real upstream fetch with workspace proxy support, returned OSRM HTTP 200, 3,747.3 m and 11 directions for the synthetic public test endpoints. See `live-provider-smoke.json`. This is not a deployed-host or personal-location test.
- Customer production build, backend syntax and whitespace checks: PASS. Existing large-bundle warning remains.

Eight screenshots and `browser-results.json` accompany this receipt. Existing approved Zen components/footprints are reused for the founder-requested maps and synthetic checkout behavior; no new founder visual acceptance, launch acceptance or verification of all historical registry entries is claimed.

## Reproduction

```sh
node --test backend/tests/phase3-services.test.cjs backend/tests/security-sr02.test.cjs backend/tests/v8-customer-gate.test.cjs apps/customer/tests/move-map-geometry.test.mjs
node --test apps/customer/tests/move-zen-lifecycle.test.mjs apps/customer/tests/move-integration-mounted.test.mjs apps/customer/tests/move-render-isolation.test.mjs apps/customer/tests/zen-shop-bag-isolation.test.mjs apps/customer/tests/shop-learn-session-request.test.mjs
npm run build --prefix apps/customer --workspaces=false
```

On a **fresh disposable loopback** `howdi_disposable_cw2_*` database, set `PHASE3_PG_URL` to the owner connection and run `node --test backend/tests/phase3-http-pg.test.cjs`. It provisions synthetic tables/roles/fixtures in that fresh database and never targets an existing preview. To run browser tests, point `PHASE3_PG_URL` at that test's restricted `howdi_cw2_runtime` role, provide Playwright/Chromium using `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` if needed, set `PHASE3_EVIDENCE_DIR`, then run `node apps/customer/tests/phase3-preview.browser.mjs`. Use a fresh database for each test session; fixed synthetic identities and fixtures are not a reset/recovery tool.

## Integration limits

This delivery is independent of Spark PR98 and does not overwrite it. Review/integrate through the existing source owner. No production environment was enabled, existing database changed, money moved, source merged or site deployed. Migration 0036 remains HOLD. Real addresses/geocoding, live navigation/dispatch and live checkout/payment acceptance remain outside this preview implementation.
