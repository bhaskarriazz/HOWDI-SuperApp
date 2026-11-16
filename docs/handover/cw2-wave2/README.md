# CW2 Wave 2 — 14 November 2026

Canonical source rebased and verified: `b49550a6fe965563a451495fc8c1faaca713dfb1` (`q004/complete-move-integration`). Issue #92. No protected source edited; no backend process, SQL, migrations, recovery, Admin or hosting action executed.

## Source-to-runtime reconciliation

`source-to-runtime.csv` preserves all **758** historical identities (669 REGISTER +89 UNREGISTERED_CODE), joins the 669-row inventory and resolves their paths against that exact Git tree. Reproduce with `python3 tools/cw2/reconcile-registry.py`. The original registers remain unchanged.

- 271 have explicit current screen declarations/JSX screen anchors.
- 362 have historical mapped files present; the individual feature inside that file is unverified.
- 125 have no current source link. **Not evidence that the functionality is absent**; locate an approved equivalent and source owner before rebuilding.
- File/anchor/API-literal existence is not implementation completeness, route reachability or current runtime acceptance. Shared Admin placeholders in the 89 unregistered entries are expressly unresolved. Historical test references, approvals and runtime receipts remain historical. Current authenticated runtime/hosted verification is NOT RUN for every row.
- Later delivered features not represented in the historical register are not silently inserted or counted twice. Article PATCH is already source-integrated (`971cf72`), Main's draft-read identity fix is already present (`7c83c54`), and PR95 client stabilization is already present (`8e0111d`). PR83/84/91 preserved; do not reapply their entire lineages.

## Implemented closure: Shop bag validation

`ShopBag.jsx`: explicit price/stock loading, fail-closed checkout until the current bag signature has a complete valid validation response, retry without discarding the bag, malformed/incomplete-response rejection and stale response suppression. Uses the existing read-only `POST /api/shop/cart/validate`. No payment/order creation. Existing gift/delivery disclosures remain preview. Uses existing Loading/ZNote/ZBtn styles; no CSS or approved composition redesign.

16/16 actual mounted Shop browser fixture checks PASS. Covers cart loading, failure/retry, incomplete response, unavailable stock, out-of-order quantities/prices, empty bag, retained A quantity callback, wishlist error/empty/retry and PUT/DELETE readback, retained wishlist callback (zero PUT), Vendor catalogue error recovery, retry keyboard target/no overflow at390/768/1280/1440px, zero money/order calls, zero page errors. Authentication and HTTP persistence are synthetic; not PG acceptance. Runner: `PLAYWRIGHT_MODULE=<installed module> CW2_EVIDENCE=<output> node apps/customer/tests/wave2-shop.browser.mjs`.

## V8Learn stale-response owner correction

`V8Learn.jsx` now snapshots the render-observed account identity before dispatch, remounts private state on account/logout epochs, aborts pending requests on route change/unmount, and uses the existing `settleIfCurrent` gate before callers receive results. Even a transport which resolves after abort cannot invoke the old account's state/toast/refresh callbacks. A retained old-account API callback fails before dispatch once the new account is rendered. No bearer/token copies or new storage are introduced; same-account client identity stays stable.

Focused actual mounted regression: `v8-learn-deferred.browser.mjs` **8/8 PASS**, zero page errors. Deferred A200/A401 after B success, A data cleared while B loads, logout, unmount, phone-only A/B, valid current success/no effect loop. Fixture network deliberately ignores abort so cancellation alone cannot satisfy the stale-result assertion. Evidence: `evidence/v8learn-deferred-b49550a.json`.

Boundary limitation: the protected legacy App mount (`App.jsx` around21837) supplies user and live-header transport, but no authoritative sessionScope/epoch. This correction fences transitions observed through the existing user props, including A→B and logout. It does not claim synchronous pending-logout fencing before React rerenders or detection of a same-account session replacement while props stay identical. Main can separately supply its existing credential-free authoritative scope at that protected mount for those stronger semantics; this package does not edit App/Auth/Host or invent an authentication authority.

## Learn / Education evidence

Actual tests at this canonical candidate:

| Suites | Actual result | Evidence type |
|---|---:|---|
| howdi-learn-frontend + howdi-learn-integrity |58/58 PASS|source/client fixtures; includes PR95 stable client|
| howdi-learn-p1 + howdi-learn-p1-002 + howdi-learn-edu006 |32/32 PASS|real loopback transport with synthetic responses; Education contract checks|
| shop-learn-session-request |7/7 PASS|credential-free session fixtures|
| howdi-learn-lifecycle |6/6 PASS|lifecycle/transport fixtures|
| Total requested Learn set |**90/90 PASS**|58+32, not authenticated Learn/School runtime|
| Customer production build |PASS|locked npm ci --ignore-scripts; existing chunk-size warning|

