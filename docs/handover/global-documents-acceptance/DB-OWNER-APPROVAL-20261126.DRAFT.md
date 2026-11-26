# Database-owner execution sign-off — DRAFT, NOT APPROVED

**This is a prepared record only. It does not authorize database creation, DDL, fixture loading, runtime tests, cleanup, or any other SQL execution.** Complete the pending checks and have the authorized owner sign through the controlled run-record process before any script is run.

## Packet and run identity

- Packet branch: `codex/global-documents-execution-packet-20261126`
- Pinned packet source commit containing the reviewed SQL/psql files: `8bbdd651cb14af5d90a92a62206c809c535f2131`
- Final review branch HEAD after this documentation-only clarification: record from the final handoff before signing.
- SQL/psql manifest: SHA-256 `48a5779be6180a778f892700b7db169acd5bba7a44e035d8085394087f7ef96a` (21 entries; all entries verified locally against the files in the packet source commit)
- Run ID: `documents-20261126-8bbdd651` (proposed; owner to confirm uniqueness in controlled run records)
- Database marker: `howdi-documents-acceptance:documents-20261126-8bbdd651:d5b2c6cc9679c0cf6d733fec1117d42178f84d7f`
- Application candidate SHA bound by the marker: `d5b2c6cc9679c0cf6d733fec1117d42178f84d7f`

## Cluster identity — Founder-reported, owner recheck required

- PostgreSQL: `16.15`
- Host/port: `127.0.0.1:55662`
- System identifier: `7712403410607178248`
- Data directory: `C:/HOWDI/postgres-documents-acceptance`
- Operator role: `howdi_doc_cluster_admin`
- Database inventory: only non-template database `postgres`
- Packet role inventory: all five packet roles absent
- Isolation: Founder reports this is a fresh isolated cluster, separate from HOWDI, HPay, Wave 5, and production resources.

Codex did not connect to PostgreSQL. These identity and inventory values are based on the Founder's report and must be confirmed in the owner's protected run record.

## Preflight result reported by Founder; recheck before provisioning

The Founder reports the live read-only preflight returned `session_user=current_user=howdi_doc_cluster_admin` and **`rolsuper=true`**. The database owner must re-run the preflight immediately before provisioning and preserve the result. If any value differs or `rolsuper` is false, stop and request a reviewed packet revision—do not bypass the guard or broaden another role.

## Exact proposed scope — owner approval required

- Customer database: `howdi_documents_disposable_preview`, owner `howdi_doc_accept_owner`.
- Organisation database: `howdi_documents_org_disposable_preview`, owner `howdi_org_owner`.
- Packet-created roles only: `howdi_doc_accept_owner`, `howdi_doc_accept_app`, `howdi_org_owner`, `howdi_migrator`, `howdi_app`.
- Apply only the 21 SQL/psql files pinned by the manifest above, including the selected Customer schema, `howdi_v8_refs2`, listed Organisation migrations, restricted grants, and synthetic fixtures.
- Customer account isolation is verified through authenticated application authorization; the packet does not claim Customer-table RLS. Organisation storage uses its reviewed `FORCE ROW LEVEL SECURITY` policies and restricted runtime role.
- Cleanup only these two packet databases and packet-created roles after identity/OID/owner/marker/no-session/no-prepared-transaction guards pass. No session termination.
- Excluded: existing HOWDI, HPay, Wave 5 or production databases; production/customer data; payment provider calls; real email; protected merges; deployment.
- Required process flag: `MONEY_DISABLED=true`.

## Owner completion fields — intentionally blank

- Authorized database owner full name and role:
- Confirmation of control/authority over the exact cluster:
- Founder-reported `rolsuper=true`, `current_user=session_user`, endpoint, version, system ID and data directory recorded: YES / NO
- Rechecked immediately before provisioning; `rolsuper=true`, `current_user=session_user`, endpoint, version, system ID and data directory match: YES / NO
- Fresh database and absent packet-role inventory rechecked: YES / NO
- Run ID confirmed unused: YES / NO
- Exact packet commit and 21 manifest entries reviewed: YES / NO
- Customer database/name/owner authorized: YES / NO
- Organisation database/name/owner authorized: YES / NO
- Grants, schema subset, synthetic fixtures and RLS scope reviewed: YES / NO
- Guarded cleanup of only the two named databases and packet roles authorized: YES / NO
- Owner approval reference/signature and timestamp:

Until all fields are completed and the owner signs, execution status remains **NO-GO**.
