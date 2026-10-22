# SR-01 Security Remediation — Evidence

Scope: DEP-012, DEP-011, DEP-010, DEP-002 only (founder authorisation of 22 Oct 2026). Functional Batch 27 was not started.

**No push, merge, deployment, preview hosting, DNS change, live payment, paid API call or paid-provider activation occurred.** No real credentials were used: every provider setting in the tests is a dummy value, and the server under test ran with a preloaded guard that refuses all non-loopback HTTP(S). It recorded zero outbound attempts on the fixed code. No production data was touched; all accounts are synthetic and every database used is disposable.

## 1. Starting point
- Branch `integration/batch-c-candidate-20261021`.
- HEAD `a15a502`: reconciliation docs on top of the last implementation commit `11b1f46`. The working tree was clean apart from untracked `apps/*/dist`.
- Baseline reproduction used a separate detached worktree of `a15a502` running the same new suites against fresh databases.

## 2. Ending commit
The local commit that adds this file ("SR-01: …"). Run `git log -1` on the branch.

## 3. Dispositions

| Finding | Disposition | One-line evidence |
|---|---|---|
| DEP-012 client wallet credit | **FIXED — VERIFIED** | Baseline: `POST /api/gifts/issue` minted a gift card (201), which redeems into store credit. `wallet/credit`, `wallet/transactions` CREDIT and `rewards/earn` attempted a credit and failed only because of a schema mismatch (500). Fixed: all refused with 403 `CLIENT_CREDIT_DISABLED`, no balance or ledger change; 45/45. |
| DEP-011 legacy Learn payments | **FIXED — VERIFIED** | Baseline with dummy credentials: the server attempted calls to `api.razorpay.com` (blocked by the test guard) and created provider sessions, and `dev-confirm` set a paid course to PAID/ACTIVE with no payment. Without credentials, a paid-course checkout created PENDING `payment_transactions`. Fixed: closed by code constant; 123/123 both with and without credentials; zero egress attempts. |
| DEP-010 session account status | **FIXED — VERIFIED** | Baseline: suspended/blocked/deleted/inactive/pending/unknown/null-status users kept full access on existing sessions (wallet, sessions, Connect, Learn, HPay, both organisations). Fixed: refused everywhere, restored on re-activation; 29/29 including real `/api/v8/org` routes. |
| DEP-002 vendor registration | **FIXED — VERIFIED** | Baseline: a brand-new email+phone created an account and received a session token (201); replays created more; a suspended holder with the right password got a fresh session. Fixed: 403 `ACCOUNT_REQUIRED`, no account and no token; suspended holder 403 `ACCOUNT_NOT_ACTIVE`; legitimate holder still applies with role PENDING; 20/20 real-server checks plus 5/5 hermetic. |

No unresolved exploitable P0 condition from these four findings remains on this branch.

## 4. Changed files and routes

### Production code
**`backend/security-sr01.cjs` (new).** This module holds the policies. It never reads `process.env`; a hermetic test asserts that.
- `CLIENT_CREDIT_CLOSED`
- `LEGACY_LEARN_PAYMENTS_CLOSED`
- `isLegacyLearnPaymentWrite(method, path, headers)`: normalises the path (case, double slashes, trailing slash, percent-encoding) and treats a method override as a write.
- `legacyLearnPaymentsOpen()`: a fixed `false`.
- `accountMayAct(user)`
- `ACCOUNT_NOT_ACTIVE`

**`backend/server.js` (+66 / −42 lines):**

