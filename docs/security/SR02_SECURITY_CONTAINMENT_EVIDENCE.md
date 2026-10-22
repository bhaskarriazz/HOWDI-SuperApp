# SR-02 Security Containment — Evidence

Founder approval: 22 Oct 2026, 20:04 IST ("SR-02 SECURITY CONTAINMENT: APPROVED (LOCAL ONLY)").
Base: `40074f62e968b9b4af7efbdbb5ae0b0a1031a71a` (SR-01 closeout) on `integration/batch-c-candidate-20261021`.

Scope and boundaries:
- Local commit only. Nothing was pushed, merged or deployed.
- No live settings were changed and no real staff session was revoked.
- No provider was called and no payment was activated.
- Only synthetic identities on disposable PostgreSQL 16 databases were used.

## 1. Priority 0: source preservation
| Item | Result |
|---|---|
| Bundle | `howdi-superapp_integration-batch-c-candidate-20261021_40074f6.bundle`, 9,411,592 bytes |
| SHA-256 | `f1ffd01014e1516364c52a0e863ffcd8a9635230c90a636a7e85c44c7714cbf2` |
| Contents | Branch at `40074f6`, full history (112 commits), including `fc47591` and `40074f6`. Committed objects only, so there is no untracked build output, runtime data or logs. |
| Secret scan | Every blob in the bundle history was scanned. There were no matches for live payment keys, AWS or Google keys, GitHub or Slack tokens, private keys, credentialed PostgreSQL URLs, or real `howdi-admin-`/`howdi-session-` tokens. Only `.env.example` templates with empty values are tracked. |
| Restore test | Restored into a clean repository with `git init` + `git fetch <bundle> 'refs/heads/*:refs/heads/*'`. HEAD `40074f6`, `fc47591` present, `git fsck` clean, tree identical to the source. |
| Storage | The Drive connector can't carry a 9.4 MB binary (content goes inline), and neither the founder's computer nor Chrome was linked to the session. The bundle was therefore delivered as a file in the Claude conversation. `SR02_SOURCE_BUNDLE_MANIFEST.txt` with the checksum is in the private "HOWDI Security Evidence (private)" Drive folder. **Founder action:** place the bundle in that folder. |

A second bundle that includes the SR-02 commit is produced after this commit and reported with it.

## 2. What changed
New module `backend/security-sr02.cjs`. It never reads `process.env` for policy.

| # | Item | Change |
|---|---|---|
| F1 | Unauthenticated referral completion | **Closed.** `POST /api/referrals/:id/complete` answers 403 `REFERRAL_COMPLETION_CLOSED`. It is refused twice: by the request-level hold, for every spelling of the path, and again at the top of the handler. The handler code is kept but is unreachable. Baseline on the schema the server creates: 500 (`reward_status` column missing). On a database built from the alternate referral table definition, the old handler would have accepted any `user_id` and `reward_amount`. |
| F2 | Gift-card redemption race | **Fixed.** One transaction. The card is claimed by a single conditional `UPDATE … WHERE status='ACTIVE' AND balance>0 AND not expired RETURNING balance` under a row lock. Store credit and the transaction row are written only for the claimed balance. **Baseline reproduced:** 20 parallel redemptions of one ₹500 card gave two successes and store credit ₹1,000. Now exactly one success and ₹500. |
| F3 | Vibes financial admin routes | `admin-route-policy.cjs`: `commerce/payout-request/*` (could mark payouts PAID from any state), `commerce/settlement-dispute/*`, `commerce/campaign/<id>/budget-entry` and `returns/items/<id>/refund` are now `money`, so every write is refused with `MONEY_DISABLED` for staff and shared sessions. **Baseline:** the payout-request status route reached the handler (500 type error on the fixture), and the refund route reached its handler. |
| T | Sign-in throttling | PostgreSQL table `howdi_auth_throttle` stores SHA-256 key hashes only, with no email, phone or address. Each attempt is counted before the password is checked, so a parallel burst cannot exceed the budget. Limits per 15 minutes are in the table after this one. A locked key answers 429 `TOO_MANY_ATTEMPTS` with `Retry-After`, even for the right password. A successful sign-in clears the account counter and returns one address attempt. Stale rows are pruned after a day. If the store is unavailable, sign-in fails closed with 503 `SIGN_IN_UNAVAILABLE`. |
| T2 | Throttle address | `X-Forwarded-For` is client-controlled. It is trusted only for `HOWDI_TRUSTED_PROXY_HOPS` hops (default 0 = socket address). The existing `getRequestIp` is unchanged (see residual R4). |
| F5 | Default-deny money hold | Request-level gate after the S3 and SR-01 closures and before app routes, sessions, body reads and the database. It covers any non-read request (including method-override) whose normalised path uses money vocabulary: a whole segment, or a hyphenated word inside one, e.g. `wallet`, `pay`, `payouts`, `creator-payouts`, `refunds`, `gift`, `rewards`, `redeem`, `tips`, `hpay`, `ledger`, `checkout`, `credit`, `points`. Such a request answers 403 `MONEY_WRITES_HELD` unless it matches one of 38 reviewed entries in `REVIEWED_FINANCIAL_ROUTES`, each with its reason. Admin paths keep the fail-closed admin route policy. A valued Connect Space gift (it created **COMPLETED, payout-eligible creator revenue with no payment**) is refused in its handler; free gifts still work. |
| F5-DB | Database-level coverage | `tests/sr02-pg/value-writes.cjs` lists every SQL write to a value table across the backend: 100 sites, 221 statements, 68 tables. The test fails on any new write site until it is reviewed. The real-PG suite also snapshots every value table (count + content hash) around the whole held-route matrix and requires it unchanged. |
| P | Passwords | Customer and vendor passwords use **salted scrypt** (N=16384, r=8, p=1, 64-byte key, 16-byte salt), the same parameters as staff. Legacy unsalted SHA-256 hashes are verified in constant time (`timingSafeEqual`) and upgraded after a successful sign-in with a compare-and-swap (`… WHERE id=$2 AND password_hash=<old>`), so a concurrent change is never overwritten. A failed upgrade never fails the sign-in. Unknown hash formats never authenticate. When no account matches, one dummy scrypt derivation runs, so an unknown identifier costs the same time. This covers register, login, vendor login, vendor apply and change-password. OTP digests are unchanged (renamed `legacySha256Hex`). |
| A | Session tokens in audit records | (1) `PUT /api/admin/hpay/settings` wrote the raw `x-howdi-admin-token` into `hpay_audit_logs.actor_id`. It now writes the server-derived actor (the route also remains `MONEY_DISABLED`). (2) Database trigger `howdi_redact_session_tokens` on every `%audit%` table (11 on a fresh database) replaces any `howdi-admin-…`/`howdi-session-…` token on INSERT and UPDATE with `[REDACTED-TOKEN sha256:<16 hex>]`. That prefix matches `howdi_admin_sessions.token_hash`, so an operator can still find the session. (3) At start-up, rows already holding a token are rewritten and counted in the log; an append-only table is reported, never fatal. A second pass runs 5 minutes after start for lazily created audit tables. |

