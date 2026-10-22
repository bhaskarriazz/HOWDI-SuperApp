# SR-01 Security Remediation — Evidence

Scope: DEP-012, DEP-011, DEP-010, DEP-002 (founder authorisation of 22 Oct 2026), plus the founder-directed **SR-01 closeout** (section 11). Functional Batch 27 was not started.

Commits: SR-01 `fc47591`; SR-01 closeout = the local commit that adds section 11 (see section 11.0).

**No push, merge, deployment, preview hosting, DNS change, live payment, paid API call or paid-provider activation occurred.** No real credentials were used: every provider setting in the tests is a dummy value, and the server under test ran with a preloaded guard that refuses all non-loopback HTTP(S). It recorded zero outbound attempts on the fixed code. No production data was touched; all accounts are synthetic and every database used is disposable.

## 1. Starting point
- Branch `integration/batch-c-candidate-20261021`.
- HEAD `a15a502`: reconciliation docs on top of the last implementation commit `11b1f46`. The working tree was clean apart from untracked `apps/*/dist`.
- Baseline reproduction used a separate detached worktree of `a15a502` running the same new suites against fresh databases.

## 2. Ending commit
SR-01: `fc47591`. The closeout commit is described in section 11.0.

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

## 9. Remaining security risks after SR-01 (updated by the closeout)
1. ~~Boot-time status coercion~~ — **closed in the closeout** (section 11.1).
2. **Wallet schema drift — functional defect, not a security finding.** See section 11.4.
3. ~~No session revocation on suspension~~ — **closed in the closeout** (section 11.2). A suspended user still cannot call logout, which is now moot: every session is already revoked.
4. **Vendor route password comparison is not constant-time.** It uses `password_hash !== hashPassword(password)`. The same pattern exists in the main and vendor sign-in. Low risk; not changed.
5. **Duplicate vendor applications.** A repeat application by the same ACTIVE holder records a second application row. Approval is still required.
6. ~~Env-gated add-money~~ — **closed in the closeout** (section 11.3). The HPay v164b webhook stays env-gated, but it was proven unable to create value (section 11.3). A single platform-wide money-off switch is still DEP-072.
7. The ~1,500 legacy inline routes still have no end-to-end authorisation proof; the 270-path admin policy check is static.
8. **New in the closeout:** `ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status … DEFAULT 'ACTIVE'` still gives existing rows ACTIVE on the one occasion the column is first created (PostgreSQL column-default semantics on a pre-Identity-Foundation install). It never runs again once the column exists. Changing it would lock out every legacy user on such an install, so it is left as is and recorded here.

## 10. Founder decisions
1. ~~Legacy NULL/blank status~~ — **decided** (stop promotion, audited review); implemented in 11.1.
2. ~~Revoke sessions on suspension~~ — **decided** (durable revocation, new sign-in on restore); implemented in 11.2.
3. Re-opening any legacy Learn payment path requires a code change to `security-sr01.cjs` plus an approved payments contract. The unmerged `claude/learn-payments-integrity` work (env separation, idempotent verify, webhook) was inspected and **not** merged; it is a candidate input for that later decision.
4. Historical branches are **retained, not deleted, not merged** (section 11.5).
5. **New:** status-less accounts, if any exist in a real database, need staff review through `GET /api/admin/users/status-review` and `PUT /api/admin/users/:id/status`. Until reviewed they can neither sign in nor use any session. That is fail-closed by design and nothing is silently changed.

---

## 11. SR-01 closeout (founder direction, 22 Oct 2026 18:31 IST)

### 11.0 Commits and boundaries
- Start: `fc47591`, clean tree, branch `integration/batch-c-candidate-20261021`.
- End: the local commit "SR-01 closeout: …" (its SHA is reported with the hand-back; `git log -1`).
- **No push, merge, deployment, DNS change, hosting, paid call, live payment or provider activation.** The server under test ran with the no-egress guard; zero outbound attempts were recorded.
- No branch was deleted, merged or rebased.