| Area | Route / function | Change |
|---|---|---|
| DEP-012 | `POST /api/wallet/credit` | after sign-in check → 403 `CLIENT_CREDIT_DISABLED` |
| DEP-012 | `POST /api/wallet/transactions` | any non-DEBIT direction (including the default) → 403; DEBIT unchanged |
| DEP-012 | `POST /api/rewards/earn` | → 403 |
| DEP-012 | `POST /api/gifts/issue` | → 403 |
| DEP-011 | request dispatcher, right after the S3 closure, before app routes/sessions/body/DB | non-read requests to `/api/learning/course-purchases/:id/{razorpay-order,razorpay-verify,provider-session,dev-confirm}`, `/api/payments/adapter/events`, `/api/payments/razorpay/webhook` (the unmerged branch's path, closed defensively) → 503 `LEGACY_PAYMENTS_CLOSED`; checked on both the parsed and the raw path |
| DEP-011 | `POST /api/learning/course-purchases` | paid course → 503 before any `payment_transactions` row; free unlock unchanged |
| DEP-011 | `POST /api/admin/learn-earn/access-subscriptions/:id/activate` | `activation_source=VERIFIED_PAYMENT` → 503 (staff-only route; ADMIN_GRANT/SPONSORED unchanged) |
| DEP-011 | `GET /api/learning/razorpay/status`, `GET /api/learning/payment-provider/status` | report `closed:true`, `configured:false`/`adapter_configured:false`, no key id |
| DEP-010 | `getSessionUserFromRequest` (the one helper behind 333 identity call sites, including `k5eRequireSelf`, `orgViewer`, school, Spark, Vibes, learner) | SQL now also requires `u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status,'')))='ACTIVE'`, plus a redundant `accountMayAct` check |
| DEP-002 | `POST /api/vendor/auth/register` | new-account branch replaced by 403 `ACCOUNT_REQUIRED`, ported by hand (not merged) from `origin/claude/sec-h2-vendor-register-phone-binding` @ `feea2ea`; added: an existing holder whose account is not ACTIVE → 403 `ACCOUNT_NOT_ACTIVE`, checked only after the password so status is not revealed |

No schema change. No migration. No client code change.

### Tests
**New:**
- `backend/tests/stage2b-pg/05-sr01-wallet-containment.cjs`
- `06-sr01-learn-payment-closure.cjs`
- `07-sr01-session-account-status.cjs`
- `08-sr01-vendor-registration.cjs`
- `sr01-no-egress.cjs`: test-only preload, never loaded by the app.
- `backend/tests/security-sr01.test.cjs`
- `backend/tests/vendor-register-phone-binding.test.cjs`: ported from `feea2ea` and extended with two status cases.

**Adjusted harnesses.** These run `server.js` slices in a `vm`; they now provide `sr01` and mark their synthetic session users ACTIVE:
- `connect-k3.test.cjs`
- `connect-k5d-notifications.test.cjs`
- `connect-k5e-routes.test.cjs`
- `security-batch2.test.cjs`: also asserts the new SQL filter.

**Assertion updated to the new contract:**
- `security-batch1.test.cjs`: vendor route, as on `feea2ea`.
- `v8-customer-pg/10-learn-razorpay-audit.cjs`: previously recorded "ACTIVE with credentials"; it now asserts 503 `LEGACY_PAYMENTS_CLOSED` for the same requests.

## 5. Policy before and after

| | Before | After |
|---|---|---|
| Wallet / points / gift credit | any signed-in user could request a credit to their own balance; whether it committed depended on which of three competing table definitions a database had; gift cards were always issued | no browser request can create value; credits must come from a verified server-side event; no env switch |
| Legacy Learn payments | active whenever `RAZORPAY_KEY_ID/SECRET` or `HOWDI_PAYMENT_PROVIDER/ADAPTER_SECRET` were set; `dev-confirm` active with `NODE_ENV=development` + `HOWDI_DEV_PAYMENT_SIMULATION=true`; paid checkout rows created without any provider | closed by a code constant; no environment variable lifts it; status endpoints say so |
| Session validity | token active and unexpired; the account's state was ignored unless a module re-checked it (Spark, Rides, Works did; most legacy routes and the organisation viewer did not) | same rule as sign-in: `is_active = TRUE` and `account_status = 'ACTIVE'` (case-insensitive) on every request; missing/unknown/null status is not active; no cache, so changes apply on the next request |
| Vendor registration | public route created an account bound to an unproven phone and returned a session | refuses to create accounts; existing ACTIVE holder with the password may apply (VENDOR stays PENDING) |

**Service identities.** Staff and admin sessions (`howdi_admin_sessions`/`howdi_staff`) are a separate mechanism, not affected by the customer-session change. All admin suites pass. No other service-to-service customer identity exists on this branch.

## 6. Regression tests and outputs
All real-PostgreSQL runs used PostgreSQL 16 at 127.0.0.1:54330. "Disposable" means a database created and dropped for the run.

| Suite | Command (from `backend/`) | Pass | Fail | Skip | Real PG |
|---|---|---:|---:|---:|---|
| stage2b-pg, all 8 suites incl. SR-01 05–08, egress guard, org routes on | `. /tmp/orgenv.sh; SR01_EGRESS_LOG=… NODE_OPTIONS="--require tests/stage2b-pg/sr01-no-egress.cjs" HOWDI_ORG_DATABASE_URL=$ORG_TEST_APP_URL STAGE2B_PG_URL=<disposable> node tests/stage2b-pg/run.cjs` | 273 (8/12/24/12/45/123/29/20) | 0 | 0 | yes |
| SR-01 06 with dummy provider settings | same, `STAGE2B_ONLY=06` + `RAZORPAY_KEY_ID=rzp_test_SR01DUMMYKEY RAZORPAY_KEY_SECRET=… HOWDI_PAYMENT_PROVIDER=TEST HOWDI_PAYMENT_ADAPTER_SECRET=… HOWDI_DEV_PAYMENT_SIMULATION=true RAZORPAY_MODE=live RAZORPAY_LIVE_APPROVED=true` | 123 | 0 | 0 | yes |
| security-sr01 (hermetic) | `node --test tests/security-sr01.test.cjs` | 4 | 0 | 0 | no |
| vendor-register-phone-binding (hermetic) | `node --test tests/vendor-register-phone-binding.test.cjs` | 5 | 0 | 0 | no |
| v8-customer-pg (15 suites) | `V8C_PG_URL=…/postgres node tests/v8-customer-pg/run.cjs` (suite 10 re-run with the egress guard) | 14 suites (744 checks) + suite 10 after update 18/18 | 0 | 0 | yes |
| k5e-pg | `K5E_PG_URL=…/postgres node tests/k5e-pg/run.cjs` | 9 suites (490 checks + route leak crawl) | 0 | 0 | yes |
| hpay-pg | `HPAY_PG_URL=… node tests/hpay-pg/01-public-handles.cjs` | 76 | 0 | 0 | yes |
| adm-authz / adm-routes / adm-staff / adm-recovery / adm-actor / adm-services / adm-support-access / adm-s0 | `<SUITE>_PG_URL=… node tests/<dir>/run.cjs` | 78 / 48 / 62 / 55 / 25 / 112 / 42 / 68 | 0 | 0 | yes |
| admin-moderation-pg | same | 54 | 1 | 0 | yes — **pre-existing**: identical `db: decided report frozen` failure on the untouched baseline against the same shared database (database state, not SR-01) |
| works-worker-me / works-privacy / works-booking-auth / works-reschedule / worker-pg | same | 19 / 91 / 24 / 70 / 192 | 0 | 0 | yes |
| rides-driver / spark-gateway / customer-safety / customer-bridge / integration-prep | same | 50 / 72 / 40 / 95 / 25 | 0 | 0 | yes |
| learn-e2e (API parts) | `LEARN_PG_URL=… node tests/learn-e2e/run.cjs` | 74 + 31 | 0 | browser part not run | yes |
| org-pg 01, 02, 03, 04, 05, 06, 25 | `. /tmp/orgenv.sh; node --test tests/org-pg/<file>` | 15/13/7/7/3/5/7 | 0 | 2/0/0/0/1/0/0 (CI/env-conditional) | yes |
| Hermetic backend suites (all 28 files) | `node --test tests/<file>` | same counts as the 22 Oct reconciliation baseline | the same 7 pre-existing harness failures (connect-k3 9, security-batch1 1, connect-k5e-audit 2, k5a-home 1, shop-s1 2, shop-s2-product-actions 1, works-worker-hardening 1) | 7 env-gated wrappers | no |
| Customer app build | `npx vite build` (apps/customer) | built | — | — | — |

**Not run.**
- Browser/Playwright suites, which need a built DIST and Playwright.
- The admin app build: the admin client is unchanged.
- The full org-pg 07–24 set: org modules are unchanged; isolation and permission suites were run.

## 7. Real-database verification
Every finding was reproduced on a real PostgreSQL database before the fix and re-verified on the fix:

| Suite | Baseline (`a15a502`) | Fix |
|---|---|---|
| 05 wallet | 27/45 | 45/45 |
| 06 Learn payments, no credentials | 76/123 | 123/123 |
| 06 Learn payments, dummy credentials | attempted provider calls; course activated without payment | 123/123 |
| 07 session status | 12/29 | 29/29 |
| 08 vendor | 9/20 | 20/20 |

Organisation access was verified through the real `/api/v8/org` routes on a migrated `*_preview` database with the restricted `howdi_app` role.

## 8. Preserved legitimate functionality
Each item below is asserted by the suites above:
- Read-only wallet views (`/api/wallet/me`, `/api/wallet/user/me`, `/api/hpay/me`).
- Own-balance debits are not caught by the closure.
- Free-course unlock and My Learning.
- Learn V8 and legacy Learn session routes.
- Active users on every probed surface; re-activated users regain access immediately.
- Organisation access for active members.
- An existing ACTIVE account holder can still apply as a vendor; the role stays PENDING.
- Vendor login route unchanged.
- Staff/admin authorisation.
- Works, Rides, Spark, Connect, HPay suites.

## 9. Remaining security risks (not fixed in SR-01; outside its authorised scope)
1. **Boot-time status coercion.** At start-up the server rewrites `users.account_status` NULL/blank to `'ACTIVE'` (server.js ~1650). Request-time enforcement is now fail-closed, but a restart turns status-less legacy rows into active ones. This needs a founder decision on legacy rows (see 10).
2. **Wallet schema drift.** Three competing `user_wallets`/`wallet_transactions` definitions exist; `/api/wallet/debit`, the DEBIT branch of `/api/wallet/transactions` and `transfer-cashback` answer 500 on the schema the server bootstraps. This is a functional defect, not a credit path. Balance fields are read through `??` fallbacks across `balance`/`available_balance`/`wallet_balance`.
3. **No session revocation on suspension.** Sessions are refused per request but stay `is_active` in `user_sessions`. A suspended user also cannot reach logout. Harmless while enforcement holds; a cleanup policy is a product decision.
4. **Vendor route password comparison is not constant-time.** It uses `password_hash !== hashPassword(password)`. Low risk; not changed.
5. **Duplicate vendor applications.** A repeat application by the same ACTIVE holder records a second application row. Approval is still required.
6. **Other env-gated provider paths** outside Learn remain env-gated rather than code-closed: the HPay v164b webhook (`HPAY_WEBHOOK_SECRET`) and `/api/wallet/add-money` (dev simulation, `NODE_ENV` development/test only). Neither was in DEP-011's scope. A single platform-wide money-off switch is still DEP-072.
7. The ~1,500 legacy inline routes still have no end-to-end authorisation proof; the 270-path admin policy check is static.

## 10. Founder decisions needed
1. Legacy rows with NULL/blank `account_status`: keep the boot-time coercion to ACTIVE, or stop it and review those accounts (risk 1).
2. Whether suspension should also revoke stored sessions and allow logout (risk 3).
3. Re-opening any legacy Learn payment path requires a code change to `security-sr01.cjs` plus an approved payments contract. The unmerged `claude/learn-payments-integrity` work (env separation, idempotent verify, webhook) was inspected and **not** merged; it is a candidate input for that later decision.
4. Whether the historical branch `origin/claude/sec-h2-vendor-register-phone-binding` can now be retired, since its fix is ported here.

Functional Batch 27 remains ON HOLD. Deployment and payments remain BLOCKED. Nothing in SR-01 makes the platform production-ready.
