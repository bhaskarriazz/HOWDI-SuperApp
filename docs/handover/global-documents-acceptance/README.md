# Global Documents disposable acceptance packet

**Status: OWNER REVIEW REQUIRED — NO SQL HAS BEEN RUN.** Founder scope approval is recorded in the task. The authorized PostgreSQL/infrastructure owner has not yet supplied the physical cluster identity and sign-off, so provisioning, DDL, fixtures, runtime tests, and teardown remain pending.

## Scope and pinned source

- Application candidate: `d5b2c6cc9679c0cf6d733fec1117d42178f84d7f`.
- Packet branch base: `d5b2c6cc9679c0cf6d733fec1117d42178f84d7f`.
- Proposed fresh PostgreSQL 16 loopback cluster: `127.0.0.1:55662`.
- Customer DB: `howdi_documents_disposable_preview`, owner `howdi_doc_accept_owner`.
- Organisation DB: `howdi_documents_org_disposable_preview`, owner `howdi_org_owner`.
- Persistent `howdi_b0_preview`, HPay resources, Wave 5 DBs, and all production or shared services are out of scope. The source schema archive was read as a local schema-only artifact; this packet never connects to its source database.
- `MONEY_DISABLED=true` is required for the eventual test server. No payment provider, live email, production migration, or release action is part of this packet.

The intended owner is the actual infrastructure/database administrator who controls the isolated PostgreSQL cluster. That person's name and the cluster's system identifier, physical data directory, owner role, and approval have **not** been verified yet. Do not infer them from prior operator names or the proposed endpoint.

## Owner sign-off required before running any script

The authorized database owner must first provision/designate a fresh isolated PostgreSQL 16 cluster and independently verify:

1. It listens only on loopback at port `55662`; record its PostgreSQL system identifier, canonical `data_directory`, host, and version.
2. It is physically and administratively separate from production, `howdi_b0_preview`, HPay Gate 1 resources, and the preserved Wave 5 environments.
3. It contains no non-template database other than the default `postgres` database and no roles named by this packet.
4. The owner has reviewed this exact packet commit and every `.psql`/`.sql` SHA in `SHA256SUMS.txt`, including both database names, the exact tables and fixtures, privilege limits, and cleanup script.
5. The owner signs the copy of `DB-OWNER-APPROVAL.template.md` in the controlled run record. Approval must identify the physical cluster, system ID, data directory, packet SHA/hash manifest, operator role, run ID, exact database names, and authorization for guarded cleanup.
6. Owner-controlled connection secrets are entered only through the approved secret store or masked local `psql` prompt. No credentials, URLs, password hashes, or test passphrases go into this Git branch, command history, logs, or chat.

Founder scope approval does not replace database-owner verification. If any check differs, stop; do not adapt the target names or relax the guards.

## What the SQL creates

### Customer database

`customer-schema.sql` has 31 `public` tables: a selected schema-only extraction for authentication/session support, Shop order/document reads, and Learn enrollment/certificate reads, plus the missing `howdi_v8_refs2` relation copied from the current `backend/works-v8-support.cjs` `refs2()` definition. The selected tables are:

`account_types`, `users`, `user_sessions`, `user_security_events`, `howdi_auth_throttle`, `howdi_connect_profiles`, `orders`, `order_items`, `order_shipments`, `order_shipment_items`, `shipment_exceptions`, `commerce_fulfillment_events`, `commerce_payment_attempts`, `payment_transactions`, `payment_refunds`, `commerce_delivery_resolution_cases`, `commerce_delivery_resolution_events`, `commerce_replacement_events`, `commerce_resolution_decisions`, `commerce_order_resolution_limits`, `commerce_resolution_finance_events`, `commerce_order_tax_lines`, `commerce_tax_documents`, `commerce_tax_document_lines`, `commerce_document_sequences`, `learning_courses`, `user_course_enrollments`, `learning_course_entitlements`, `user_learning_certificates`, `learning_skill_passport_evidence`, and `howdi_v8_refs2`.

