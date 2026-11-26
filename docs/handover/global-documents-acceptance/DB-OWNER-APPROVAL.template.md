# Database-owner execution sign-off — Global Documents acceptance

**Do not sign until the exact packet and physical cluster have been independently reviewed.** This template records DB-owner approval only; it is not itself authority to change persistent or production data.

- Authorized database owner (full name / role):
- How authority over this cluster was verified:
- Packet branch and commit SHA:
- `SHA256SUMS.txt` SHA-256: `48a5779be6180a778f892700b7db169acd5bba7a44e035d8085394087f7ef96a`
- PostgreSQL host and port (must be `127.0.0.1:55662`):
- PostgreSQL version (must be 16.x):
- `pg_control_system().system_identifier`:
- Canonical `data_directory`:
- Current operator login role (must be the verified isolated-cluster administrator):
- Fresh-cluster check (no non-template DB except `postgres`): PASS / FAIL
- Target roles absent before provisioning: PASS / FAIL
- Isolation from production, `howdi_b0_preview`, HPay and Wave 5 verified: PASS / FAIL
- Customer database and owner authorized: `howdi_documents_disposable_preview` / `howdi_doc_accept_owner` — YES / NO
- Organisation database and owner authorized: `howdi_documents_org_disposable_preview` / `howdi_org_owner` — YES / NO
- Exact script scope, selected tables, fixture IDs, grants, RLS, cleanup and rollback reviewed: YES / NO
- Cleanup authorization for only these two databases and packet-created roles: YES / NO
- Unique `run_id` (`documents-...`):
- Date/time and timezone:
- Owner approval record reference/signature:

**Approval is conditional on every identity and scope field matching this packet. Any mismatch cancels this authorization; stop and request a new review rather than editing variables or widening scope.**
