# CW2 Shop + Learn final implementation handoff — 12 November 2026

Founder authorization: P0 Shop + Learn completion directive, 12 November. This child branch preserves PR #81 and Spark PR #80. It starts from Main's integrated Shop/Learn/Education source, not an old parallel implementation. Main remains the sole protected backend, migration/grant and hosting owner. No protected working file is edited by this package.

## New implementation

- BZ04 connects the existing product-media API: type/size limits, upload failure/retry, confirmed URLs in the product payload, pending-upload publish guard and account fencing after asynchronous FileReader. Invalid/fractional/negative stock cannot submit from the form.
- BZ01 restores pickup details from its actual persisted `productSummary` draft contract. Checkout preview includes the same disclosed delivery/gift fee as the bag. Order creation, payment and refunds remain disabled.
- BZ13/BZ14 provide seller profile and delivery setup using existing authenticated APIs, confirmation/readback, draft-leave protection and responsive existing Zen controls. Navigation works from Shop and the existing roles Business OS. Verification status is read-only; no bank/PAN document collection, self-approval or simulated courier dispatch.
- New Admin Shop review screen consumes the actual pending review and atomic decision APIs. It shows truthful empty/error/409 states and requires global `shop.moderate`. The existing Teacher RoleVerification UI is reused, not rebuilt. Both require a credential-free scoped transport supplied by Main's integration patch.
- Teacher application submission now commits its status, role and application event together under row lock. Audit failure rolls everything back; concurrent submits yield one success and one 409. Teacher draft edits cannot cross an already-submitted/approved state. Institute/Startup role flows are unchanged. Existing practice-approval rollback stays intact.

## Exact protected patches — UNAPPLIED

Run `git apply --check` individually before Main applies these to the canonical checkout:

1. `legacy-search.patch`: `backend/server.js`, legacy `/api/shop/products?q=` placeholder allocation (previous extra phantom parameter caused HTTP 500).
2. `vendor-catalogue-atomic.patch`: `backend/server.js`, product create/update transaction and transactional Studio fields/variant writes. Omitted Studio settings (including materials, care instructions and processing time) are merged from the locked row; ordinary edits preserve them. Omitted `variantMatrix` preserves variants; explicit `[]` clears. Input validation uses the new `backend/shop-product-input.cjs`. Vendor DTO stops returning internal profile/user/HOWDI identifiers; public business code and profile fields remain. Existing fulfilment, shipment evidence, webhook and payment logic is untouched.
3. `admin-shop-learn.patch`: `apps/admin/src/live.js`, `apps/admin/src/App.jsx`, `apps/admin/src/screens/RoleVerification.jsx`. Adds authoritative in-memory staff session epoch, synchronous pending-logout fencing, stale-401 suppression, Shop registry entry and scoped existing Teacher review calls. Raw credentials stay in the original transport/storage only. No additional token store is introduced.

The test fixture applies these patches exclusively in a temporary directory and compiles/transforms the actual server/App source. This is NOT production integration. Main must review/apply the patches in its own checkout and rebuild the Admin integration. No file lease has been assumed.

## Focused verification

- Actual server on CW2's identified loopback disposable PostgreSQL 16 fixture, restricted runtime role (no superuser/DB/role creation/RLS bypass), synthetic users/staff only: Shop search/media/profile/delivery **24/24**, Vendor transaction/variants **20/20**, Teacher submission through real staff approval and course creation **25/25**.
- Credential-free Admin boundary/actual proposed transport **8/8**.
- Mounted actual ZenHost/Shop Customer/Vendor components **36/36**, actual Admin App with test-applied patch **28/28**, at **390/768/1280/1440px**. Includes zero stale FileReader uploads, zero retained staff actions before account rerender/during logout, authorized current staff action, safe Teacher approval, failure/retry/409, no horizontal clipping in checked forms and zero page errors. React StrictMode is enabled for Admin. Browser API responses are explicit fixtures: NOT authenticated browser E2E.
- No old Q-005/Move/Spark/PR81 broad suites repeated. Existing accepted evidence remains historical; these counts are new targeted checks.
- Evidence includes original Teacher audit-outage reproduction (9 PASS/5 FAIL), initial invalid course test fixture (24 PASS/1 FAIL, missing required lesson) and initial vendor patch scoping error (1 PASS/1 FAIL, fixed). Final assertions were not weakened. Customer fixture navigation retries were corrected to model actual explicit module re-entry after account reset.

Reproduction from repository root:

```sh
npm ci --ignore-scripts
npm ci --prefix backend --ignore-scripts
node --test apps/admin/tests/shop-learn-boundary.test.mjs apps/admin/tests/shop-learn-live.test.mjs
# Actual mounted components, test-applied exact shared patches, loopback only:
./node_modules/.bin/vite --config apps/customer/tests/shop-learn-final.vite.mjs
# In another terminal, set PLAYWRIGHT_MODULE/CHROMIUM_PATH for installed tooling if necessary:
node apps/customer/tests/shop-learn-final.browser.mjs
node apps/admin/tests/shop-learn-mounted.browser.mjs
# Owner-authorized synthetic PG fixture ONLY; never a production/default URL:
# Set WORKER_PG_URL and TEST_RUNTIME_DATABASE_URL to the SAME identified
# loopback cw2_*_preview DB, and TEST_SERVER_FILE to the absolute
# backend/tests/shop-learn-final-server.cjs path. Set HOWDI_PREVIEW_SCHEMA_READY=1,
# MONEY_DISABLED=true; run the three new *-pg.cjs / final-http.cjs files individually.
# These tests insert synthetic fixtures and fault-injection triggers: NOT read-only.
npm run build --workspace apps/customer
npm run build --workspace apps/admin
./node_modules/.bin/vite build --config apps/admin/tests/shop-learn-build.vite.mjs
```

## Databases / operations

No new table, migration number, migration execution or runtime grant is introduced by this delta. Existing Learn/Vendor/roles/staff schemas are prerequisites. Main's canonical Shop review ledger/provisioning and RBAC registration must remain installed. Missing TEACHER role bootstrap fails closed and rolls back. No `0036` execution. The local synthetic fixture's trust-auth connection is not production authentication/RLS acceptance.

Financial checkout/refunds/payouts, courier activation, secure KYC document operations, staff provisioning/MFA and final hosted acceptance remain operational/security dependencies; this package does not bypass them. Frozen Product Studio, Education routes, ZenHost, Work, Move and App remain unchanged. New setup/moderation functional views use existing component vocabulary; founder visual/integration acceptance is not inferred from fixture tests.

Release receipt, exact source SHA, build logs, bounded source delta, lockfiles and SHA256 archive manifest are supplied alongside this source to Codex Main. Customer is the clean published source build. A separately labelled **Admin integration preview** contains the test-applied protected patch; it must never be mistaken for a build from the unmodified shared source.

SOURCE IMPLEMENTED: yes (owned files + exact integration patches).
TESTED: focused synthetic API/DB and mounted UI as above.
INDEPENDENTLY VERIFIED: not claimed for this new implementation.
INTEGRATION ACCEPTED / HOSTED / DEPLOYED: no.
