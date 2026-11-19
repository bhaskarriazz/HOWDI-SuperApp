# Admin migration and privilege contract — REV2 (for Codex Main)

Status: PROPOSAL, NOT AGREED. No Admin migration implementation starts until Codex Main agrees.
Evidence base: `backend/*.cjs` and `backend/server.js` at `2091bafc538ad439ecdab8444fb8f33308ab54f7` (School/Learn candidate, which contains the Organisation and Admin runtime code). `admin-cases.cjs` is read from `origin/codex/admin-build-001`, because it is not on the integration base.

Founder direction: dedicated Admin roles and migration ownership are the design direction. Physical database separation is NOT authorised. Design against the existing `DATABASE_URL`.

## 1. Verified facts

### 1.1 Where objects live
- Admin and staff tables are created at runtime, not by migrations. No `howdi_admin*` or `howdi_staff*` table appears in `backend/migrations/`. The first migration's two matches are unrelated.
- Admin tables are unqualified, so they live in `public` through the default `search_path`.
- The Organisation schema is `howdi_org`. Admin code reads `howdi_org.howdi_org_tenants` (`admin-authz.cjs` line 68, `SELECT status`). This is the only cross-schema dependency found in the Admin modules. It must be granted explicitly.

### 1.2 Which connection Admin uses
- All Admin modules receive the single shared `pool` built from `process.env.DATABASE_URL` (`server.js` line 127). This pool also serves the rest of the application.
- The Organisation pool is separate: `HOWDI_ORG_DATABASE_URL` (`server.js` line 21738).
- Consequence: a least-privilege Admin runtime role cannot be enforced on `DATABASE_URL` without restricting the whole application. Setting `DATABASE_URL` to a restricted role would break every non-Admin feature.
- Therefore "least-privilege Admin runtime" requires a separate Admin pool (see §6, Phase 2). Phase 1 does not depend on it.

### 1.3 Runtime DDL inventory (every lazy or startup path)
| Location | Lines (approx.) | DDL statements | Owner | Action |
|---|---|---|---|---|
| `backend/admin-staff.cjs` | `ensureSchema` | 14 | Codex Main | Remove runtime DDL; replaced by migrations |
| `backend/admin-authz.cjs` | `ensureSchema` | 3 | Codex Main | Remove runtime DDL |
| `backend/admin-reviewer-link.cjs` | `ensureSchema` | 15 | **Not previously listed; allocated to Codex Main** | Remove runtime DDL |
| `backend/admin-services.cjs` | | 14 | **Not previously listed; allocated to Codex Main** | Review; remove runtime DDL |
| `backend/admin-moderation.cjs` | | 10 | **Not previously listed; allocated to Codex Main** | Review; remove runtime DDL |
| `backend/admin-support-access.cjs` | | 0 | Codex Main | None found |
| `backend/works-v8-support.cjs` | | 5 | **Out of scope: not an Admin module.** Owner to be confirmed by Founder. | Flagged |
| `backend/admin-cases.cjs` (codex branch) | `ensureSchema`, lazy on first request | 4 | **Codex Main** (review and correction) | Remove `ensureSchema` and `schemaPromise`; DDL moves to Claude Main migration |
| `backend/server.js` (Admin startup) | ~2454, ~2470 and V16.5C objects | 8 Admin statements | Claude Main | Move to migrations; remove from startup |

Rule after the change: no Admin module issues DDL at runtime, at boot or lazily. §5 enforces it.

### 1.4 Admin-referenced tables (public schema) with operations found in code
Method: static extraction of SQL inside template literals in the files above. Dynamic SQL (string-built queries) is not covered. Codex Main must confirm the matrix with a dynamic-query review before grants are applied.

