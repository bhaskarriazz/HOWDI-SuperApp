# Named-staff MFA coverage gap — verification plan (separate from this batch; no change made here)

## What the code does today (verified by reading the code)
- Staff sessions (`auth_method='staff'`) are accepted only when the staff member is active AND `mfa_verified_at` is set (`server.js` admin session check).
- The gate for *shared-credential* sessions is opt-in: `staffEnforced()` is true only when `HOWDI_ADMIN_REQUIRE_STAFF=1` (`admin-staff.cjs`).
- With the flag unset (the default), the shared login (`ADMIN_USERNAME` / `ADMIN_PASSWORD`) gives a full admin session with no second factor and no individual identity.
- The founder's tests use the shared login, so the E2E evidence does not exercise named-staff MFA.

## Gap
1. Default configuration allows shared-credential admin access without MFA.
2. No individual actor attribution when the shared login is used (`viaSharedToken`).
3. Staff enrolment, recovery-code and TOTP paths exist (`admin-staff.cjs`) but have no end-to-end test in this batch.

## Proposed plan (for approval; not implemented)
| Step | Action | Evidence |
|---|---|---|
| 1 | Confirm production env: whether `HOWDI_ADMIN_REQUIRE_STAFF` is set | config inspection by the founder/ops |
| 2 | Enable enforcement in a preview environment and run the admin E2E with named staff + TOTP | new test: enrol → verify → admin action → shared token refused |
| 3 | Negative tests: wrong TOTP, replayed TOTP step, expired session, deactivated staff, shared token refused under enforcement | test file, counts |
| 4 | Recovery-code path tests (single use, lockout) | test file |
| 5 | Decision: retire the shared credential once every operator has a named account | founder decision |