### 11.1 Start-up account state — no promotion, audited remediation
**Before:**
- Every boot ran `UPDATE users SET account_status='ACTIVE' WHERE account_status IS NULL OR TRIM(account_status)=''`.
- Baseline proof on `fc47591`: a NULL and a blank account were both ACTIVE after restart.

**After (`backend/server.js`, users bootstrap):**
- The promotion is removed. Case-normalisation remains, but only for rows that change and never for a missing value.
- Status-less accounts are left untouched and recorded in the new table `howdi_account_status_reviews`: observed status, detection time, and resolution fields. A resolved row that becomes status-less again is re-opened.
- Start-up logs a count and the review route. It never lists people.
- **Remediation, audited:**
  - `GET /api/admin/users/status-review`: staff only, `users.read.masked`, contact details masked. It is registered before the generic `GET /api/admin/users/:id`, so `status-review` can't be read as an id.
  - Resolution goes through the existing `PUT /api/admin/users/:id/status` (`users.manage`). When the previous status is missing, a reason of at least 5 characters is now **required** (400 `REASON_REQUIRED` otherwise, with no change). The decision is written to `identity_status_history` with the server-derived staff identity appended as `[staff:<actor>]`, and the review row is closed with status, staff and reason.
- **Pre-existing defect fixed because the remediation path depends on it:** that admin route had never worked on PostgreSQL. Its row lock (`FOR UPDATE` across a `LEFT JOIN`) raised "FOR UPDATE cannot be applied to the nullable side of an outer join", so staff could not change any account status. It is now `FOR UPDATE OF u`.

### 11.2 Durable session revocation
**Before (baseline proof on `fc47591`):**
- A staff status change failed outright (defect above).
- A status change made in SQL left sessions `is_active`, so restoring the account revived them.
- Password sign-in checked status before the password and answered `This account is currently SUSPENDED` with an `account_status` field. That is an account-enumeration oracle.

**After:**
- **Database trigger** `howdi_users_revoke_sessions`: `AFTER UPDATE OF account_status, is_active ON users`, function `howdi_revoke_sessions_on_account_state()`. Whenever the new state is not active (not `is_active = TRUE` or not `ACTIVE`), it revokes every live `user_sessions` row (`is_active=FALSE`, `revoked_at`, `revoked_reason='ACCOUNT_<STATUS>'` or `ACCOUNT_STATUS_MISSING`) and ends every `user_device_sessions` row, in the same transaction.
- It covers the admin route, direct SQL and any future code path.
- Revocation is one-way: restoration never revives a session, and a new sign-in is required.
- **Session types covered:**
  - `user_sessions`: the only customer bearer-token store, used by the shared helper and therefore by every module, organisation and school route.
  - `user_device_sessions`: the device list, not a credential.
  - Staff sessions (`howdi_admin_sessions`) are a separate lifecycle with their own suspension, covered by adm-staff-pg 62/62 and adm-recovery-pg 55/55.
- **Organisation switching:** the space is resolved per request from the customer session, so a revoked session is refused in every organisation. Proven for two organisations, before and after restoration.
- **Generic errors:**
  - A revoked or suspended session gets a response byte-identical to an unknown token.
  - Password sign-in now checks the password first. Suspended/blocked/deleted with a wrong password is byte-identical to an unknown account.
  - With the right password, any non-active state gets the same 403 "This account is currently unavailable." with no `account_status` field and no state named.
  - Vendor sign-in uses the same generic message.
  - OTP sign-in already did this.

### 11.3 HPay webhook and development add-money
**`POST /api/wallet/add-money`:**
- **It could create value.** With `NODE_ENV=development|test` and `HOWDI_DEV_PAYMENT_SIMULATION=true`, any signed-in user could add any amount. Baseline proof: 1,500 credited across three requests, including one naming another user.
- **Contained by code:** it returns 403 `CLIENT_CREDIT_DISABLED` before any environment check. Proven with the simulation switch ON, across two server boots.