Rebase-specific logs are `evidence/learn90-b49550a.log` and `evidence/session13-b49550a.log`; earlier separately named logs remain historical evidence. Shop JSON/screenshots and build log were refreshed on the rebased source. Logs are under `evidence/`. No Education/Move/Work/SmartView/Host files changed. School/Institution routes remain source-mounted using org membership context; **live School/Institution compatibility and teacher/practice-approval PostgreSQL rollback are NOT RUN here**. A passing source/transport test is not proof of those backend gates.

## Runtime gate staged — NOT RUN

`tools/cw2/wave2-runtime.mjs` consumes a JSON object **on stdin**, not argv or a committed credential file. It requires Main's exact source SHA and readiness receipt, two reserved synthetic sessions with distinct public handles and exclusive reserved DRAFT article IDs. HTTPS or loopback origin only. Access service headers can be supplied in memory, without weakening Access. No secret/payload logging. Configuration guard self-test: **7/7 PASS, zero network calls**.

Main must provide `apiOrigin`, `candidateSha` (full final integrated SHA), `runtimeReceipt` (source/schema/PG identity and MONEY_DISABLED/0036 hold receipt), `syntheticOnly:true`, `moneyDisabled:true`, `migration0036Executed:false`, and two `accounts` entries `{handle,bearer,articleId}`. Optional `accessHeaders` allows only CF-Access-Client-Id / CF-Access-Client-Secret. For positive Education/isolation checks each account must supply distinct `schoolSpace` and `institutionSpace` fixtures where the other account is not a member. Missing fixtures produce NOT_RUN, never PASS. Handles/space/token values are not printed.

Feed this object from Main's secure in-memory secret channel to `node tools/cw2/wave2-runtime.mjs --exercise-draft --exercise-logout`. Do not type bearer credentials into shell history. Draft exercise changes only the reserved A draft title, verifies readback, and restores original title/content/status in finally. Its updated_at will change and cleanup must be checked if connectivity is lost. Logout exercise runs last and invalidates A's reserved session; B must stay authenticated. No orders, payments, Admin, SQL or schema bootstrap.

Staged gates: authenticated A/B owner-only draft reads, guest401, cross-account PATCH404, PATCH/readback/restore, wishlist successful DTO shape, Learn catalogue, selected School/Institution positive reads plus cross-account denial, missing selected space400, private identity-field rejection, A logout/revocation while B remains live. Skipped flags/fixtures fail overall completeness. **Runtime receipt values are operator assertions, not independently proved source SHA, PG version or financial/migration policy.** Main must attach the actual deployment/schema evidence. This API runner does not claim mounted hosted account switching or offline replay acceptance; the existing real-host Q005 runner remains required against the final deployment.

## Remaining precise dependencies / Codex handoff

1. **Real PostgreSQL Article verification NOT RUN:** no Main-authorized running API endpoint, reserved synthetic A/B sessions/drafts, selected school fixtures or exact candidate/schema receipt was supplied in Issue92. Do not start another cluster/server or bypass readiness/permissions. Run the staged HTTP gate through Main's approved backend; retain database provenance separately.
2. **Gallery backend dependency resolved in the rebased source:** Main's `5f9c571` (included by `f90d2c35`) uses `normalizeProductImageUrls` for both POST and PUT, with the shared 12-image cap. The former ten-versus-twelve backend blocker is closed at source level. PR91 remains a separate preserved draft and was not duplicated or folded into this rebase. Its temporary ten-image UI guard must be reconciled against the unified contract by Main when integrating that PR. Worker Portfolio writes still require a legitimate media API.
3. Vendor OS catalogue and wishlist existing contracts pass the new synthetic navigation/error/mutation checks, but full vendor onboarding/fulfilment and persisted cross-account HTTP/RLS acceptance require Main's approved runtime. Do not label those complete based on this fixture.
4. Integrate this Wave2 delta only. No shared backend, Admin, App/ZenHost, Education, Move/Work, Home/Header/HPay or Product Studio patch is included. Preserve current branches and visual approvals. No merge/deployment by CW2. MONEY_DISABLED=true; migration0036 HOLD.

Status: SOURCE IMPLEMENTED / SOURCE MATRIX GENERATED / FOCUSED FIXTURE TESTED / AUTHENTICATED PG RUNTIME BLOCKED / INTEGRATION PENDING / HOSTED NOT VERIFIED.
