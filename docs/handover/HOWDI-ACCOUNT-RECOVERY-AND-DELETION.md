# HOWDI — Account recovery, logout, deactivation and deletion (24 Oct 2026)

Status: read-only audit. Evidence: backend/server.js routes, B1 signup-journey results, commit 824764f.

## 1. Logout (directive I01–I03)

| Requirement | Actual | Status |
|---|---|---|
| Sign out current device, revoke session | /api/auth/logout exists; B1 journey verified sign-out returns to login | Functional |
| Clear private cached state | Not verified | Unverified |
| Prevent Back/stale access to protected pages | B1-01 fixed the stale Security-screen defect (824764f); regression test added | Functional (B1-01 locally fixed; release closure pending founder) |
| Sign out all devices | /api/auth/logout-all-devices; B1 journey: 200 and old token rejected 401 | Functional |
| Return after logout: show Sign In/Create Account, no onboarding replay | Verified in B1 journey step 6d | Functional |
| Restore correct Home after login | Verified in B1 journey step 8c | Functional |

## 2. Recovery (directive H)

| Requirement | Actual | Status |
|---|---|---|
| Forgot password / reset | Not found in routes; login screen shows "Forgot password?" text | Not Built (UI text only, verify) |
| Change password | /api/auth/change-password exists | Partial (not runtime-verified in this pass) |
| Email recovery | No email route | Not Built |
| Phone recovery | OTP re-verify path exists for signup; no recovery flow verified | Partial |
| Lost-device recovery | Not Built | Not Built |
| Passkey recovery | Passkeys not built | Not Built |
| Two-step recovery | Not built | Not Built |
| OTP incorrect/expired | Verified in B1 journey 3b and OTP tests | Functional |
| OTP resend and throttling | 60 s cooldown and resend timer observed in runtime | Functional |
| Account lockout | Not verified | Unverified |
| Suspicious-login handling | security-activity routes exist | Partial |
| Session expiry | Refresh/expiry not verified | Unverified |
| Device revocation | /api/auth/sessions and /api/security/sessions exist | Partial |
| Duplicate-account prevention | Not verified | Unverified |
| Organisation access recovery / representative transfer | Not Built (organisation model absent) | Not Built |

Rule: do not bypass security verification because a user controls a previously linked email or phone (H).

## 3. Deactivation (I04)

No deactivation route or UI was found in server.js or the customer app. `accounts.account_status` includes INACTIVE and DELETED values in the schema, so the data model has a hook. Status: NOT BUILT.

## 4. Permanent deletion (I05)

Required: 15 steps (My HOWDI → Account → Delete; explain effects; reauthenticate; handle financial obligations, disputes and legal retention; explicit confirmation; revoke sessions; schedule per retention policy; pending status; failure handling; export; organisation ownership transfer; audit without excess personal data).

Actual: NOT BUILT. A test file `backend/tests/sr01-closeout-pg/run.cjs` mentions deletion and was not inspected in this pass. Mark for review before any claim.

Constraints:
- Do not promise immediate erasure of records under legal retention.
- Do not activate HPay or payments; financial obligations need founder decisions.
- Organisation ownership transfer must precede deletion of the last controlling representative.

## 5. Founder decisions required

1. Retention policy: which records are kept and for how long after deletion.
2. Financial obligations on deletion (open orders, HPay balances, disputes).
3. Deactivation reactivation rules (time limit, what is hidden).
4. Whether deletion is immediate with a grace window or scheduled.
