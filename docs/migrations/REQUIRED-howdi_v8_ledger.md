# howdi_v8_ledger migration (IMPLEMENTED — backend/ledger-v8-schema.cjs)

The shared sandbox ledger (Learn, Me, Works; Preview/Test money only) had no owner: no module created it. It is now created
and upgraded by `ensureLedgerSchema(pool)`, called from the Works (sandbox) schema only. The V8 customer preview (Learn, My HOWDI) deliberately creates NO ledger table: payments are off there and tests v8-customer-pg 02/03/04 assert the table's absence. Learn/Me code paths that write the ledger are unreachable until payments are authorised; that approval must also add the call.

Safe for existing databases: idempotent and additive. Creates the table when absent; for an existing table of any older
shape it only `ADD COLUMN IF NOT EXISTS` (safe defaults, existing rows untouched, nothing dropped or retyped); the unique
`txn_code` index is created only when no duplicates exist (otherwise a plain index is used and the result is reported as
`skipped-duplicates` so a dirty legacy table can never block startup). Evidence: backend/tests/integration-prep-pg (fresh,
legacy, legacy-with-duplicates, re-run).

Still required before any shared environment: a founder/DBA decision on duplicate-txn clean-up in real data, a status
vocabulary, and a retention rule. Real money stays out of scope: no provider, no live wallet.

## Duplicate `txn_code` handling — BLOCKED POLICY DECISION
If an existing database already holds duplicate `txn_code` rows, the migration keeps every row, skips the unique index
(result `skipped-duplicates`) and uses a plain index. Nothing is deleted, merged or settled. How to reconcile duplicates
(keep/void/annotate), who approves it, and when to add the unique index is a founder/finance decision; until then money
settlement stays disabled and historical records are untouched.
