# HOWDI R4.8 — Codex Main execution receipt

**Status:** Implementation checkpoint; integration and runtime acceptance remain open.  
**Prepared:** 22 November 2026  
**Integrator and hosting owner:** Gemini Antigravity

## Source and release boundary

- Release base: `release/beta-integration-rev3` at `dc36f7d885674bd2484e49372ddf7d1baf0d890b`.
- Codex branch: `codex/admin-feature-controls-20261122`.
- Source checkpoint before this receipt-only commit: `4f04bb9dabe5370e4131f191a3ffd00aebfea281`.
- Draft PR: [#110](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/110), still open and unmerged.
- No hosting/deployment was performed. `MONEY_DISABLED=true`; migration `0036` remains HOLD.

## Delivered source batches

### Admin operations and governance

PR #110 contains the Codex Admin candidates for masked user/identity review, account lifecycle oversight, support cases/queue, read-only HPay/Finance, Learn and content review, Move/Works oversight, notification activity, provider capability status, runtime incidents, staff access audit, feature controls, and audit projections. Mutations remain permission-gated and/or fail closed when required storage, dual approval, independent identity or configuration is unavailable. The support-case implementation overlaps PR #109; Gemini must reconcile those implementations rather than combine them blindly.

Representative routes include `/api/admin/users`, `/api/admin/users/lifecycle`, `/api/admin/support-cases`, `/api/admin/hpay/overview`, `/api/admin/hpay/export`, `/api/admin/hpay/sandbox/reconciliation`, `/api/admin/platform-controls`, `/api/admin/providers/capabilities`, and the Learn/Move/Works oversight routes. These are source-level routes; this receipt does not claim hosted or authenticated runtime acceptance.

### Q-011 finance sandbox

- `542b6e40202fd12c1072c0a524abc26a63f5685b`: executable ephemeral scenarios for duplicate signed webhook replay, out-of-order callback handling, refund/settlement source-version conflict, integer-minor-unit reconciliation mismatch, and subscription/organisation separation.
- `ebf8edb201c66c72aeb669ca8315a1ecbb881211`: refreshes two K5E static contract matchers after verifying source behavior.
- `4f04bb9dabe5370e4131f191a3ffd00aebfea281`: records the actual 0043 comment-likes/mentions grants and no-RLS state, adds a source review regression check, and documents the trusted-identity-context dependency for any future DB hardening.
- Finance evidence is process-local synthetic rehearsal only. No provider, persistence, entitlement, balance, ledger, settlement or payment was activated.

### School backend contracts

- `7b6e53466d97632b8ef14ab6efa30c91850382fb`: fail-closed tenant-scoped HOTS media workflow and review-only schema proposal.
- `9ff694e2fb935d5c52072f46abaa572f20dae203`: audited student promote/section-transfer/leave operation using existing tables, membership and audit log.
- School lifecycle API: `POST /api/v8/school/students/:admission/lifecycle`, requiring selected School membership and server-derived `admission.decide` plus `school.structure` capabilities.
- HOTS contract route inventory and DTOs: `docs/school/HOTS-MEDIA-API-CONTRACT.md`.
- School contract handoff comment: [PR #108 comment](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/108#issuecomment-7076424312).

### Connect/K5E bounded static matcher correction

Commit `ebf8edb201c66c72aeb669ca8315a1ecbb881211` updates only:

- `backend/tests/connect-k5e-audit.test.cjs`
- `backend/tests/connect-k5e-closure.test.cjs`

The previous assertions expected an older Vibe request body and an older `const articles` query shape. Current Vibe publish already carries the session and idempotency key without a client actor ID; public profile articles already apply the shared visibility predicate. No K5E runtime implementation was weakened or changed.

The database boundary snapshot and its review-only remediation direction are in `docs/security/CONNECT-COMMENT-DATABASE-BOUNDARY-REVIEW.md`; the source-level test does not substitute for PostgreSQL ACL/RLS verification.

## Verification evidence

| Check | Result | Environment / scope |
|---|---:|---|
| Q-011/HPay reconciliation, route, read-only overview/export, and finance exception tests | 51/51 PASS | Node synthetic/read-only tests; no live provider or database |
| Connect K5E identity, closure, audit and route tests | 57/57 PASS | Hermetic source/route contract tests |
| Connect K5E plus comment ACL source review | 60/60 PASS | Hermetic tests; no live database evidence |
| School lifecycle, HOTS and certificate contract suites | 29/29 PASS | Source-contract tests; no live PostgreSQL |
| Earlier Admin focused suites | 42/42 PASS | Hermetic backend/UI contracts |
| Admin production build | PASS, 54 modules | Vite build; no browser acceptance |
| `node --check` on latest HPay modules | PASS | Local Node syntax check |
| `git diff --check` / latest commit whitespace check | PASS | Local source tree |

No authenticated private runtime, disposable PostgreSQL suite, cross-account browser acceptance, public beta acceptance, or hosted verification is claimed by this receipt.

## Implemented, partial, and blocked status

**Implemented at source/test level:** Admin read-only oversight families and guarded controls listed above; synthetic Q-011 rehearsal modules; School student lifecycle; HOTS media-job workflow and contracts; Contact Us validation/routing contract with fail-closed behavior; canonical membership catalog preservation; K5E static source checks now pass.

**Partially implemented:** Admin operations still depend on schema readiness and/or owner-approved role mappings for support cases, incidents, notification delivery and feature-control mutation. HPay and Finance remain synthetic/read-only while live money is disabled. School certificates and HOTS have source workflows but remain disabled until schema/storage/policy adapters exist. Contact Us has no active intake queue until destination ownership, approved privacy notice, retention, abuse controls and durable queue/audit adapters are configured.

**Open / not runtime verified:** Four disposable-PostgreSQL test groups, actual serving Node pool database role, RLS/ACL state on comment likes and mentions, F12 credential/internal-ID investigation, and K5E authenticated account-A/account-B runtime acceptance. Migration `0036` is not executed. No live provider or payment path is active.

## Security and data boundaries

- Account and tenant authorization continues to use authenticated HOWDI sessions, selected-space membership and server-derived capabilities; user-supplied IDs/role labels do not grant authority.
- The K5E follow-up changes only stale test source matchers; current assertions still require session headers, no client actor ID and the shared visibility filter.
- Migration `0043` defines `howdi_connect_comment_likes` and `howdi_connect_comment_mentions`; it grants the runtime role direct `SELECT, INSERT, DELETE` and declares no RLS for those two tables. This is not database RLS protection. A safe database policy requires a trusted database identity-context contract and owner-reviewed ACL design; none was applied here. The source review now has a 3-test audit pin, but the live role and policies remain unverified.
- School certificate and HOTS SQL files are review-only proposals. No DDL or ACL changes were executed.
- `MONEY_DISABLED=true`, OTP length 4, migration `0036` HOLD, Founder/Admin recovery ownership, and all deployment restrictions remain unchanged.

## Owner handoff and remaining decisions

- **Gemini Antigravity:** integrate PR #110 with PR #109's schema-gated support-case implementation; perform combined-tree/browser review; own any release publication and hosting decision.
- **CW2:** use the School lifecycle and HOTS route/DTO handoff at PR #108 comment `7076424312`; report any contract mismatch before integration.
- **DB owner/security owner:** provide an approved disposable database and trusted runtime identity context before PostgreSQL permission/RLS tests or any schema proposal execution.
- **Founder/product owner:** resolve Contact Us destination, category policy, privacy-notice text/version, retention and abuse/escalation requirements before the intake route can be enabled.
- **School owner/security reviewer:** review the certificate/HOTS proposals and approve storage, child-eligibility, consent and retention contracts. Private media provider/storage remains unconfigured.

## Overall status

PR #110 is an implementation candidate, not a complete operational console or release. Source suites and the Admin build pass for the listed scopes. Authenticated runtime, database ACL/RLS acceptance, unresolved product contracts, and Gemini integration remain outstanding. No merge, deployment or money activation was performed.

## Backend continuation

| Candidate change | Contract and verification |
|---|---|
| Contact Us | `02a6195` scopes an idempotency key to the approved queue and the authenticated account or guest socket address. A durable queue must atomically store and return the original keyed payload fingerprint. Changed content under the same key returns `409 CONTACT_IDEMPOTENCY_CONFLICT`. Unexpected adapter errors return a generic `503`. The response and audit omit the fingerprint. Twelve focused checks passed. Intake requires approved destination, policy and durable adapters. |
| Disposable PostgreSQL harness | `bb0e5e6` guards Shop Reviews, Teacher Access, Teacher Bridge and Vendor Activation against the serving preview and both preserved Wave 5 databases. It checks the connected database, loopback endpoint and role before fixtures. Shop requires distinct owner and restricted runtime connections. Teacher Bridge and Vendor Activation now insert their own synthetic users. The dry run passed ten checks with four live groups skipped. |
| Customer authentication | `2544475` encodes profile data for the callback's HTML script context, limits script execution to its nonce, and uses sanitized errors. The follow-up binds OAuth state to a secure browser cookie. Thirty provider and route checks and two focused callback checks passed with synthetic inputs. Six additional PostgreSQL checks are opt-in via `HOWDI_CUSTOMER_AUTH_TEST_PG_URL`. The auth test suite no longer reads Windows Credential Manager or `DATABASE_URL`. |
| Kisan and Studio | `a24afdc` makes profile initialization and saving one transaction and returns the committed update snapshot. Adds an authenticated Crop Calendar read over existing private farm and crop records. Six profile and calendar checks passed with mocked storage. |

**Crop Calendar handoff.** `GET /api/v8/studio/crop-calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` accepts an inclusive range of up to 366 days. Use the existing Customer session. The response is private and contains `from`, `to`, `events` and `truncated`. Each event contains `farm_code`, `crop_code`, `crop`, `crop_status`, `kind` (`sowing` or `expected_harvest`) and `date`. Empty results return an empty list. Narrow the range when `truncated` is true. Missing storage or grants return `503 CROP_CALENDAR_UNAVAILABLE`. Dates come from saved records. Private browser mounting and live database verification remain pending.

**Runtime gates.** The database owner must authorize a fresh, explicitly scoped loopback fixture before running the four remaining live groups or six auth database checks. A read-only probe observed the serving `DATABASE_URL` pool sessions using login `howdi_b0_runtime` against `howdi_b0_preview` on loopback; the role is non-superuser, has no database/role creation or RLS bypass attributes, and has no role memberships or role override. The source creates the pool directly from `DATABASE_URL` and has no `SET ROLE`. The probe's operator connection was separately identified as `howdi_q004_restore_operator`; no changes were made. The proposed target `cw2_q004_r48_customer_auth_20261122_preview` is absent and `HOWDI_CUSTOMER_AUTH_TEST_PG_URL` is unset. The exact HBA blocker, schema-manifest limitation and test authorization packet are in `docs/security/CUSTOMER-GOOGLE-PROVIDER-LINKING.md`. The original F12 incident still needs the affected route, asset or redacted browser evidence. Connect comment ACL/RLS, disposable database acceptance, and hosted browser acceptance remain open.

## Follow-up: PostgreSQL test gate and Google provider-subject binding

- The R4.8 Customer-auth PostgreSQL gate now accepts only `cw2_q004_r48_customer_auth_20261122_preview` at `127.0.0.1:55433` with runtime role `howdi_b0_runtime`; it rejects the persistent preview DB and both preserved Wave 5 databases before fixture activity.
- The customer-facing Account Security control is still missing; OAuth state remains process-local and needs same-process callback routing.
- Read-only schema inspection found `users.id` is `BIGINT` and `user_sessions.id` is `UUID`; the link route now validates and carries the existing UUID session ID instead of converting it to a number. No user/session data was read for the contract probe.
- The serving role has no table privilege on `user_security_events` although its ID sequence has `USAGE`; provider linking now appends a minimal audit event in the same transaction and fails closed if audit insertion is unavailable. Migration `0045` proposes only `INSERT` on that table plus sequence `USAGE`; no grant was applied.
- The current loopback HBA permits `howdi_b0_runtime` only on `howdi_b0_preview`, then rejects other loopback DB/user pairs. The new target needs one exact SCRAM rule. The customer-public-v1 manifest is `BLOCKED_SCHEMA_CONTRACT_CONFLICTS`; no accepted initialization SQL exists, so full server bootstrap is not a safe disposable setup.
- Migration `0045_customer_auth_identities` proposes a durable `(provider, issuer, subject) -> users.id` relation with uniqueness on provider subject and on account/provider. It stores no email or access token. Google login now resolves by verified OIDC subject; matching email alone returns `409 GOOGLE_ACCOUNT_LINK_REQUIRED` and never merges accounts.
- `POST /api/auth/google/link/start` requires a server-verified active HOWDI session. The callback verifies the same one-use state/PKCE/OIDC flow and revalidates that exact session before inserting the subject transactionally. The link flow does not depend on credentialed cross-origin cookies. The customer-facing Account Security control is still missing; OAuth state remains process-local and needs same-process callback routing.
- Migration `0045` is source-only. The owner must approve the exact disposable database, restore pinned customer schema, apply `0037` (needed by email verification tests) and `0045`, grant only required runtime access, then run the six opt-in DB checks plus provider-link transaction/uniqueness cases. Because `0037` has no down migration, the rollback is guarded deletion of that disposable database only. No persistent data or `0036` was changed.
- Focused results: 19/19 provider crypto checks, 11/11 auth route checks, 30/30 existing source checks, 11 provider-link scenarios, 7 disposable-target guard scenarios, 4 migration-contract tests, 2 callback browser-response tests, and 7 combined Node tests PASS. Six PostgreSQL auth cases remain skipped because the exact disposable target/URL is not provisioned or approved. Customer Vite build was not run in this backend-focused batch because the isolated worktree has no installed Vite dependencies.
