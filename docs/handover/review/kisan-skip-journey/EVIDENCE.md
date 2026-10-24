# Kisan passwordless journey (Option B) — evidence

Account: fresh phone account, never given a password (password_enabled=false, password_hash NULL at every DB check).

Run: `apps/customer/tests/kisan-skip-journey.browser.cjs` (Playwright, 390x844, backend :5000 NODE_ENV=test HOWDI_OTP_DELIVERY=test-file, PostgreSQL 54330).
Result: 23 pass, 0 fail, 0 page errors. Raw result: kisan-skip-journey.json.

Journey: create account -> OTP -> Set password screen: Skip for now (offline first: shared lifecycle "You're offline", no account created; then reconnected) -> Handle -> Kisan -> Tamil -> Warangal -> Kisan Home -> logout (200; old session 401) -> "Log in with a code instead" -> OTP login -> Kisan Home restored (Namaskaram), saved profile equal -> password login refused (401, no token) -> DB still no password.

Fix in this batch: the Kisan restore check now runs directly after the OTP sign-in stores the session (restoreKisanHome in App.jsx), keyed on the account identifier the app already uses. Previously it keyed on a user id that the login response does not carry, so it never fetched.

Regression: password-add 15/15; kisan-security 19/19.

Status (kept separate):
- Implementation: Skip for now, optional password copy, add-password routes — done (add-password UI in Account/Security NOT built).
- Runtime: passwordless journey 23/23 — done.
- Security: password-add 15/15, kisan-security 19/19 — done; screen-reader session not run (OPEN).
- Lifecycle: Skip and Kisan language/location writes use the shared lifecycle; the App.jsx restore read is NOT on the shared lifecycle (OPEN).
- Visual: screenshots at 390 only (kisan-skip-home.png, kisan-skip-restored.png); 768/1280/1440 and light/dark OPEN.
- Forgot-password link wording "Log in with a code instead" — awaiting founder confirmation.
- Founder approved: NO. Kisan remains NOT FOUNDER APPROVED until the founder reviews this evidence.
- Not pushed, merged or deployed.
