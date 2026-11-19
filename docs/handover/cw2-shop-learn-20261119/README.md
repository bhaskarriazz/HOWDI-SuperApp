# CW2 → Gemini: Shop and Learn implementation — 19 November 2026

Founder directive: CW2 exclusively completes approved Shop/Learn functional gaps; Gemini Antigravity owns final integration, shared Customer UI, Cloudflare and release. This current directive supersedes older ownership/standby notes in the execution ledger. This package implements existing journeys; it does not rebuild the catalogue, wishlist, vendor onboarding or teacher authoring already present.

## Source and completed functionality

Base: `bd38da4557842349314f056aa0f7f44d08984680`. On 19 November, remote `main`, `q004/complete-move-integration` and `codex/phase-integration-20261118` all matched that SHA. The candidate already contains the Phase 3 security correction and the later customer batches. The Drive execution ledger is dated 15 November and the tracker contains older snapshots; neither was used to roll back current source. The unauthenticated beta URL redirects to Cloudflare Access; its deployed source SHA was not asserted or modified.

- **SH03/SH04, account-bound cart:** product add, absolute quantity updates and removal now use the existing authenticated `POST/PUT /api/shop/cart/items` and `DELETE /api/shop/cart/items/:productId?variantId=…` contracts. Success is shown after authoritative `GET /api/shop/cart` readback. Hydration and mutations serialize. Ambiguous responses require read-only reconciliation, with no automatic additive retry. A non-secret per-account remote-authority marker under the existing bag cache prefix prevents a committed deletion or uncertain initial import from being replayed after a full reload. Existing sign-out/session-expiry cleanup covers the marker. Guests retain the existing local bag policy. Account/session changes fence writes and late responses. Quantity failures keep the existing bag visible and offer a read-only refresh.
- **L04, finished-course navigation:** an enrolled course with all lessons done and no certificate opens the existing registered R12 completion screen; it no longer sends the learner to L03 with a null lesson. In-progress navigation remains unchanged. An empty/inconsistent course does not claim completion.
- **L05, practice evidence:** photo/PDF and note are bound to the selected course/lesson. Explicit task changes clear the prior task draft; choosing the same task and unrelated rerenders preserve it. Task/file/note controls lock during reading/submission. A retained FileReader result cannot send after session revocation or navigation. Failed submission retains the selected task and evidence for explicit retry.
- **LNX01, doubt history:** failed reads show the existing error/retry component and recover teacher replies after retry. The existing proposal/preview visual label remains.

No shared shell, Connect, Profile, Home, Admin, authentication, backend, schema, migration or hosting files changed. No new service, table, grant, payment or provider contract is introduced. Existing visual composition is preserved; this is a functional correction, not new visual acceptance.

## Exact source and verification files

Changed production source (five files):

1. `apps/customer/src/v8/zen/shop/sessionBag.mjs`
2. `apps/customer/src/v8/zen/shop/ShopBrowse.jsx`
3. `apps/customer/src/v8/zen/shop/ShopBag.jsx`
4. `apps/customer/src/v8/zen/learn/LearnScreens.jsx`
5. `apps/customer/src/v8/zen/learn/CourseTools.jsx`

Added focused checks/fixtures:

- `apps/customer/tests/shop-cart-mutations.test.mjs`
- `apps/customer/tests/shop-cart-persistence.browser.mjs`
- `apps/customer/tests/cw2-learn-functional.browser.mjs`
- `apps/customer/tests/fixtures/cw2-learn-functional.html`
- `apps/customer/tests/fixtures/cw2-learn-functional.jsx`

Documentation: this receipt directory and an append-only CW2 update to `docs/HOWDI-THREE-PHASE-TRACKER.md`. Exact source SHA is the pushed branch HEAD carrying this receipt; it is supplied in the PR/final handoff and tracker to avoid a self-referential commit hash.

## Basic verification and reproduction

- Node runner: **19 passed, 0 failed, 0 skipped**. Raw [cart-tests.tap](cart-tests.tap). Includes 10 new mutation cases, existing hydration/session suites and bag isolation. Two new cases discard all module memory in a fresh process and retain only browser storage, proving zero resurrection/replay POSTs after uncertainty.
- Actual mounted ZenHost/Shop: **3 scenarios passed**, zero page errors. [shop-mounted-results.json](shop-mounted-results.json).
- Actual mounted Learn screens: **7 scenarios passed**, zero page errors. [learn-mounted-results.json](learn-mounted-results.json).
- Customer production build: **PASS**. [customer-build.log](customer-build.log), [build-assets.json](build-assets.json). Existing large-chunk warning remains. Build-log trailing whitespace is normalized for repository checks.
- `git diff --check` and syntax checks on added runners pass.

These browser checks use explicit synthetic API fixtures at 390px. They validate the changed behavior, not hosted authentication, PostgreSQL runtime, or visual acceptance. Backend contracts are unchanged; no database provisioning/migration or separate broad acceptance campaign was run.

```sh
node --test --test-reporter=tap apps/customer/tests/shop-cart-mutations.test.mjs apps/customer/tests/shop-cart-session-sync.test.mjs apps/customer/tests/shop-learn-session-request.test.mjs apps/customer/tests/zen-shop-bag-isolation.test.mjs
npm run build --prefix apps/customer
# Start Vite from apps/customer on loopback port 5235, then:
# PLAYWRIGHT_MODULE and CHROMIUM_PATH may point to installed local tooling.
node apps/customer/tests/shop-cart-persistence.browser.mjs
LEARN_FIXTURE_URL=http://127.0.0.1:5235/tests/fixtures/cw2-learn-functional.html node apps/customer/tests/cw2-learn-functional.browser.mjs
```

## Concrete Gemini dependency

Apply this isolated branch delta onto the release candidate and publish through Gemini's authorized private-beta release process. Existing account cart and Learn endpoints must be reachable under native authenticated sessions. No additional backend or database patch is needed for this delta. Final integration/deployment remains Gemini's task; none is claimed here.

`MONEY_DISABLED=true`, migrations 0036 HOLD and 0037 separate execution authorization, Cloudflare Access, Founder MFA, four-digit OTP, account/tenant isolation and customer/admin separation are preserved. Existing paid/courier/custom-order/offline/live-video/provider previews remain gated. Earlier Gemini live-provider configuration and recorded Move limits are independent of this Shop/Learn handoff.
