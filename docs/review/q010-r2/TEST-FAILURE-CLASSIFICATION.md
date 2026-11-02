# Test results: pre-existing failures vs Q-010-R2 security regressions

**Bottom line:** at `ca8e976` there are **zero** failures in any Q-010-R2 test. Every failure listed below also fails, identically, on the untouched base `86a17a74602c4031899db81f5e75bdcca18f5ff4`, and none touches a file changed by Q-010-R2.

## A. Q-010-R2 security regression tests (new): all pass

| Test | At `ca8e976` | On original code (expected to fail) |
|---|---|---|
| `backend/tests/stage2b-pg/09-q010r2-session-revocation.cjs` | 17/17 | 13 pass, 4 fail (false `200 "Device session ended"`, leaked row id, no honest refusal) |
| `backend/tests/stage2b-pg/10-q010r2-kyc-private-storage.cjs` | 21/21 | Fails: ID photo mode 644 |
| `backend/tests/works-v8-private-storage.test.cjs` | 6/6 | Fails: writes into the public media folder |
| `backend/tests/kyc-private-permissions.test.cjs` | 4/4 | Fails: owner-only helper absent |
| `apps/customer/tests/q010r2-account-idb-release.test.mjs` | 10/10 | Fails: release API absent |
| `apps/customer/tests/q010r2-legacy-security-sessions.test.mjs` | 3/3 | 0/3 |

## B. Existing suites touched by Q-010-R2 changes: all pass

- **Stage 2B 01–08:** all pass.
- **Customer account isolation:**
  - `howdi-account-cache` 1/1
  - `zen-shop-bag-isolation` 1/1
  - `connect-auth-lifecycle` 21/21
  - `connect-session-boundary-host` 3/3
  - `connect-scoped-state` 7/7
  - `move-session-boundary` 1/1
  - `zen-routes` (G12) 1/1
- **Browser:** `zen-states` 88/88, `zen-spark-sp02` 36/36, `zen-learn-l03` 44/44. The last three use the corrected draft fixtures.
- **Backend unit:** `works-v8-policy`, `works-worker-hardening` (16), `security-sr01`, `sr04`, `batch1`, `batch2` all pass.

## C. Pre-existing customer test failures (3): not regressions

All three fail identically on base `86a17a7`, with Q-010-R2 changes removed. The files under test were not modified by Q-010-R2.

| # | Test | Failing case | Cause |
|---|---|---|---|
| C1 | `apps/customer/src/globalSearchK5BRoutes.test.mjs` | "direct-load parser recognises every K5B result route and nothing else" | The route parser now also returns `{area:'learn', kind:'course', route:'/learn/courses/CRS-…'}`; the test still expects such paths to be rejected |
| C2 | same file | "every result navigation path goes through safeGlobalSearchRoute()" | Same drift (Learn course result route) |
| C3 | `apps/customer/tests/howdi-search-contract.test.mjs` | file-level failure | Same search-contract drift |

The test files are unchanged since the 16 Oct baseline import (`5f3af8c`, last commit touching them). The parser gained Learn course routes afterwards. **Owner:** Global Search / Learn workstream. **Action:** decide whether course routes belong in the K5B contract, then update the test or the parser. This is not Q-010 work.

## D. Other pre-existing items (not regressions)

| Item | Status | Reason |
|---|---|---|
| `backend/tests/account-status.test.cjs` V6, V7 | 2 fail (5 pass) | Database-backed cases need their own database URL; identical on base |
| Customer render tests: G20/G21, Q01–SM01, SV01–SV12 | 3 skipped | Need esbuild (`ZEN_TEST_NODE_MODULES`), not installed |
| Stage 2B 05 / 08 notes | pass with notes | Pre-existing notes printed by those suites (transfer-cashback 500 on this schema; repeat vendor application row), out of scope |
| Customer build | pass | Pre-existing >500 kB chunk-size warning |
