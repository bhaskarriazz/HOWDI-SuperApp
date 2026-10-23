# Batch 0 — Baseline regression: results (23 Oct 2026)

**Status: BATCH 0 OPEN.**

Two complete regression rounds ran on freshly created, separately named PostgreSQL databases, on the same code (HEAD bea194b).
Round 1 and round 2 give the same results. Everything is green except the three items in §2.1, each with its cause and the decision
it needs. Batch 0 cannot close until the founder decides those items.

All 13 security gates remain OPEN. Nothing has been pushed, merged, deployed or hosted. No provider was activated. HPay is deferred.
All data is synthetic, on a local disposable PostgreSQL 16 instance (127.0.0.1:54330). Commits are local only.
Implementer-run tests are not independent acceptance.

Branch: `integration/batch-c-candidate-20261021` (local).

## 1. Commits

| SHA | Content |
|---|---|
| 5547974 | Resolves the 17 unit-test failures in the founder baseline (b64ca7e): 2 product fixes, 15 harness or obsolete-assumption corrections (§3) |
| ee5afdd | Fixture isolation for shop-s2 and shop-s3; admin-moderation race fixed; legacy sign-in browser test re-targeted at Zen V2 (§4) |
| bea194b | 11 browser suites open as a returning visitor; the once-per-day active-day write is treated as shell housekeeping (§5) |
| d490e7d | Inventory status label changed (§7). Scope: `docs/inventory/` only, 7 files |

The regression runs used bea194b. d490e7d changes only `docs/inventory/`, and no test under `backend/tests` or `apps/*/tests` refers to that
directory or to the status label.

## 2. Acceptance runs

Runner: `run-all.sh <round>`, frozen copy `run-all.frozen.sh`, SHA-256 `d5d7a93ca86c1091b00db2ba50c37f2027283b628fedabf393bccae0525ba7f8`.
Each database-backed suite gets its own new database named `b0r<round>_<suite>_<hex>`. Organisation and School databases are named
`…_preview`, as the Organisation test requires, and are bootstrapped with the repository's `backend/migrations/bootstrap/org-roles-and-schema.sql`.
Every database created is listed in `databases.txt` for its round. The customer and admin builds are made once per round and removed afterwards.
Each round ended with `tree status: 0 unexpected changes`.

| | Round 1 | Round 2 |
|---|---|---|
| Window (UTC) | 07:46:58 → 09:12:50 | 09:47:29 → 11:13:45 |
| HEAD | bea194b, clean | bea194b, clean |
| Builds (customer, admin) | pass | pass |
| Backend unit (`node --test`) | 411 pass, 0 fail, 7 skipped | 411 pass, 0 fail, 7 skipped |
| Frontend unit (esbuild present) | 155 pass, 0 fail, 0 skipped | 155 pass, 0 fail, 0 skipped |
| notify-gate unit | 12 pass, 0 fail | 12 pass, 0 fail |
| Real-PostgreSQL entries (52 per round) | 51 green, 1 red (shop-s2) | 51 green, 1 red (shop-s2) |
| Browser (12 files, plus the Auth V2 journey) | 6 green, 7 red (legacy, §2.1 B) | 6 green, 7 red (legacy, §2.1 B) |
| Auth V2 seed | pass | pass |

The 7 backend skips are the real-PostgreSQL wrappers. Each prints `SKIP set <X>_PG_URL … to run` unless its database URL is set, and the runner
sets it. They are listed in the unit log with their reasons. The Organisation suite reports 5 skips (§2.1 C). Frontend has no skips.

Passing counts from the run logs, identical in both rounds:
Organisation 152 pass, 0 fail, 5 skipped · School 47 / 0 · shop-s3-closure 14 / 0 · learn-passport 50 / 0 · admin-moderation 55 / 0 ·
admin-ui 72 / 0 · move-admin-rides 37 / 0 · customer-ui 226 / 0 · adm-services 112 / 0 · sr02 136 / 0 · sr03 52 / 0 · sr04 62 / 0 ·
sr05 60 / 0 · sr01-closeout 89 / 0 · otp4 62 / 0 · cb01 69, 29 and 15 / 0.
Browser: howdi-auth 192 / 192 (widths 390, 768, 1280, 1440, each in light and dark) · zen-learn-l03 44 / 44 · zen-spark-sp02 36 / 36 ·
zen-states 88 / 88 · zen-work 54 / 54 · Auth V2 journey 4 widths × 2 themes, 4 code boxes, no page errors.

### 2.1 Still failing: Batch 0 stays OPEN

These fail in both rounds. None is skipped, hidden or weakened.

