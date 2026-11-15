# Q-004 Founder delivery ledger — DB-owner authorization packet

**Execution status:** approval request only; no DDL executed.

## Target and preflight

Use a newly provisioned disposable PostgreSQL 16 database on the approved loopback cluster `7707858779484052080` at `127.0.0.1:55433`. The DB owner must supply the exact disposable database name and owner role before execution; do not reuse `howdi_b0_preview` or the paused Wave 5 databases. Confirm `pgcrypto` is installed or owner-authorized for this disposable target. Capture `current_database()`, `current_user`, server version, cluster identity, owner OID and a unique run marker; abort on any mismatch.

## Exact schema scope

Execute only the reviewed SQL proposal:

- `howdi_founder_delivery_attempts`
- `howdi_founder_delivery_events`
- `howdi_founder_issuance_approvals`
- the canonical payload, claim, finish and verify procedures
- owner-only RLS/function grants

The approval table must contain request ID, operator reference, authorization reference, operation, approved status, expiry, approver audit reference, created timestamp and revocation timestamp. Its owner-controlled lifecycle is: create pending approval, independently approve, expire/revoke, and append audit evidence. Runtime roles cannot insert approvals or alter approval state.

## Required execution tests

1. First-event insertion with `previous_hash = NULL`; finalize and verify successfully.
2. Two concurrent claims for one request: exactly one `claimed`; the other `duplicate`.
3. Existing `accepted` or `uncertain` claim cannot authorize a second send.
4. Modify, delete, reorder, or insert an event; verification must return false.
5. Unrelated/expired/revoked authorization reference is rejected.
6. Wrong operator or request/operation mismatch is rejected.
7. Runtime role cannot directly INSERT/UPDATE/DELETE ledger or approvals and cannot execute owner-only maintenance functions.
8. Rollback-only transaction leaves zero rows and no persistent objects.

## Rollback and cleanup

Rollback is permitted only after rechecking database name, cluster identifier, owner, run marker, OIDs, zero active connections, and absence of pre-existing objects with the same names. Drop only objects created by this run, revoke only grants created by this run, and drop only the dedicated disposable database. Never touch `howdi_b0_preview`, production databases, migration `0036`, or Founder request #3.

## Separation from persistent migration

This packet is for disposable testing only. It is not a migration, has no migration number, and must not be applied to the persistent Admin database. A future persistent migration would require a new review covering schema compatibility, RLS, grants, retention, backup and rollback.

**Approval requested:** DB owner authorizes the disposable target identity, owner role, `pgcrypto` availability, exact SQL execution, test run, and guarded cleanup. Until approval and successful evidence, `SECURE_DELIVERY_UNAVAILABLE` remains enforced.