Throttle limits:

| Scope | Max attempts per 15 min | Lock |
|---|---|---|
| Customer/vendor account | 5 (the same budget for email and phone forms) | 15 min |
| Network address | 100 | 15 min |
| Shared admin username | 5 | 15 min |
| Shared admin address | 20 | 15 min |
| Change-password per account | 5 | 15 min |

**Finding corrected from the post-SR-01 risk assessment:** `POST /api/shop/v162d/rewards/event` was **not** open. The Shop V16.2 guard already refused every non-admin v162 write with 403 "endpoint retired" (baseline-verified). The hold leaves that guard's answer unchanged.

## 3. Tests: commands and results
All real-PG runs used PostgreSQL 16 at `127.0.0.1:54330`, a fresh disposable database per run (`CREATE DATABASE` by the runner), and the no-egress preload.

| Suite | Command (from `backend/`) | SR-02 result | Baseline `40074f6` |
|---|---|---|---|
| **SR-02 containment** (P, T, F1, F2, F3, F5, A; negative controls, concurrency, replay, restart) | `SR02_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node tests/sr02-pg/run.cjs` | **136 passed, 0 failed**; zero egress | 60 passed, 57 failed (vulnerabilities reproduced) |
| SR-02 policy unit tests | `node --test tests/security-sr02.test.cjs` | 8/8 | n/a |
| Value-write inventory | `node tests/sr02-pg/value-writes.cjs` | 100 sites, 0 new | n/a |
| Hermetic suites (29 files) | `for f in tests/*.test.cjs; do node --test $f; done` | identical to baseline: the same 17 known failures in 7 files; `vendor-register-phone-binding` 5/5 after giving its harness the SR-02 helpers | 17 known failures |

### 3.1 Full regression
First pass: every real-PG suite in sequence (`regress.sh`; shared `postgres` database as in SR-01, fresh databases where the suite needs one). Each suite that failed or depended on later changes was then rerun on its own fresh database against the final code, and against the untouched `40074f6` worktree where a comparison was needed. Command form: `<SUITE>_PG_URL=postgresql://postgres@127.0.0.1:54330/<fresh db> node tests/<dir>/run.cjs` (variable named in each runner).