Snapshot provenance: local evidence file `work/evidence/wave5-runtime-20261115/customer-schema-only.sql`, a schema-only PostgreSQL 16.15 dump whose TOC names source database `howdi_b0_preview`; SHA-256 `cfd6f152d653553646208d85456387b7578cf3de35a9f082f9c2eb835952e2d2`. Its matching TOC artifact SHA-256 is `8059ee7d4c783d204fbf96bbecd93416407cbdca54bf5cf302f25c2345f6a2c`. Neither artifact is included or restored. The packet contains only selected table/sequence/constraint/index definitions with historical owner/ACL entries excluded. It adds the current source `howdi_v8_refs2` definition and these document-route compatibility columns found in `backend/server.js`: `commerce_payment_attempts.attempt_no`, `expires_at`, `expired_at`, `superseded_at`, `retry_of_attempt_id`, `inventory_released_at`, `campaign_released_at`, `updated_at`; and `commerce_tax_documents.document_version`, `supersedes_document_id`, `superseded_at`, `voided_at`, `void_reason`. The schema snapshot is dated 2026-11-15 and is older than the pinned application candidate. These generated DDL files are therefore a review proposal, not a claim of complete live-schema parity; the authorized owner must compare them with current source and approve the exact hashes before apply. The generated packet SQL is the reviewable executable source; the source snapshot itself is provenance only.

The packet does not install extensions. The selected DDL uses PostgreSQL 16's built-in `gen_random_uuid()` and does not require installing `pgcrypto`. Migration `0036`, the rest of the historical schema archive, provider-sandbox tables, and unrelated application tables are not restored. Read-only payment/order state tables are included only because the existing Shop receipt/document contract reads them; fixture rows are clearly synthetic and cannot move funds.

The runtime role `howdi_doc_accept_app` gets `CONNECT`, schema `USAGE`, `SELECT` on the exact document/auth allowlist, `INSERT` for session/security-event/throttle records, limited session-column `UPDATE`, throttle `UPDATE/DELETE`, and `USAGE` on the security-event sequence. It cannot create objects or write account, Shop, payment, tax-document, refund, or Learn records. This acceptance checks application-level Account A/B ownership predicates over synthetic records; it does not claim database RLS for the Customer tables.

### Organisation database

`org/` contains the exact current bootstrap and up migrations `0001`, `0002`, `0003`, `0007`, `0008`, `0009`, and `0015`, copied from `backend/migrations`. They create the isolated `howdi_org` schema, its RLS policies, seed role bundles, HR documents and POS structures. The packet supplements only `batch_code` and `expiry_on` on POS bill lines from `0026_org_operations.up.sql`; it does **not** execute migration `0026` or any later migration. Runtime `howdi_app` is a non-owner, non-superuser, non-BYPASSRLS role with no membership in `howdi_org_owner` or `howdi_migrator`; the Org migration's `FORCE ROW LEVEL SECURITY` and normal server-verified tenant context remain in effect.

The fixture script sets a synthetic Org GUC context only while the `howdi_org_owner` role seeds disposable fixture records. That temporary fixture context is not authentication evidence. Runtime acceptance must use real Customer sessions and the application `howdi_app` pool, which sets its tenant context after verifying session and membership.

## Guarded execution order (owner after sign-off only)

The scripts are deliberately not self-authorizing. `guard-cluster.psql` requires `psql` variables `operator_role`, `cluster_id`, `data_dir`, and `run_id` and checks the real endpoint/version/system ID/data directory/current superuser. The run ID must match `documents-<lowercase alphanumeric/hyphen token>` and the fixed marker binds both target databases to this packet SHA.

