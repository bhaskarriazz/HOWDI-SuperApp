# Kisan passwordless journey (Option B) — closure evidence

Status is kept in separate lines. Nothing here marks Kisan founder-approved.

Account: fresh phone accounts, never given a password (password_enabled=false, password_hash NULL at the start).
Environment: backend :5000 (NODE_ENV=test, HOWDI_OTP_DELIVERY=test-file), Vite :5173, PostgreSQL 54330. Chromium headless, Playwright.
Code state: working tree on top of a6ddca1 (uncommitted changes listed in the closure note). Not pushed, merged or deployed.

## Runtime
- Passwordless Kisan journey (`kisan-skip-journey.browser.cjs`): 23/23 pass, 0 page errors. Log: evidence-final-run/final-kisan-journey2.log.
  Journey: signup -> OTP -> Set Password: Skip for now -> Handle -> Kisan -> Tamil -> Warangal -> Kisan Home -> logout -> "Log in with a code" -> OTP login -> Kisan Home restored (Namaskaram) -> password login refused (no password) -> DB still no password.
- Add-password (`password-add-journey.browser.cjs`): 12/12 pass, 0 page errors. Account/Security -> Password: Not added -> code -> new password + confirm -> "Password added". DB: password_enabled false->true, scrypt hash. OTP login still works. Password login works (server 200). Second add refused (409). JSON: evidence-final-run/password-add-journey.json.
- Kisan Home restore states (`restore-states.browser.cjs`), latest full run (run3): 16 pass, 2 fail.
  - PASS: normal restore (run 1, 2 of 3 runs), slow restore shows shared slow message and completes, server error 500 shows shared message with no raw error and Try again recovers, 401 shows "session ended" and not Kisan Home, 403 shows "no access" (not session expired), empty state shows no banner and no raw error, network failure shows "Couldn't reach HOWDI" with Try again that recovers, offline at restore shows "You're offline" and repeats automatically when back online (no button).
  - FAIL (intermittent): S1 normal restore (failed in 1 of 3 standalone runs and in the full runs, where Kisan Home appeared only after the 15 s wait; the lifecycle had shown a slow state). Cause not identified. OPEN.
  - FAIL (intermittent): S8 offline banner not seen within 15 s in the full run (passed standalone in 2 runs). OPEN.
  - Logs: evidence-final-run/restore-states-run3.log, restore-states-run3.json, s1-run1.log, s1-run2.log, s8-fixed.log.
- Responsive capture (`kisan-evidence-capture.browser.cjs`): 390/768/1280/1440 x light/dark, 8 passes, 0 fatal errors, 0 page errors. Screens: Set Password + Skip, Role (Kisan), Kisan Language, slow save (loading), server-error save, Location, Kisan Home, Kisan Home offline. The offline shell (Namaskaram) stays visible at all 8 combinations. Screenshots are in the scratchpad run folder (evidence-final), not committed. Results: evidence-final-run/kisan-evidence-results.json.
- Note: the capture run uses random phones and a 60 s OTP cooldown per phone; restore S5-S8 launch with a stored session instead of OTP.

## Security
- Backend regression on the final code: password-add 15/19/16/21 pass (earlier batches; re-run status to confirm before closure).
- Kisan security checks: passing on the final code (earlier runs, see restore/add-password runs above for UI-level checks).
- Real screen-reader session: NOT run in this environment. OPEN.

## Accessibility (automated, axe-core; programmatic only)
Per screen, all 8 captures (390-1440, light/dark):
- Set Password + Skip: color-contrast (serious) x5, landmark rules (moderate) x4-8.
- Role / Kisan, Kisan Language, slow, error, Location: color-contrast (serious) x4, aria-allowed-role (minor) x8, landmark rules (moderate).
- Kisan Home (and offline): aria-progressbar-name (serious) x8, color-contrast (serious) x4, landmark rules (moderate).
Not fixed in this pass (no redesign). Keyboard-only focus-order sample: not completed. OPEN.

## Lifecycle integration
- Shared lifecycle (useLifecycle): Kisan restore read (App.jsx), Skip/Set Password write, Handle save (PATCH social-profile + PUT profile), Role persona save (PUT onboarding/persona), Kisan language, Kisan location/profile, password login, add-password request and add.
- NOT on the shared lifecycle (OPEN): handle availability read, signup/status resume read.
- Writes are never auto-replayed. Unknown results show "could not confirm" treatment.

## Forgot-password copy
- Changed to "Log in with a code" for accounts that may have no password. Awaiting founder confirmation of wording.

## Historical grant backfill
- Plan only, OPEN: docs/handover/review/kisan-skip-journey/HISTORICAL-GRANT-BACKFILL-PLAN.md. Nothing executed; no destructive cleanup.

## Remaining preview/sample areas
- K01 Kisan Home is preview/sample content ("Preview · sample", sample mandi prices). Visual and content approval pending.

## Founder decisions pending
1. Forgot-password wording "Log in with a code".
2. Backfill: class B grant automatically or per row; class C keep or review; class E report or remove later.
3. K01 Kisan Home visual and content approval.
4. Real screen-reader session.
5. Organisation remains on hold until this closure is reviewed.

Founder approved: NO.
