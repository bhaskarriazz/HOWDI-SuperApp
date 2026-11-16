# Q004 customer/public baseline v1 — initialization HOLD

The artifact directory enforces LF line endings so its SHA-256 checksums remain valid after Windows checkout.

This is a versioned source-provenance and conflict manifest, **not an accepted executable schema**. No initialization SQL has been executed, so `executedSql` and `acceptedInitializationOrder` are empty. A fresh customer database must not be initialized from the existing monolithic bootstrap while this manifest is blocked.

Generate the evidence with `node backend/scripts/preview-customer-schema-manifest.cjs`. The command reads source Git blobs pinned to implementation commit `0851030d493928cc58865c7d464a4463f13caf17` and writes this directory only. It never imports the server, reads credentials, contacts PostgreSQL, or executes SQL. `SHA256SUMS` pins the manifest, exact conflicting SQL source excerpts, this document and the read-only validation queries. `sourceSnapshot` hashes exact UTF-8 Git blob bytes, independently of worktree CRLF conversion. Generated artifacts use UTF-8/LF. Regenerating from a later manifest commit therefore leaves the evidence unchanged; updating the implementation requires an explicit new pinned commit and review.

The implementation owner reports 14 focused source isolation checks PASS (8 backend checks and 6 Customer checks) and the preview Customer build PASS. Those are source/fixture checks only; they do not establish PostgreSQL execution, authenticated API behavior or hosted acceptance. No database or hosted acceptance is claimed by this manifest. The explicit server isolation configuration rejects monolithic bootstrap before Pool construction with `PREVIEW_CUSTOMER_SCHEMA_BASELINE_REQUIRED` unless an accepted baseline is marked ready. Production defaults remain unchanged.

The source initialization sequence is inventoried in `manifest.json`. The sequence calls `initializeDatabase()` before many compatibility bootstraps. It also starts module-load `runPreviewSchemaBootstrap` operations outside the awaited sequence. Existing retries preserve already committed statements and bootstrap-only uses `process.exit`; neither a deterministic completion order nor atomic initialization is established by that path.

Referral isolation does not resolve the following mandatory customer contracts:

| Object | Existing incompatible contracts | Resulting dependency |
|---|---|---|
| `user_notifications` | UUID versus BIGSERIAL IDs; later action columns absent from first definition | Later notification writers use `action_url` or `action_label`/`action_target` |
| `user_messages` | Support conversation with required `subject` versus message/title/direction shape | Communications sender omits the required `subject` |
| `support_tickets` | `ticket_number`, `category_id`, `description` versus `ticket_code`, `category`, `message` | Existing support API writers require both shapes |
| `user_subscriptions` | BIGSERIAL/`plan_id`/`ends_at` versus UUID/`plan_code`/`billing_cycle` | Existing membership and subscription paths use both shapes |
| `subscription_billing_history` | BIGSERIAL/BIGINT FK versus UUID/UUID FK | Depends on unresolved subscription identity contract |

`CREATE TABLE IF NOT EXISTS` does not reconcile these contracts. The exact source text and checksums are recorded in `conflicting-definitions.sql.txt`; those snippets must not be executed. No table contract has been selected, merged, altered or removed by this manifest. This inventory is bounded to confirmed conflicts, not a claim that all other objects have passed review.

The separately versioned `howdi_org` migrations do not provide the customer/public baseline. Migration `0036` remains prohibited, and all referral persistence is excluded. The historical ecosystem ACL bundle requires `howdi_referral_codes` and therefore cannot be applied unchanged to a referral-free cluster. The historical grant bundles are checksum references only; they are neither a complete fresh-cluster privilege list nor authorization for blanket grants.

After authoritative contracts are reconciled, owner setup must be serialized into ordered SQL, each exact executable statement must be pinned, and a protected empty baseline backup retained before execution. The setup owner is `howdi_b0_dba`; runtime is `howdi_b0_runtime` with CONNECT, schema USAGE and explicit per-object/column/sequence privileges only. No runtime schema CREATE, ownership, superuser, BYPASSRLS, replication or role-management privilege is allowed. Existing RLS and tenant/account guards must be validated, not bypassed. `validation.sql` reports structural/grant facts without returning customer records.

The Windows operator provisions only the authorized isolated PostgreSQL 16 cluster on loopback `127.0.0.1:55433`, database `howdi_b0_preview`, using the approved private directory and secure Credential Manager mechanism. Existing clusters remain untouched. Provisioning through the rejected Codex execution path is not retried by this tooling. Backend startup and Pages deployment remain dependent on an accepted schema, restricted connection and authenticated health/feed verification.