**A. `shop-s2-pg`: 150 passed, 30 failed (180 assertions).** 24 of the 30 failures return `SHOP_FEATURE_DISABLED` (404). The other six are in the
same checkout and stock flows: a quote without a session (expected 401, got 404); a variant stock decrement; cart validation for
insufficient stock; a simple order that decrements stock (404); eight concurrent opposite-order carts (404s); each product losing exactly
8 units (found 50 and 50). The Shop S3 closure is in force. `shop-s3-closure-pg` tests that closure and passes 14/14.
*Decision needed:* retire these 30 pre-closure assertions, or move them to a checklist that runs only if Shop checkout is re-authorised.

**B. Seven legacy browser suites:** `howdi-shop-v8`, `howdi-learn-v8`, `howdi-myhowdi`, `howdi-notifications`, `howdi-stories-vibe`,
`howdi-story-music`, `howdi-shell`. Each stops at its first screen selector. Since ZEN-Z1 (5e14cbb) the approved navigation routes these
pillars to Zen screens, so the legacy pages do not mount. This is not a Batch 0 regression: the suites were already out of date before Batch 0.
Only the returning-visitor precondition was changed here (§5).
*Decision needed:* retire these suites, or re-target each at its approved Zen V2 screen when that module is validated (Batch 2).
The Zen suites above already cover the same journeys on approved screens.

**C. Organisation (`org-pg`): 5 checks skipped, not run.** G1 and G2 run only in the CI job that compares against the PR base. G4, G5 and G6
need `.github/workflows/org-slice0.yml`, which this repository does not contain. The suite prints
"CI workflow .github/workflows/org-slice0.yml is not adopted in this repository yet".
*Decision needed:* whether to adopt that workflow. Adopting it is a repository change, so it was not made here.

### 2.2 Fixed in Batch 0, passing in both rounds

- `shop-s3-closure-pg`: fixture collision removed (14/14).
- `learn-passport-pg`: the runner now supplies the built app and Playwright (50/50).
- `admin-moderation-pg`: race fixed (55/55).
- `admin-ui-pg`: the runner now builds the admin app first (72/72).
- `howdi-auth.browser.mjs`: re-targeted at the approved Zen V2 journey (192/192).
- Three Zen render tests that earlier runs skipped silently (§6).

## 3. The 17 baseline failures

Baseline: founder baseline b64ca7e, 403 tests, 379 pass, 17 fail, 7 skipped. Its "not ok" lines are 16 named tests plus one file-level entry
(`tests/works-worker-hardening.test.cjs`, whose inner test threw). After 5547974, each round shows 418 tests, 411 pass, 0 fail, 7 skipped.

| # | Test (exact name, abbreviated where marked) | File | Cause | Affected functionality | Correction |
|---|---|---|---|---|---|
| 1 | Username-addressed follow requires an authenticated session (401, no writes) | connect-k3 | Harness: the test's copy of `getAdminSessionFromRequest` stopped before the staff-session code, which calls `adminStaffLib.staffEnforced()`; the test context did not provide it | None (harness) | Slice extended to `const adminAuthzInst=`; the real `admin-staff.cjs` is injected |
| 2 | Username-addressed follow 404s for an unknown username without leaking whether the session is valid | connect-k3 | Same | None | Same |
| 3 | Admin Home config route requires a valid admin session token (401 without one) | connect-k3 | Same | None | Same |
| 4 | Admin Home config route succeeds with a valid admin session token | connect-k3 | Same | None | Same |
| 5 | Admin Special create succeeds for a valid admin session with a nonnumeric admin username | connect-k3 | Same | None | Same |
| 6 | Admin Hero create succeeds for a valid admin session with a nonnumeric admin username | connect-k3 | Same | None | Same |
| 7 | Public Profile Vibe card sets the clicked vibe_code before opening the Vibe screen | connect-k3 | **Product defect.** Vibe tiles on the profile did not carry the vibe code, and were not buttons that open that Vibe (5547974 adds `vibe: v.vibe_code` and the button) | Customer: opening a Vibe from a public profile | Tiles are buttons calling `onOpenVibe(vibe_code)` |
| 8 | Public Profile Community card opens the exact clicked community via openConnectGCSpace(target), not only the generic Communities tab | connect-k3 | Obsolete: the approved Zen V2 profile has no Community card | None | Replaced by "Public Profile items open by content id only (vibe_code / product id), never a numeric user id" |
| 9 | Vibe/Community/Article cards keep keyboard support (role=button, tabIndex, Enter/Space) after being wired to specific-item handlers | connect-k3 | Obsolete: it asserted handlers of the superseded profile layout; the approved profile uses native buttons | None | Replaced by "Profile open controls are native buttons (keyboard Enter/Space by default), not clickable divs" |
| 10 | K5E audit 3: the guest-open GET surface is exactly the reviewed public-browsing allow-list (everything else is 401 for guests) | connect-k5e-audit | **Product defect (privacy).** `GET /api/connect/knowledge/preferences` took the owner from a client-supplied `userId` query parameter. The fix commit records that guests could read it | Privacy: personal preferences (language, city, muted topics) | The route reads only the signed-in session and is on the K5E private GET list |
| 11 | K5E app 2: every /api/notifications call from the customer app sends the session (legacy centre) and preferences use /me | connect-k5e-audit | Harness: the look-behind window was too short to see the session headers, which are set before the fetch call | None | Window now also covers 400 characters before each call |
| 12 | frontend: one Home render, Home opens Connect Home, public keys drive React keys | k5a-home | Obsolete: approved C01 `ConnectHomeV2` replaced the legacy dashboard render | None | Same guarantees asserted against `ConnectHomeV2.jsx`: rendered once; no legacy second Home; no person, course or vibe id as a React key |
| 13 | UI: no demo fallback, no purchase behaviour, only the public catalogue endpoints | shop-s1-catalogue | Test bug: block comments were stripped before line comments, so the `/*` inside the line comment text `/api/shop/catalogue/*` opened a block comment | None | Line comments stripped first |
| 14 | App wiring: only the Shop entry points open the catalogue and the legacy Shop home is preserved | shop-s1-catalogue | Obsolete literal: the approved Handmade Crochet tab was added to the tab list | None | Literal updated; same guarantee |
| 15 | Catalogue wiring: hearts on cards, actions on the product page, wishlist view, and props from the app | shop-s2-product-actions | Obsolete literal: `ShopCatalogue` gained the `onOpenCollection` prop; `signedIn` is derived from `currentUser` | None | Props check updated; same guarantee |
| 16 | tests/works-worker-hardening.test.cjs (file-level; inner test "Worker application upload errors: fixed message, detail only in the server log") | works-worker-hardening | Harness: the test's copy of the route did not supply `pathname` (`ReferenceError: pathname is not defined`) | None | Harness supplies `pathname`, the removal helpers and the real `onboardingSubmissionError`; assertions unchanged |
| 17 | admin session lookup queries howdi_admin_sessions and rejects customer bearer/static token without a stored session | security-batch1 | Same cause as 1–6 | None | Same slice end and `adminStaffLib` injection; assertions unchanged |

