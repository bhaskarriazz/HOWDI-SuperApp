# FIN-CTRL-02 Database-Owner Security Handoff

**Review only — no DDL, role changes, grants, fixtures, or runtime enablement are authorized by this document.**

Candidate: `d15b45b23607457cd116cb19c8407a99b1ede2be`
Base: `e1bb203193c8b97161610e057d2c560fcf39df1a`
Candidate branch: `codex/fin-ctrl-02-runtime-20261128`
Database target / run ID: **UNKNOWN — owner designation required**
Money control: `MONEY_DISABLED=true` remains required.

Reviewed SQL proposal SHA-256: `5AEB03F8A3BAD76B78E968850B700488477A62A7F63AE38D19A9E7EEE36228FB`.

## Status and owner decision

The API/store source and SQL proposal are not runtime accepted. The Finance routes are unmounted. Issues #140 (real named-staff Admin/MFA acceptance) and #142 (approved isolated database identity and access) are unresolved. Do not execute the proposal until the database owner identifies the exact disposable target, reviews this handoff and signs off on the SQL, grants, actor-context control and rollback.

## Source-derived identity prerequisites

The SQL proposal expects these existing public relations and fields. The owner must confirm the live disposable database has the same definitions and usable privileges; source definitions alone do not establish deployed schema readiness.

| Relation | Fields used by the proposal | Source evidence |
|---|---|---|
| `public.howdi_admin_sessions` | `id`, `staff_id`, `auth_method`, `is_active`, `expires_at`, `revoked_at`, `mfa_verified_at` | `backend/server.js` creates the session table; `backend/admin-staff.cjs` adds named staff, auth method and MFA columns. |
| `public.howdi_staff` | `id`, `status` | `backend/admin-staff.cjs` schema initialization; only `status='active'` is accepted. |
| `public.howdi_staff_grants` | `staff_id`, `action`, `organization_id`, `revoked_at` | `backend/admin-authz.cjs`; the proposal accepts only the exact action with `organization_id IS NULL` and `revoked_at IS NULL`. |

The proposal’s database check requires a named staff session, active/non-expired/non-revoked session, active staff record, MFA verified within five minutes, and a current exact global grant. The API also re-resolves the staff session/grant and checks five-minute MFA. These are source contracts; real Admin authentication and MFA have not been accepted under #140. No grants should be fabricated for testing.

## Role and privilege sign-off

Before any SQL execution, record the exact `session_user`/`current_user`, database OID, cluster identity, owner, runtime role and role memberships. Confirm:

- The runtime login is the existing approved restricted application login, not a superuser, `BYPASSRLS` role, schema/table owner, or member of `howdi_finance_owner`.
- Its inherited/effective memberships do not grant ownership, DDL, `BYPASSRLS`, schema creation or a way to `SET ROLE` into a privileged owner.
- `howdi_finance_owner` is a dedicated `NOLOGIN`, non-superuser, non-`BYPASSRLS` role, owns only the proposed Finance objects, and is not assumable by the runtime login.
- The runtime login is usable only by the trusted backend service through protected local secret provisioning. It is not supplied to staff browsers, interactive operators or unrelated services.
- Exact permitted table privileges are reviewed: drafts `SELECT, INSERT, UPDATE`; versions `SELECT, INSERT`; audit `SELECT, INSERT`; idempotency `SELECT, INSERT, UPDATE`. No `DELETE`, DDL or schema ownership is granted to runtime.
- `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` apply to all four Finance tables. Review every policy and trigger under the actual runtime role, including negative tests with missing, revoked, expired and organization-scoped grants.

The guarded SQL grant block checks for an explicit runtime-role name and rejects superuser, `BYPASSRLS`, owner identity and owner membership. The owner must independently inspect all role memberships and effective privileges; these SQL checks do not replace that inspection. The proposal does not grant the adapter-unused `assert_authorized_context` function to runtime.

## RLS scope and transaction boundaries

Finance policy and coupon drafts are platform-global records, not tenant-owned objects. Route policies require global staff actions, the route rejects tenant/organisation selectors, and the SQL policies only accept `organization_id IS NULL` grants. Tenant IDs are not row selectors. The separate coupon budget fixture is process-local, synthetic-only, and does not prove database isolation.

The adapter’s intended write transaction is `BEGIN ISOLATION LEVEL SERIALIZABLE`, transaction-local context, database reauthorization, row lock/version check, draft mutation, version/audit insertion and idempotent response persistence, then one commit. Any failure rolls back; failed rollback destroys the pooled connection. This is mocked in tests only. PostgreSQL RLS, lock behavior, serialization retry behavior, grants, and audit triggers remain unverified.

## Actor-context spoofing — unresolved blocker

The proposal sets `howdi.finance.session_id` and `howdi.finance.action` with transaction-local PostgreSQL settings. Those settings are not cryptographically authenticated: a process or operator holding the runtime database credential can set them directly. Database functions then verify that the named session is currently active, MFA-fresh and has the requested grant, but they do not prove that the trusted HTTP handler created the context. Thus the current design does **not** protect against direct use or compromise of that DB credential by itself.

Do not describe the GUC values as signed or unforgeable. Before approval, the owner/security reviewer must either accept a tightly service-only runtime credential under the documented threat model or require a signed actor context. A signed-context option would bind canonical claims (session UUID, action, transaction ID, issue time and nonce) to an HMAC; the verification key must be available only to a fixed-`search_path` `SECURITY DEFINER` verifier, not selectable or settable by runtime. Runtime would receive only the signed context; verification would bind it to `txid_current()` and enforce a short lifetime. This would require separate design review, protected key provisioning, PostgreSQL HMAC capability/extension verification and negative tests. No such mechanism is implemented in this candidate.

## Owner approval and acceptance sequence

1. Resolve #140: verify an actual named staff login, recent MFA, exact global read/draft/review/approve grants, revocation and session-expiry behavior. No staff account or grant changes are authorized here.
2. Resolve #142: name the fresh isolated PostgreSQL target, cluster/database identity, run ID, owner and restricted runtime login; verify the source tables/columns, RLS settings and current role memberships read-only.
3. Review the exact SQL proposal hash and rollback consequences. Decide actor-context threat model and remove the unused function grant before authorizing DDL.
4. Separately authorize the exact disposable-only SQL execution. Keep production, Q-004, HPay and shared databases outside scope.
5. Only after installation, run restricted-role PostgreSQL tests: RLS negative access, maker/reviewer/approver independence, revoked/expired MFA/session/grant, Account/staff and tenant isolation, duplicate/idempotent replay, concurrent versions, rollback/audit atomicity, append-only evidence and unsafe-role denial.
6. After DB acceptance, connect F07/F08 to the draft APIs and run authenticated browser acceptance. Keep coupons inactive and all payment behavior disabled.

Until these steps pass, F07/F08 remain the existing local-only UI and the API remains unmounted. Do not execute SQL, grant permissions, create fixtures, enable coupon redemption, call providers, deploy or merge protected branches.