| Table | SELECT | INSERT | UPDATE | DELETE | Found in | Notes |
|---|---|---|---|---|---|---|
| `howdi_staff` | yes | yes (admin-staff) | yes | no | staff, authz, moderation, reviewer-link, cases | Trigger `howdi_staff_no_delete` blocks DELETE. Do not grant DELETE. |
| `howdi_staff_grants` | yes | yes | yes | no | staff, authz, moderation | Active-grant unique index |
| `howdi_staff_pending` | no | yes | yes | no | staff | |
| `howdi_staff_recovery_codes` | no | yes | yes | no | staff | |
| `howdi_staff_recovery_requests` | yes | no | yes | no | staff | |
| `howdi_staff_audit` | yes | yes | (trigger refuses) | (trigger refuses) | staff | Append-only (0072). Grant SELECT, INSERT only. |
| `howdi_staff_customer_links` | yes | yes | yes | **yes** | reviewer-link | DELETE is used in code. Either grant DELETE on this table only, or Codex changes the code. Decision required. |
| `howdi_staff_customer_link_events` | yes | yes | no | no | reviewer-link | Immutable trigger. Grant SELECT, INSERT. |
| `howdi_staff_link_pending` | yes | yes | yes | **yes** | reviewer-link | DELETE used. Same decision as above. |
| `howdi_staff_verified_identities` | yes | yes | yes | **yes** | reviewer-link | DELETE used. Same decision as above. |
| `howdi_staff_identity_events` | yes | yes | no | no | reviewer-link | |
| `howdi_break_glass_custodians` | yes | yes | yes | no | staff | |
| `howdi_admin_sessions` | yes | yes | yes | no | staff, server.js | |
| `howdi_admin_security_audit` | yes | yes | no | no | staff (ALTER), cases (INSERT), server.js | **Append-only protection not confirmed in code.** Codex to confirm. |
| `howdi_admin_approvals` | yes | yes | yes | no | authz, staff, services | |
| `howdi_admin_support_queue_v165c` | yes | yes | yes | no | cases, server.js | DDL in cases |
| `howdi_admin_support_events_v165c` | yes | yes | no | no | cases | DDL in cases |
| `howdi_admin_moderation_queue_v165c` | yes | yes | no | no | server.js | |
| `howdi_admin_verification_queue_v165c` | yes | yes | yes | no | server.js | |
| `howdi_admin_finance_queue_v165c` | yes | yes | no | no | server.js | |
| `howdi_admin_audit_v165c` | yes | not found | no | no | server.js | Write path not found. Codex to confirm. |
| `howdi_admin_announcements_v165c` | not found | not found | no | no | server.js | DDL only in extraction |
| `howdi_org.howdi_org_tenants` | yes | no | no | no | authz | **Cross-schema.** Needs USAGE on `howdi_org` and SELECT on this table. |

### 1.5 Open decisions for Codex Main
1. **DELETE on identity and link tables** (`howdi_staff_customer_links`, `howdi_staff_link_pending`, `howdi_staff_verified_identities`): grant DELETE, or change the code to soft-delete. Recommendation: change the code, because staff identity records should not be deleted.
2. **`howdi_admin_security_audit`** has no confirmed append-only trigger. Codex to confirm, or add one in the migration.
3. **`howdi_admin_audit_v165c`** and **`howdi_admin_announcements_v165c`** have no write path found. Codex to confirm they are write-only from an unextracted path, or that they are unused.

## 2. Roles (proposed; created by the provisioning script; not deployed)
- `howdi_admin_owner`: NOLOGIN. Owns every Admin table, sequence, function and trigger after transfer.
- `howdi_admin_migrator`: LOGIN, migration-only. Member of `howdi_admin_owner`. Runs only the Admin migration runner.
- `howdi_admin_rt`: LOGIN, runtime. Not a member of the owner, not superuser, no CREATE on any schema. Used only by the Admin pool in Phase 2.

In Phase 1 the runtime still uses the existing `DATABASE_URL` role. The owner and migrator roles are then the only new privileges.

## 3. Ledger and runner
- Ledger: `howdi_admin.schema_migrations` in a new schema `howdi_admin`, owned by `howdi_admin_owner`. The schema holds only migration metadata. Existing Admin objects stay in `public` (no move), so no unqualified SQL in the Admin modules changes.
- Lock key: `hashtext('howdi_admin_migrate')`, distinct from the Organisation key `hashtext('howdi_org_migrate')`.
- Runner: `backend/scripts/migrate-admin.cjs`. Runs `SET ROLE howdi_admin_owner` before DDL, so new objects are owned by the owner role.
- Forward-only in production. `.down.sql` files are for disposable databases only.
- Checksums of applied migrations are recorded and verified at boot (read-only).