**`POST /api/hpay/v164b/webhooks/:provider`:**
- **It cannot create value**, so it was not changed.
- Without `HPAY_WEBHOOK_SECRET` it answers 503 and stores nothing.
- With a (dummy) secret:
  - unsigned events → 401
  - forged signatures → 401
  - events signed with another secret → 401
  - a validly signed event (claiming a captured payment for a user) is stored once as an **unprocessed log row**; a replay is deduplicated.
- No balance, `wallet_transactions` or `hpay_transactions` row was created. Nothing in the codebase reads or processes `howdi_hpay_webhook_events_v164b`.

### 11.4 Functional defects recorded (outside this security closeout)
- On the schema the server bootstraps, `POST /api/wallet/debit`, the DEBIT branch of `POST /api/wallet/transactions` and `POST /api/wallet/transfer-cashback` answer 500. The causes: `wallet_transactions.wallet_id`/`title` are NOT NULL, the handlers omit them or write columns that don't exist, and there are three competing `user_wallets`/`wallet_transactions` definitions.
- Inspection found **no exploitable security impact**:
  - each fails inside a transaction and rolls back;
  - debits can only lower the caller's own balance;
  - cashback transfer has no client-writable source;
  - replay never double-credits (asserted in suite 05).
- Classified as a functional defect for the wallet/HPay reconciliation work (register DEP-072). Not fixed here.

### 11.5 Historical branches
All are retained, unmerged and unmodified:

| Branch | Tip | Status |
|---|---|---|
| `claude/learn-payments-integrity` | `c7f2ce0` | retained; input for a future approved payments contract |
| `origin/claude/sec-h2-vendor-register-phone-binding` | `feea2ea` | **SUPERSEDED.** Its fix was ported by hand into `fc47591` (SR-01 DEP-002) with an added account-status guard. Kept for history; do not merge. |
| `fix/adm-s0-vibe-admin-auth-20261021` | `e5a93a9` | retained; its ADM-S0 fix is already in integration via another branch |

### 11.6 Exact files changed in the closeout
| File | Change |
|---|---|
| `backend/server.js` | users bootstrap: promotion removed, review table and recording, narrower case-normalisation; revocation trigger and function; password sign-in reordered and made generic; vendor sign-in made generic; `GET /api/admin/users/status-review`; `PUT /api/admin/users/:id/status`: `FOR UPDATE OF u`, mandatory reason for status-less accounts, staff actor in history, review closure; `POST /api/wallet/add-money` closed |
| `backend/tests/sr01-closeout-pg/run.cjs` | **new** real-server, real-PostgreSQL closeout suite (restarts the server to test start-up behaviour) |
| `backend/tests/stage2b-pg/07-sr01-session-account-status.cjs` | updated to the founder's new contract: restoration requires a new sign-in (previously asserted same-session reuse) |
| `backend/tests/stage2b-pg/lib.cjs` | `mkAccount` also returns the synthetic password, so suites can sign in again |
| `docs/security/SR01_SECURITY_REMEDIATION_EVIDENCE.md` | this section, plus sections 9 and 10 updated |

No migration file. The schema additions (one review table, one trigger function and trigger) are created idempotently in the server's bootstrap, like the surrounding identity schema. No client code changed.

### 11.7 Test evidence (closeout)
All real-PostgreSQL runs used PostgreSQL 16 at 127.0.0.1:54330. Commands run from `backend/`.