1. Owner records a read-only cluster identity result and completes the sign-off template.
2. On the approved isolated cluster, from database `postgres`, run `guard-cluster.psql`, then `provision-databases.psql`. It refuses a non-empty cluster, preexisting target DBs/roles, wrong endpoint, wrong cluster or wrong run marker. Database creation closes connections until the marker is installed and `PUBLIC` database access is revoked.
3. Run `configure-logins.psql`; `psql` prompts for the two runtime-role passwords using its masked `\password` prompt. Put only the resulting local test connection secrets into the approved protected secret store.
4. Connect to the Customer DB as the same verified isolated-cluster administrator (`operator_role`) so the physical-cluster guard can recheck the system ID/data directory. Run `customer-install.psql`, then `customer-grants.psql` and `customer-fixtures.psql`; these scripts `SET ROLE howdi_doc_accept_owner` for object creation/seeding. Never connect the application as the owner. The fixture script requires two test-only server-format `scrypt$...` hashes in the local process environment; derive them with HOWDI's existing SR-02 password hashing implementation from synthetic, high-entropy test passphrases stored outside the repository. It rejects an unexpected target, invalid hashes, or fixture-ID collision.
5. Connect to the Org DB as that verified isolated-cluster administrator and run `org-install.psql`, `org-grants.psql`, then `org-fixtures.psql`. `org-install.psql` sets the non-login `howdi_org_owner` for the copied migrations; `org-grants.psql` runs as the administrator; `org-fixtures.psql` seeds under `SET LOCAL ROLE howdi_org_owner`. The Org package runs only the listed migrations and creates two synthetic Store Spaces.
6. Capture both database OIDs and owners, ACLs, selected table inventory, RLS/`FORCE RLS` status, and fixture identifiers in the protected run record. Then start one loopback-only local backend against exactly these two DBs, with only test features required by the acceptance. Stop if a startup check or any ACL differs from the packet.
7. Run authenticated Account A/B document list and PDF ownership tests, Org selected-Space/capability tests, browser download/print checks, and logout/account-switch tests as specified below. Do not interpret SQL fixture rows as proof of authentication; all test sessions must be issued by the real API.
8. Stop the backend/browser workers and ensure all sessions and prepared transactions are gone. Record the database OIDs and run marker. Run `cleanup.psql` as the same verified administrator from `postgres` with an explicit `cleanup_scope` (`both`, `customer`, `org`, or `roles-only`) and recorded OIDs. For `roles-only`, both OIDs must be `0` and both target databases must be absent. It refuses changed identities, wrong marker, unrelated databases, active sessions, or prepared transactions. It never terminates connections. If one target remains after partial teardown, roles are retained until the last guarded cleanup. Reverify only `postgres` remains and the test roles are gone.

Static checks completed while preparing the packet: all `\\ir` file references resolve; the Customer script defines 31 tables including `howdi_v8_refs2`; the copied Org migration/bootstrap files are byte-for-byte copies of the pinned backend sources; target/owner/run-marker guards are present in each script; and no password, provider secret, database URL, source data, or unapproved migration is included. `psql` is not installed in the Codex execution environment. The SQL has had static path/guard/source review only; it has **not** been parsed or executed by PostgreSQL. The authorized DB owner must run these exact files in a fresh isolated cluster after approving their hashes and must preserve full SQL output. No runtime acceptance is claimed yet.

## Local application configuration after owner provisioning

Only the isolated local server process may receive these settings, from a protected local environment/secret store (never checked into source):

- `NODE_ENV=development` (or `test`; never `production`)
- `MONEY_DISABLED=true`
- `HOWDI_PREVIEW_SANDBOX=1`
- `HOWDI_V8_CUSTOMER_PREVIEW=1`
- `HOWDI_PREVIEW_SCHEMA_READY=1`
- `HOWDI_PREVIEW_DB_ALLOWLIST=howdi_documents_disposable_preview`
- `DATABASE_URL` pointing to the exact Customer DB as `howdi_doc_accept_app`
- `HOWDI_ORG_DATABASE_URL` pointing to the exact Org DB as `howdi_app`
- `PORT=55663`; the source binds `127.0.0.1` (fixed in `backend/server.js`). Use no existing Admin or Customer preview process/port.

Important source nuance: `backend/preview-db-gate.cjs` enforces an exact configured database allowlist for Works and related gates, while `backend/v8-customer-gate.cjs` currently checks non-production mode, explicit Customer preview flags, and a `_preview` suffix rather than the exact allowlist. Therefore the test server must run as a dedicated, isolated process whose `DATABASE_URL` is pinned to the exact approved disposable DB and whose flags are never inherited by a shared or production service. Do not treat the allowlist variable alone as protection for the Customer gate.

