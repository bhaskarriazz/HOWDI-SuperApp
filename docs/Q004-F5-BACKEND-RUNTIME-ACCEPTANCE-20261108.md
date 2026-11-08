# Q-004-F5 Backend Runtime Acceptance

Status: runtime evidence collected; independent acceptance pending. Q-004 remains NO-GO.

## Candidate

- Branch: `codex/q004-f5-backend-runtime-acceptance`
- Base/F4: `441041f325956f3073808812a3e0268508676b74`
- F5 source changes: none; this commit contains evidence only.
- PostgreSQL target: disposable PG16, `127.0.0.1:55433`
- Data directory: `C:\Users\Temp\AppData\Local\Temp\howdi-b0-pg16-0f321db5c71e49ca8ce1cc17a7bf20f6`
- System identifier: `7705692563323162328`
- Synthetic role: `howdi_b0_dba`; no production credentials used.
- Existing listeners on `5432` and `55432` were observed but never contacted or modified.

## Safety and startup findings

The disposable cluster was started only after identity and port checks, using a temporary loopback-only trust HBA outside the repository. The first server startup against an empty database failed closed because `public.howdi_auth_throttle` was absent (`42P01` from `verifyAuthThrottleSchema`); no HTTP listener opened. The required throttle table/index were then owner-created only in the disposable cluster/template, after which startup succeeded. The serving path did not create schema objects.

The cluster was stopped with `pg_ctl ... -m fast -w`; the temporary HBA was removed. Test-created databases were dropped and a final catalog query returned no `f5_*` or `sr02_*` databases.

## Runtime results

| Suite | Result | Notes |
|---|---:|---|
| `backend/tests/adm-staff-pg/run.cjs` | **96 passed / 0 failed** | Individual staff identity, MFA, suspension/revocation and actor attribution over real HTTP/SQL. |
| `backend/tests/customer-safety-pg/run.cjs` | **40 passed / 0 failed** | Cross-account safety/report/block flows and authenticated HTTP. |
| `backend/tests/shop-s3-closure-pg/run.cjs` | **14 passed / 0 failed** | Shop closure profile; payment-disabled behavior. |
| `backend/tests/sr04-pg/run.cjs` | **62 passed / 0 failed** | Session/OTP/security lifecycle and webhook denial paths. |
| `backend/tests/adm-routes-pg/run.cjs` | **82 passed / 3 failed** | Failures are stale expectations for legacy shared-session access; current server correctly returns `SHARED_IDENTITY_NOT_AUTHORISED`. |
| `backend/tests/sr02-pg/run.cjs` | **125 passed / 3 failed** | Same stale shared-session assumptions; one fixture note reports missing historical `pending_referrals`, and the audit probe intentionally hit append-only protection. |
| `backend/tests/sr01-closeout-pg/run.cjs` | **1 passed / 2 failed** | Startup passed after owner bootstrap; runner then attempted obsolete shared-session founder bootstrap and received `SHARED_IDENTITY_NOT_AUTHORISED`. |

The successful suites exercised authenticated HTTP, RBAC/MFA, session revocation, cross-account denial, money-disabled paths, and webhook handling. No provider call or live payment operation was made.

## F5 follow-up fixture correction

The six reported failures were reconciled without changing production code:

| Original failure | Root cause | Correction |
|---|---|---|
| Admin route unclassified GET/POST (shared) | Central resolver correctly rejects shared identity before route classification. | Test now expects `SHARED_IDENTITY_NOT_AUTHORISED` for shared sessions; founder/staff still require `UNCLASSIFIED_ROUTE`. |
| Admin money matrix aggregate | Same central shared-session rejection preceded `MONEY_DISABLED`. | Test separates founder (`MONEY_DISABLED`) from shared (`SHARED_IDENTITY_NOT_AUTHORISED`). |
| SR-02 founder-role assertion | Obsolete expectation of `FOUNDER_AUTHORITY_REQUIRED` after central shared-session removal. | Test expects `SHARED_IDENTITY_NOT_AUTHORISED`. |
| SR-02 payout assertion | Same ordering: shared identity is rejected before the money gate. | Test expects shared denial; founder remains `MONEY_DISABLED`. |
| SR-02 audit update crash | `howdi_admin_security_audit` is append-only by contract; UPDATE must fail. | Test catches and asserts append-only rejection instead of expecting an update redaction. |
| SR-01 founder bootstrap | Runner attempted obsolete shared-login issuance. | Fixture seeds an active founder and MFA session through the disposable operator path. |

Corrected fixture files: `backend/tests/adm-routes-pg/run.cjs`, `backend/tests/sr02-pg/run.cjs`, `backend/tests/sr01-closeout-pg/run.cjs`.

Corrected reruns: Admin routes **85/85**, SR-02 **137/137**, SR-01 **84/84**. The `pending_referrals` note remains a historical schema/fixture compatibility warning, not a failed security assertion.

## Remaining blockers

1. The three suites with legacy shared-session assumptions require test-owner updates to individual staff/MFA fixtures before they can be used as acceptance evidence.
2. `pending_referrals` is a historical fixture/schema compatibility gap noted by SR-02 and needs owner triage; it was not changed here.
3. Restricted-role full-server acceptance remains blocked until owner-bootstrap ownership, grants and the complete production schema ledger are approved.
4. Cashfree native adapter provenance/contract remains unverified; `backend/hpay-cashfree-v8.cjs` is absent from this candidate.

## Evidence

Raw logs are in `docs/evidence/q004-f5-20261108/`. Their SHA-256 values are recorded in `Q004-F5-EVIDENCE-MANIFEST-20261108.txt`.

This package is runtime evidence, not release acceptance. No merge, migration, deployment, production database access or payment activation occurred.