| Suite | SR-02 (final code) | Baseline / SR-01 record | Same? |
|---|---|---|---|
| stage2b-pg (8 suites; no-egress preload; organisation routes on) | 8/8 suites, 0 failed, no egress | 8/8 | yes |
| sr01-closeout-pg | 89 / 0 | 89 / 0 | yes |
| v8-customer-pg | 15/15 suites | 15/15 (fresh-database baseline rerun) | yes |
| k5e-pg | 8/9 suites; 02: 40 passed, **2 failed** (valued gift now held, §4) | 9/9 (fresh-database baseline rerun) | **intended change** |
| k5a / k5b | 6/6 · 6/6 suites | 6/6 · 6/6 | yes |
| works-worker-me / works-privacy / works-booking-auth / works-reschedule / worker | 19 / 91 / 24 / 70 / all suites, 0 failed | same | yes |
| rides-driver / spark-gateway / customer-safety / customer-bridge / integration-prep | 50 / 72 / 40 / 95 / 25, 0 failed | same | yes |
| adm-authz / adm-routes / adm-staff / adm-recovery / adm-actor / adm-services / adm-support-access / adm-s0 | 78 / 48 / 62 / 55 / 25 / 112 / 42 / 68, 0 failed | same | yes |
| creator-insights / active-days / today-prefs / verified-skills / zen-activity | 14 / 31 / 88 / 42 / 142, 0 failed | same | yes |
| shop-s3-closure | 14 / 0 (fresh database; on the shared database it crashes on a duplicate fixture key, as before) | 14 / 0 | yes |
| shop-s2-pg | 148 / 179, failure list **identical** to the fresh-database baseline | 148 / 179 | yes |
| admin-moderation-pg | 55 / 0 | 54/55 on the shared database in SR-01 (database state) | yes or better |
| connect-messaging-pg / hpay-pg / learn-e2e (API parts) | 73 / 76 / all, 0 failed (fresh databases) | 73 / 76 / all | yes |
| learn-passport-pg | not run: needs DIST + Playwright (browser suite) | not run in SR-01 | n/a |

Behaviour found and corrected during regression, before this commit:
- `/api/v8/shop|vendor/*` must keep answering 404 `SHOP_FEATURE_DISABLED`.
- Admin-session HPay routes (`v164b/payouts`, `v164b/chargebacks`, `v164a/escrow/:id/status`) must keep 401 without a session and `MONEY_DISABLED` with one.
- "withdraw" is not money vocabulary: boost, sports and volunteer withdrawals are not payments.
- Retired Shop V16.2 writes keep the "endpoint retired" answer.
- The valued-gift hold runs after the existing Space, host and attendance checks.

## 4. Intentional behaviour changes visible in existing suites
| Suite | Check | Before | After | Why |
|---|---|---|---|---|
| k5e-pg 02 | "gift 201", "gift value comes from catalogue (500)" | a valued gift created COMPLETED creator revenue (₹500) with no payment | 403 `MONEY_WRITES_HELD`; no revenue row | F5: unpaid value creation that fed creator payout requests |

## 5. Residual risks (not fixed in SR-02)
- **R1 Session tokens are stored in plain text** in `user_sessions.session_token`, so a database read gives usable sessions (admin tokens are hashed). Proposed for SR-03.
- **R2 Paid entitlements without payment.** Memberships, subscription plans and creator subscriptions can be activated or granted without a verified payment. These are entitlement records, not balances, so they were not held: holding them would have broken non-financial functionality. They need product decisions and verified-payment wiring.
- **R3 Password migration is one-way.** Accounts that sign in after SR-02 hold scrypt hashes. Rolling the code back to `40074f6` would lock those accounts out until a reset. Rollback is a code-plus-data decision.
- **R4 `getRequestIp` trusts X-Forwarded-For everywhere else.** Audit and IP fields are client-spoofable. Throttling uses the hop-aware address. Behind a reverse proxy, set `HOWDI_TRUSTED_PROXY_HOPS`; otherwise every client shares the proxy's address budget. That could cause a lock-out, and it is an operational setting.
- **R5 Account lock-out by a third party.** Five wrong attempts lock an account's password sign-in for 15 minutes. OTP sign-in still works. This trade-off is accepted for bounded guessing.
- **R6 The money hold is vocabulary-based.** A future money route with novel naming would pass the request-level gate. The value-write inventory catches new SQL writes to value tables, but only for tables the inventory pattern names.
- **R7 Pre-existing referral schema defects.** `/api/referrals/invite` answers 500 on the created schema (`pending_referrals` column missing). The referral program is non-functional either way.
- **R8 Not run:** browser and Playwright suites (`learn-passport` and other UI suites need DIST + Playwright), the app builds (no client code changed), org-pg 07–24.
- **R9 Not addressed:** the shared admin credential (S1/S2) remains enabled until `HOWDI_ADMIN_REQUIRE_STAFF=1`, which needs separate operational approval.

## 6. Disposition
| Item | Disposition |
|---|---|
| P0 bundle | Created, scanned, restore-verified. Delivered in the conversation; manifest in Drive. Founder to place the bundle in the folder. |
| 1 F1 referral completion | **CLOSED — VERIFIED** |
| 2 F2 gift redemption | **FIXED — VERIFIED** (baseline double credit reproduced) |
| 3 F3 Vibes payout status | **FIXED — VERIFIED** (plus settlement-dispute, budget entry, return refund) |
| 4 Sign-in throttling | **IMPLEMENTED — VERIFIED** (customer, vendor, shared admin, change-password, address) |
| 5 Default-deny money hold | **IMPLEMENTED — VERIFIED** (route matrix + value-table snapshot + static inventory) |
| 6 Salted scrypt migration | **IMPLEMENTED — VERIFIED** (mixed, wrong, concurrency, failed upgrade, failed change rollback) |
| 7 Tokens in audit records | **FIXED — VERIFIED** (code path + database trigger + start-up redaction) |

Still blocked: Batch 27, push, merge, deployment, hosting, DNS, paid calls, financial activation.
