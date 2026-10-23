# B1-01 defect record: returning user lands on the last Zen screen after re-login

Status: FIXED LOCALLY, VERIFIED (not pushed, not merged, not deployed). Founder approval for the targeted correction: 24 Oct 2026.
Base commit (failure reproduced): afb2477 on integration/batch-c-candidate-20261021.
Fix commit: the commit that adds this file and changes apps/customer/src/App.jsx (`git log -1 -- docs/acceptance/B1-01-defect-record.md`).

## Original failure
- Flow: signup journey (intro, signup, OTP-4, password, @username, onboarding, Home), sign out of all devices from Account security (G20), then password re-login.
- Expected: the user lands on Home (greeting shown), with no repeated onboarding.
- Observed: the user lands on "Security & recovery" (Zen G20). Step 8c of tests/signup-journey.browser.cjs fails.
- Reproduced in 4 of 4 fresh-database runs at afb2477 (journey run1 to run3, plus a diagnostic run4).
- An earlier note called this intermittent. That was wrong: the B06 capture used a different flow and did not exercise this path.

## Root cause (evidence)
- After sign-out and re-login, the DOM still contains the Zen G20 screen (`data-zen="G20"`) and the URL has no hash, so the screen is not coming from a deep link.
- The three session-reset sites in apps/customer/src/App.jsx (handleSignupComplete, handleLogin, handleOtpSuccess) call `setZenNav({ area: "howdihome", screen: null, ... })`.
- The Home host is keyed and given props by the name "home": `zenKey("home")` and `zenHostProps("home")` compare `zenNav.area === "home"`. The Home module is gated by `navigationOSArea === "howdihome"`.
- Because the reset wrote "howdihome", the key stayed `home:0`, so the Home ZenHost was never remounted. The module kept its in-memory stack, which still held G20 from before sign-out.
- `zenForgetStacks()` clears only the module-level map (`ZEN_STACKS`), so it cannot reset a mounted instance. This is why the existing reset did not fix the problem.

## Patch
- File: apps/customer/src/App.jsx only. Three lines changed: `setZenNav({ area: "howdihome"` becomes `setZenNav({ area: "home"` at the three reset sites. No other code, no screen change, no redesign.
- Nothing else in the codebase reads `zenNav.area === "howdihome"` (checked by grep).

## Regression test
- apps/customer/tests/zen-nav-area.test.mjs (node:test, no browser). It fails on afb2477 with `reset writes area "howdihome" but the Home host matches "home"`, and passes on the patched file. Run: `node --test apps/customer/tests/zen-nav-area.test.mjs`.

## Final verification (after the patch)
| Check | Runs | Result |
|---|---|---|
| Signup journey, 18 steps (signup, OTP-4, password, handle, onboarding, Home, sign out everywhere, server rejects old token, password re-login, refresh) | 3 fresh databases | 18/18 in each run |
| OTP re-login (create account, sign out everywhere via API, revoked token rejected 401, one-time code sign-in lands on Home, not the last Zen screen, no page errors) | 3 fresh databases | 8/8 in each run |
| Regression test zen-nav-area | node --test | 2/2 pass on patched file; 1 of 2 fails on afb2477 (expected) |
| Signup PostgreSQL suite (backend/tests/signup-pg) | 1 run | 28/28 |
| Account security G20/G21 unit test | node --test | 2/2 |
| Nav freeze, Zen routes, account cache unit tests | node --test | 1/1 each |
| security-batch2, otp4-unit, security-sr01, zen-activity | node | 11/11, 7/7, 4/4, 11/11 |

Not run in this verification: the browser suites other than the signup journey and the OTP check (admin, shop, learn, move, org, zen-states), and the PostgreSQL suites other than signup-pg. Known failing suites from the register (shop-s2-pg, shop-s3-closure-pg, learn-passport-pg, admin-moderation-pg, old howdi-auth.browser) were not part of this change and remain as recorded.

## Test-harness notes (no product impact)
- The OTP check initially failed because a fresh browser opens the Shop guest view, not the login form. The check now opens sign-in from the header account control (`.howdi-global-account`).
- Journey tests need `NODE_PATH` pointing at the scratchpad tools folder for playwright-core.

## Rollback
- Revert the single commit that changes App.jsx, or restore the three `"howdihome"` strings. The new tests can remain.

## Still open
- B1-01 remains open for release purposes until the founder reviews this record. Nothing here closes Batch 0, Batch 1 or any security gate.