## 4. Ownership transfer and historical audit rows
- Inventory first (read-only): every relation whose name matches `howdi_admin%`, `howdi_staff%`, `howdi_break_glass%`, in `public`, with its owner, row count and owned sequences (`pg_depend`). Recorded in the ledger.
- Transfer: `ALTER TABLE … OWNER TO howdi_admin_owner`, `ALTER SEQUENCE … OWNER TO howdi_admin_owner`, `ALTER FUNCTION … OWNER TO howdi_admin_owner` for trigger functions. Ownership change does not rewrite rows.
- Audit rows are preserved. No UPDATE, DELETE or TRUNCATE is issued against audit tables. Legacy rows keep NULL chain columns; the chain starts at the first chained row (0070 design).
- Verification: row counts before and after transfer are equal for every transferred table.

## 5. Grant matrix and enforcement
- Principle: grants follow the operations in §1.4, not table names.
- Phase 1 (same `DATABASE_URL` role): ownership transfer only. No grant reduction on the runtime role, because it is the application role and grant reduction would break other features. Admin-specific least privilege is therefore NOT claimed in Phase 1.
- Phase 2 (separate Admin pool, `ADMIN_DATABASE_URL`, role `howdi_admin_rt`): grants as in §1.4, `REVOKE ALL … FROM PUBLIC` first, `SELECT`/`INSERT`/`UPDATE` only where §1.4 shows use. No DELETE except where §1.5 item 1 decides it. No DDL, no TRUNCATE, no REFERENCES. `USAGE` on `howdi_org` and `SELECT` on `howdi_org.howdi_org_tenants` for the authz read.
- The matrix is generated as `docs/admin/grant-matrix.csv` by a script over the same sources, reviewed by Codex Main before application.

## 6. Phases and the pool decision
- **Phase 1 (no config change):** owner-controlled migrations, ledger, ownership transfer, runtime DDL removed from every Admin module (§1.3), read-only boot checks. Works against `DATABASE_URL` as today.
- **Phase 2 (needs Founder approval for a new environment variable):** separate Admin pool with `howdi_admin_rt`, grants per §5, and a restricted-role full-server boot.
- The Founder asked for separation "where technically appropriate". Phase 2 is the only technically sound way to make the runtime role least-privilege, so the decision is whether to add `ADMIN_DATABASE_URL`.

## 7. Read-only, fail-closed boot checks
Before Admin routes are served the server runs read-only checks and refuses to start on any failure:
- Connected role matches the expected role for the phase (`DATABASE_URL` role in Phase 1; `howdi_admin_rt` in Phase 2).
- In Phase 2: `rolsuper` false, and not a member of `howdi_admin_owner`.
- Each required relation exists in `public` and is owned by `howdi_admin_owner`.
- `howdi_admin.schema_migrations` has every expected migration with a matching checksum.
- The audit chain verifies (bounded read walk).
- No DDL, no writes.

## 8. Rollback limits
- Ownership transfer is reversible with `ALTER … OWNER TO` (to the recorded previous owner).
- Schema rollbacks are safe only on empty tables. Non-empty tables need forward fixes.
- Append-only audit rows cannot be removed by design. After audit writes exist, rollback is a restore from backup, not a migration.

## 9. Verification required before release (none run yet)
1. Disposable database: run `migrate-admin.cjs` as `howdi_admin_migrator`; confirm ownership and ledger.
2. Boot the full server in Phase 1 and Phase 2 configurations. Phase 2 must fail closed when a §7 check is broken on purpose.
3. Restricted-role matrix (T1–T14 from `backend/tests/staff-audit-owner/`), rerun against this ledger.
4. Admin security regressions: staff-only route gate, step-up window, audit append-only, chain verification.
5. Confirm every §1.4 operation succeeds under `howdi_admin_rt` and every non-listed operation is refused.

Nothing in this document has been executed against a database. §9 is required verification, not a result.

## 10. Ownership
- Claude Main: migrations (all Admin DDL), `migrate-admin.cjs`, provisioning, `server.js` startup dependencies and the Phase 2 pool, shared boot checks.
- Codex Main: `admin-staff.cjs`, `admin-authz.cjs`, `admin-reviewer-link.cjs`, `admin-services.cjs`, `admin-moderation.cjs`, `admin-support-access.cjs`, `admin-cases.cjs` (review and correction, including removal of its `ensureSchema`), the grant matrix review, and focused Admin tests.
- Founder decisions: (a) Phase 2 `ADMIN_DATABASE_URL`; (b) §1.5 item 1 (DELETE policy); (c) owner of `works-v8-support.cjs`.
