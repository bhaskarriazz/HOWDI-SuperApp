# Global Documents cluster verification — execution sign-off pending

**Status: REVIEW RECORD ONLY. This is not DDL authorization and no SQL has been run.**

## Packet reviewed for this record

- Isolated branch: `codex/global-documents-execution-packet-20261126`
- Packet source commit supplied for review: `8bbdd651cb14af5d90a92a62206c809c535f2131`
- SQL/psql manifest SHA-256: `48a5779be6180a778f892700b7db169acd5bba7a44e035d8085394087f7ef96a`
- Proposed run ID: `documents-20261126-8bbdd651` (matches the packet regex; no collision found in this worktree; the owner must confirm it is unused in the cluster's controlled run records)
- Pinned application candidate used in database marker: `d5b2c6cc9679c0cf6d733fec1117d42178f84d7f`

All 21 SQL/psql files listed in `SHA256SUMS.txt` were recomputed locally and matched. The `howdi_v8_refs2` definition in `customer-schema.sql` includes the current source columns and constraints from `backend/works-v8-support.cjs`. The copied Organisation bootstrap/migration files were checked against their backend source copies. This is source/static verification only; PostgreSQL parsing and execution were not performed.

## Cluster facts reported by the Founder

| Field | Reported value | Codex verification |
|---|---|---|
| PostgreSQL | 16.15 | Founder-reported; no connection made |
| Host / port | `127.0.0.1:55662` | Founder-reported; no connection made |
| System identifier | `7712403410607178248` | Founder-reported; no connection made |
| Data directory | `C:/HOWDI/postgres-documents-acceptance` | Founder-reported; no connection made |
| Operator/admin role | `howdi_doc_cluster_admin` | Founder-reported read-only result: `rolsuper=true`, `current_user=session_user`; Codex did not connect |
| Non-template database inventory | `postgres` only | Founder-reported; no connection made |
| Five packet roles | absent | Founder-reported; no connection made |
| Owner authority | Founder says they control this isolated cluster and can act as its authorized DB owner | Attestation received; full owner name/signature not in the record |

The PostgreSQL 16.15 client is available locally at `C:\Program Files\PostgreSQL\16\bin\psql.exe`. `psql --version` returned 16.15; this did not connect to the cluster or parse/run any packet SQL.

## Exact scope for owner review

- Create only `howdi_documents_disposable_preview` owned by `howdi_doc_accept_owner` and `howdi_documents_org_disposable_preview` owned by `howdi_org_owner`.
- Create only these packet roles: `howdi_doc_accept_owner`, `howdi_doc_accept_app`, `howdi_org_owner`, `howdi_migrator`, and `howdi_app`.
- Apply only the 21 hash-pinned SQL/psql files in `docs/handover/global-documents-acceptance/`; use the included synthetic fixtures and listed schema/migration subset.
- Customer runtime access is allowlist grants and application-layer Account A/B ownership checks; the packet does **not** claim Customer-table RLS. The Organisation schema uses the pinned `FORCE ROW LEVEL SECURITY` policies with restricted `howdi_app` access.
- Cleanup is limited to the two exact packet databases and packet-created roles after OID, owner, marker, no-session, and no-prepared-transaction guards pass. No connection termination is performed.
- Explicitly out of scope: all existing HOWDI/production/HPay/Wave 5 databases, real customer data, live payment or email calls, protected merge, and deployment. `MONEY_DISABLED=true` remains required.

## Remaining pre-execution checks

1. The owner must inspect the exact branch head and all 21 manifest hashes, then record their full name/role and approval reference in a controlled run record.
2. The Founder-provided result satisfies the `guard-cluster.psql` role requirement: active session role `howdi_doc_cluster_admin`, `current_user=session_user`, and **`rolsuper=true`**. The owner must repeat this exact preflight immediately before provisioning. If any value differs, stop; do not change the packet guard or widen privileges.
3. The owner must confirm the run ID is unused, recheck the database and role inventories, isolation, and physical identity through the exact read-only preflight immediately before provisioning.
4. The owner must authorize both exact database names/owners, the scripts/fixtures/grants, and guarded cleanup by signing `DB-OWNER-APPROVAL.template.md` with the final branch head and manifest hash.
5. Only after that sign-off may provisioning begin. No target database has been created and no DDL/fixture/cleanup command has been run in this task.

## Required owner query before sign-off

Using the owner-controlled local session (without exposing credentials), capture a redacted result equivalent to:

```sql
SELECT current_database() AS connected_database,
       session_user AS session_role,
       current_user AS effective_role,
       r.rolsuper,
       inet_server_addr() AS server_address,
       inet_server_port() AS server_port,
       current_setting('server_version') AS server_version,
       (pg_control_system()).system_identifier::text AS system_identifier,
       current_setting('data_directory') AS data_directory
FROM pg_roles AS r
WHERE r.rolname = session_user;

SELECT datname, pg_get_userbyid(datdba) AS owner
FROM pg_database
WHERE NOT datistemplate;

SELECT rolname
FROM pg_roles
WHERE rolname IN ('howdi_doc_accept_owner','howdi_doc_accept_app',
                  'howdi_org_owner','howdi_migrator','howdi_app');
```

The Founder has reported a successful result with `session_user=current_user=howdi_doc_cluster_admin` and `rolsuper=true`. Re-run after the signed approval and immediately before provisioning. The connection must be to `postgres`; expected values must match the table above and `rolsuper` must be `true`. Preserve the complete owner-side output in the controlled run record, redact host secrets, and do not paste credentials here.