If the mounted app requires another service, schema, permission, environment flag, or port beyond this list, stop and update this packet for owner review before enabling it. Do not grant broader privileges to make startup pass.

## Acceptance cases to record

All tests use synthetic records only. Record method, path, HTTP status, redacted response shape, DB proof, and PASS/FAIL for every case.

Targeted document routes on the pinned candidate are:

- `GET /api/global-documents/me`
- `GET /api/global-documents/shop/orders/DOC-ORDER-A-0001/summary.pdf`
- `GET /api/global-documents/shop/tax-documents/DOC-TEST-INV-A.pdf`
- `GET /api/global-documents/shop/payment-receipts/DOC-TEST-TX-A.pdf`
- `GET /api/v8/learn/certificates/DOC-TEST-CERT-A/pdf`
- `GET /api/v8/learn/courses/CRS-000000000001/enrollment-confirmation.pdf` (A) and `GET /api/v8/learn/courses/CRS-000000000002/enrollment-confirmation.pdf` (B)
- `GET /api/v8/org/documents/me` with `X-HOWDI-Space: ORG-DOCA22` or `ORG-DOCB22`
- Eligible PDFs from that Org center: `/api/v8/org/hr2/documents/DC101.pdf` and `/api/v8/org/pos/bill-record.pdf?number=B101` (use `DC202`/`B202` for Beta).

1. Login Account A and B through real HOWDI customer-auth endpoints with synthetic passwords; no pre-inserted session rows. `GET /api/global-documents/me` returns only each account's documents.
2. For Shop order summary, tax-document PDF, and payment receipt, Account A gets its own PDF and receives the same not-found class as an unknown document when requesting B's identifier; repeat in reverse. Expected ownership denial is `404`, unauthenticated is `401`.
3. For Learn certificate and enrollment PDFs, own valid active records produce a PDF; each account has a distinct synthetic course, so the other account's certificate/course refs must return owner-safe not-found; a revoked certificate returns `409 CERTIFICATE_REVOKED`; signed-out is `401`.
4. PDFs are `%PDF-`, correct `application/pdf`, `Content-Disposition`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and expected safe filenames. Browser check verifies download and browser print/print-preview actions; record that invoking print is not proof of physical printing.
5. For Org documents, use `X-HOWDI-Space` for one active Space at a time. Owner/member with required HR/POS capability sees only eligible records; Catalog without POS capability gets forbidden/empty behavior according to route contract; Account B cannot access Alpha-only records. Verify Org tables have RLS and FORCE RLS, and `howdi_app` is not owner/BYPASSRLS/superuser.
6. Revoke Account A session; the old token fails. Log in as B in the same browser profile; prior A document links/state do not disclose data. Logout, reauthentication, stale token, and selected-Space change are checked.
7. Exercise invalid references, absent docs, deleted/void/revoked records and source unavailability without leakage; record exact API codes and do not synthesize documents for missing records.

This packet tests PDF response and download/print handling for **synthetic acceptance documents**. The synthetic invoice seller/tax snapshots are explicitly marked `NOT FOR TAX`; they are not statutory invoice evidence. It does not prove real payment, tax compliance, legal issuer authority, external delivery, Learn accreditation, or production readiness.

## Pending owner actions / release boundary

- **Database owner:** identify self and verify fresh physical cluster; approve exact script hashes and fixture plan; provision the isolated PostgreSQL 16 cluster; provide OIDs/owner/read-only identity receipt and secure access.
- **Infrastructure/runtime owner:** confirm the loopback-only callback-free test process, protected DB URLs, test role secrets, and safe port availability.
- **Codex after owner sign-off:** execute only these guarded scripts, then run the authenticated tests on the same pinned application candidate and report evidence; stop on any guard or privilege discrepancy.

No provider calls, live email, HPay DB use, migrations outside this packet, protected merge, production deployment, or money activation is authorized. After acceptance, both disposable DBs and their roles must be removed using the exact guarded cleanup and the owner must confirm teardown.
