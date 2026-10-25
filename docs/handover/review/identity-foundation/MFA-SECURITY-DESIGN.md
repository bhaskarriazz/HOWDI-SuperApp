# Named-staff MFA — fail-closed security design (founder round 3, item 4)
Status: DESIGN. Production change NOT enabled. The default that permits shared-admin access is not acceptable for production readiness (founder). This document says what must change; the change itself needs founder approval.

## 1. Current state (verified in code)
| Fact | Where |
|---|---|
| Shared credentials (`ADMIN_USERNAME`/`ADMIN_PASSWORD`) can log in and receive an admin token | `server.js` `/api/admin/login` |
| Staff sessions require an active staff member AND `mfa_verified_at` | `server.js` admin session check (~9842) |
| Shared sessions are refused ONLY when `HOWDI_ADMIN_REQUIRE_STAFF=1` | `admin-staff.cjs` `staffEnforced()`; default unset = shared allowed |
| TOTP enrolment, verify with ±1 step, recovery codes (hashed, unique), lockout after failed attempts (`MAX_FAILS`, `LOCK_MS` 15 min) | `admin-staff.cjs` |
| Route-level action grants (FORBIDDEN when absent) are separate from the session gate | `admin-staff.cjs` `routeGate` |
| Audit of admin actions exists; shared-credential actions are labelled `viaSharedToken` | `server.js` `req.howdiAdminSession` |

Gap: with the flag unset, a shared credential is a full administrator with no second factor and no individual identity.

## 2. Target rules (fail closed)
1. **Named identity is mandatory.** Every privileged administration action requires a `howdi_staff` identity. Shared credentials cannot produce a session for any `/api/admin/*` route. The shared login is disabled in production (login returns 403 `SHARED_CREDENTIAL_DISABLED`), not merely ignored.
2. **Enforcement is the default.** The gate must not depend on an optional environment flag being set. Inverting the default: enforcement is ON unless a documented, dated, non-production override is present. A missing or unreadable configuration value means ENFORCED (fail closed).
3. **MFA on every privileged session.** A staff session is usable only with `mfa_verified_at` within the session window. Sensitive actions (role grants, payouts, approvals, staff management, lifting suspensions) require a fresh step-up code within 5 minutes of the action.
4. **Session expiry and revocation.** Sessions expire (absolute and idle timeout, proposed 8h / 30min). Deactivating a staff member, rotating MFA, or a logout revokes all their sessions at the next request (no cache). Revoked and expired sessions are refused, not downgraded.
5. **Recovery.** Recovery codes: single use, stored hashed, regenerated only with a fresh MFA step. Losing all codes requires a second staff member's approval and a new enrolment; it never falls back to a shared credential.
6. **Emergency (break-glass) access.** A sealed, time-limited emergency credential exists only if the founder authorises it: two named holders, use requires both, valid for at most 60 minutes, every use alerts all founders and is audited, and it cannot approve payouts or change role grants. Not created by this design.
7. **Lockout.** Failed MFA: lock after 5 attempts for 15 minutes (existing); lock events are audited.
8. **Audit.** Every login, MFA success/failure, step-up, session creation, revocation, expiry, refusal (shared credential, no MFA, revoked, expired) and every privileged action is written with the staff identity and session id. The shared-credential path writes a refusal event, never a session.
9. **Secrets.** `HOWDI_STAFF_SECRET_KEY` sealed per environment; rotation documented; never in the repository.

## 3. Negative tests (required before production)
| Test | Expectation | Status |
|---|---|---|
| Shared credential login with enforcement | token issued only for legacy compatibility; every admin route refuses it (401/403) | MF1 passes (flag on) |
| Shared-type session row presented directly | refused | MF1 passes |
| Named staff, no MFA verified | refused | MF2 passes |
| Named staff, MFA verified, active | passes the session gate | MF3 passes (then action grant decides) |
| Revoked session (`is_active=false`) | refused | MF3 passes |
| Expired session | refused | MF3 passes |
| Deactivated staff with a live session | refused at next request | MF3 passes |
| Shared credential login with enforcement DEFAULT (no flag set) | refused | **not yet tested — requires the default inversion (rule 2)** |
| Missing or unreadable config value | enforced | **not yet tested** |
| Wrong and replayed TOTP step | refused; replay refused | **not yet tested** |
| Recovery code reuse | refused | **not yet tested** |
| Lockout after 5 failures | locked 15 min; event audited | **not yet tested** |
| Step-up expired (>5 min) before a sensitive action | refused | **not yet tested** |
| Break-glass used once | alert and audit; second holder required | **not yet tested (not built)** |

## 4. Rollout (each step needs founder approval; none done here)
1. Approve the design.
2. Preview: invert the default, run the full negative matrix, run the admin E2E with named staff only.
3. Migrate operators to named accounts (enrolment + recovery codes), confirm each operator can act.
4. Production: enable enforcement; disable the shared login; keep the break-glass sealed until built.
5. Retire the shared credential after a monitored period.

## 5. What is NOT changed by this document
No production configuration, no environment variable, no login route, no admin role, and no existing test has been changed in this round. The existing tests MF1–MF3 run with the flag set explicitly, which is why they pass; the default-inversion test is the one that must fail before the change and pass after it.

## Round 4 status — negative-test matrix (local, not pushed)
| Control | Test | Status |
|---|---|---|
| Shared sign-in and token refused by default | CT1, MF1 | passing |
| Password alone yields no session | CT2 | passing |
| Enrolment, recovery codes issued | CT3 | passing |
| TOTP replay refused | CT4 | passing |
| Recovery code single use | CT5 | passing |
| Lockout after 5 MFA failures; password re-entry cannot reset the counter | CT6 | passing (defect fixed this round) |
| Expiry, revocation, deactivation | CT7, MF3 | passing |
| Fresh step-up for sensitive actions | CT8 | passing |
| Break-glass: founder, second founder, audited, no bypass | CT9 | passing |
| Test override ignored in production | not yet tested directly | open |
| Staff-policy harnesses converted to staff sessions | sr05, adm-staff, adm-recovery | open (failing under default enforcement) |

## Round 4 — final status
| Control | Test | Status |
|---|---|---|
| Lock survives restart | OV2 | passing |
| Shared override rejected in production | OV1 | passing |
| Custodian-only break-glass, expiry, revocation, audit | CT9, CT10 | passing |
| Staff-policy harnesses under named-staff sessions | sr05, adm-staff, adm-recovery | passing |
| Custodian assignments | not made | founder approval pending |
| First-founder operator path | not defined | founder decision pending |