| Suite | Command | Result | Real PG |
|---|---|---|---|
| **SR-01 closeout** (start-up state across a restart, review + remediation, revocation via admin route and SQL for SUSPENDED/BLOCKED/DELETED/INACTIVE/is_active, no revival, new sign-in, organisation switching A/B, generic errors, add-money and HPay webhook with switches ON) | `. /tmp/orgenv.sh; SR01X_PG_URL=…/postgres node tests/sr01-closeout-pg/run.cjs` (creates and drops its own database) | **89 passed, 0 failed**; zero egress | yes |
| …same suite on the untouched baseline `fc47591` | same, in a detached worktree | 24 passed, 46 failed (then stopped at the review table, which does not exist there) | yes |
| stage2b-pg, all 8 suites (07 now 32 checks), egress guard, organisation routes on | `SR01_EGRESS_LOG=… NODE_OPTIONS="--require tests/stage2b-pg/sr01-no-egress.cjs" HOWDI_ORG_DATABASE_URL=$ORG_TEST_APP_URL STAGE2B_PG_URL=<disposable> node tests/stage2b-pg/run.cjs` | 8/8 suites, 276 checks, 0 failed | yes |
| v8-customer-pg | `V8C_PG_URL=…/postgres node tests/v8-customer-pg/run.cjs` | 15/15 suites, 0 failed | yes |
| k5e-pg / k5a-pg / k5b-pg | `K5E_PG_URL=…` / `K5A_…` / `DATABASE_URL=… node tests/k5b-pg/run-all.cjs` | 9/9 · 6/6 · 6/6 suites, 0 failed | yes |
| works-worker-me / works-privacy / works-booking-auth / works-reschedule / worker-pg | `<SUITE>_PG_URL=… node tests/<dir>/run.cjs` | 19 / 91 / 24 / 70 / 192, 0 failed | yes |
| rides-driver / spark-gateway / customer-safety / customer-bridge / integration-prep | same | 50 / 72 / 40 / 95 / 25, 0 failed | yes |
| adm-authz / adm-routes / adm-staff / adm-recovery / adm-actor / adm-services / adm-support-access / adm-s0 | same | 78 / 48 / 62 / 55 / 25 / 112 / 42 / 68, 0 failed | yes |
| creator-insights / active-days / today-prefs / verified-skills / zen-activity / shop-s3-closure | same | 14 / 31 / 88 / 42 / 142 / 14, 0 failed | yes |
| learn-e2e (API parts) | `LEARN_PG_URL=… node tests/learn-e2e/run.cjs` | 74 + 31, 0 failed; browser part not run | yes |
| connect-messaging-pg, hpay-pg | on fresh disposable databases | 73 / 76, 0 failed | yes |
| Hermetic backend suites (28 files) | `node --test tests/<file>` | identical to the SR-01 baseline | no |

**Baseline / environmental failures, reported separately:**
- `admin-moderation-pg` 54/55 ("db: decided report frozen"). Identical on the untouched baseline against the shared `postgres` database; database state, not SR-01.
- `connect-messaging-pg` and `hpay-pg` crash on the shared `postgres` database with duplicate-key fixture collisions left by earlier runs. Both pass fully on fresh databases (above).
- The same 7 pre-existing hermetic harness failures as at baseline: connect-k3 9, security-batch1 1, connect-k5e-audit 2, k5a-home 1, shop-s1 2, shop-s2-product-actions 1, works-worker-hardening 1.

**Not run:** Playwright/browser suites (need DIST + Playwright), app builds (no client code changed), org-pg 07–24 (organisation modules unchanged).

### 11.8 Disposition
| Closeout item | Disposition |
|---|---|
| 1 Start-up promotion | **FIXED — VERIFIED** (baseline reproduced; audited remediation path working end-to-end) |
| 2 Durable session revocation | **FIXED — VERIFIED** (all four states plus is_active; admin and SQL paths; no revival; organisations; generic errors) |
| 3 HPay webhook / add-money | add-money **FIXED — VERIFIED** (could create value; now code-closed). Webhook **ALREADY SAFE — VERIFIED** (records only; negative tests with a configured secret) |
| 4 Debit / cashback 500s | Recorded as a **functional defect**; no exploitable security impact found |
| 5 Historical branches | Retained; vendor fix marked **SUPERSEDED** |

SR-01 has no remaining open P0 condition on this branch. Functional Batch 27 remains ON HOLD. Deployment and payments remain BLOCKED. Nothing in SR-01 makes the platform production-ready.