Product defects fixed in product code: rows 7 and 10. Harness or obsolete-assumption corrections: rows 1–6, 8, 9 and 11–17 (15 items).

**Not in the founder's 17, from the OTP-4 series.** At f5250e0 one more test failed: `static admin tokens do not satisfy product admin routes;
privileged registration stays pending` (security-batch2). It asserted the SR-04 developer-file gate, which the OTP-4 candidate removed. 0a51790
changed that assertion to the test-only delivery adapter (`otpDelivery.startupCheck` and `otpDelivery.deliver`, plus `doesNotMatch .dev-otp-log.jsonl`).
This is an assertion change made by the OTP-4 work, not by Batch 0. It is flagged for independent review of the OTP-4 candidate. It passes at HEAD.

## 4. The four failing database suites, and the legacy sign-in browser test

| Suite | Before | Cause | Correction | Now |
|---|---|---|---|---|
| shop-s2-pg | Crash in `mkUser`: duplicate `public_username` | Fixed handles on a shared database | Each run uses a unique handle. Two lines added to `01-product-actions.cjs`: a shared admin session is refused (403) on `/api/shop/v162d/admin/queues`, and a staff session with `finance.read` is allowed | 150 pass / 30 fail (§2.1 A) |
| shop-s3-closure-pg | Crash: duplicate key `howdi_connect_profiles_public_username_uq` | Same fixture collision in the shared `shop-s2-pg/lib.cjs` | Same fix | 14 / 14 |
| learn-passport-pg | Did not run (rc=2: `DIST` and `PLAYWRIGHT` unset) | The runner did not supply the built app or Playwright | The runner builds the app and supplies both | 50 / 50 |
| admin-moderation-pg | "db: decided report frozen" failed intermittently (54 pass, 1 fail in `otp4/logs/pg`) | The probe wrote a fixed outcome (`dismiss`). The commit comment records that when `dismiss` had already won, setting the same value was a no-op, so the immutability check had nothing to refuse | The probe writes the opposite of the stored outcome (the assertion is unchanged) | 55 / 55 in both rounds and four repeats |

**Legacy sign-in browser test (`howdi-auth.browser.mjs`).** Rewritten for the approved Zen V2 journey (board screens 01–12). The 7 October layout it
used to assert is superseded and is not to be implemented. The test now checks the board's screens: the welcome back screen (05); four
code boxes; "Not connected yet" for Google and WhatsApp (06); the password screen (08); the handle screen (09); the registration API called with
name, phone and password; no page errors; no overflow. 192/192 at 390, 768, 1280 and 1440 px, in light and dark.

## 5. Browser suites (bea194b)

Since the approved Auth V2 journey (8477124), a first open shows the welcome screens 02–04 before Home. Eleven browser suites opened the app as a
first-time guest and stalled on those screens. They now set `howdiWelcomeSeen` after creating the browser context, so they open as a returning
visitor. The first-open path is covered by `howdi-auth.browser.mjs` and the Auth V2 journey.

`zen-spark-sp02` and `zen-states` also treat the once-per-day active-day write (`POST /api/v8/me/active-day`, X26, 056e9ea) as shell housekeeping,
like the presence heartbeat. Their checks that no other write happens still fail on any Spark, order, Learn or draft write.

## 6. Test integrity

- **Test diff, 0a51790 → HEAD:** 22 test files changed, 193 insertions and 142 deletions (`git diff --stat`). The full diff is in `source.diff`
  in the evidence package, for independent review.
- **Skips and focus:** no `.skip`, `.only`, `todo` or skip option was added anywhere in the test diff.
- **Assertion-pattern lines, crude count, for orientation only:** 42 removed and 47 added. The removed lines include the superseded checks in §3 and §4. The independent reviewer should read the diff rather than rely on this count.
- **Test names, founder baseline b64ca7e → HEAD:** 403 → 418. Removed: the two obsolete connect-k3 tests (rows 8 and 9). Added: the two replacements, plus 15 from CB-01 and OTP-4 (cart ownership and stock checks, the 4-digit code checks, the production fail-closed delivery check, the alert-only breaker check, and the test-only adapter check). All of them pass.
- **Silent skips found and fixed:** the three Zen render tests (`zen-account-g20-g21`, `zen-quickstart-q01-sm01`, `zen-smartview-sv01-sv12`) were skipped in every earlier run because esbuild was absent. The runner now gives them one `node_modules` folder holding React 19.3.0 from the app and esbuild, so only one React copy loads. The tests are unchanged and pass: 155 pass, 0 skipped.

## 7. Inventory label (d490e7d)

`IMPLEMENTED-VERIFIED` is now `SCREEN-SPECIFIC TEST REFERENCE PRESENT` for 133 rows. The change covers the CSV, the summary, the completion plan,
the README and the generator tools, so a rebuild emits the same label. `git show --stat d490e7d`: 7 files, 241 insertions and 238 deletions. The CSV
accounts for 438 changed lines (219 each way), with 669 rows and the other rows' statuses unchanged.

The label means only that a screen-specific test reference exists. It does not mean those tests were run for the register, and it is not independent acceptance.

## 8. Attempts not counted as acceptance evidence

All four are kept in the scratchpad and are excluded from the evidence package.

- **Round 1, first attempt** (HEAD ee5afdd, started 05:14:56Z): stopped after 49 database entries. The runner file was edited while bash was reading it, and
  `admin-ui` needed an admin build step. Fixed by adding the step and running a frozen copy.
- **Round 1, second attempt** (HEAD ee5afdd, 05:51:16Z to 06:48:22Z): ran to the end, but `org` and `school` failed (rc=1). The Organisation test needs
  database names ending in `_preview`, and the schema must be owned by `howdi_org_owner`. Fixed by creating the `_preview` databases and running the repository's
  bootstrap SQL. The fix was checked by `org-pg/01` (17/17).
- **Round 2, first attempt** (HEAD ee5afdd, from 06:48:22Z): stopped after 10 database entries. Its directory records no reason. Not counted.
- **Round 2, second attempt** (HEAD bea194b, from 09:12:50Z): the background command's two-hour limit covered round 1 and most of round 2 together. Round 1 took
  about 86 minutes, so this run stopped at `sr04`. Its databases were dropped, and its log is kept as `round2-killed-at-time-limit`. Round 2 was rerun
  alone with a 7,200,000 ms limit; that rerun is §2.

## 9. Unchanged, and the evidence package

The OTP-4 candidate (71ba884 to 0a51790) and its review package are unchanged, apart from the 0a51790 assertion noted in §3. The 13 security gates
remain OPEN. HPay is deferred. No external OTP provider is active.

The evidence package (`HOWDI-BATCH0-EVIDENCE.tar.gz`) is built by `package.sh`. It redacts bearer and session tokens, token and password fields,
`tok-…` and `howdi-admin-…` values, and four-to-six-digit `code` fields, in the logs and in `source.diff`. The files where a redaction applied are
listed in `redactions.txt`. In `source.diff` the redaction masks the synthetic 4-digit code literals in `apps/customer/tests/howdi-auth.browser.mjs`;
the repository commits contain them unmasked. Its SHA-256 is recorded in the tracker entry for Batch 0. This report contains no OTP value, token or secret.
