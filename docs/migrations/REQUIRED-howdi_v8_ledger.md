# howdi_v8_ledger migration (IMPLEMENTED — backend/ledger-v8-schema.cjs)

The shared sandbox ledger (Learn, Me, Works; Preview/Test money only) had no owner: no module created it. It is now created
and upgraded by `ensureLedgerSchema(pool)`, called from the Works schema and from the V8 customer (Learn/Me) schema.

Safe for existing databases: idempotent and additive. Creates the table when absent; for an existing table of any older
shape it only `ADD COLUMN IF NOT EXISTS` (safe defaults, existing rows untouched, nothing dropped or retyped); the unique
`txn_code` index is created only when no duplicates exist (otherwise a plain index is used and the result is reported as
`skipped-duplicates` so a dirty legacy table can never block startup). Evidence: backend/tests/integration-prep-pg (fresh,
legacy, legacy-with-duplicates, re-run).

Still required before any shared environment: a founder/DBA decision on duplicate-txn clean-up in real data, a status
vocabulary, and a retention rule. Real money stays out of scope: no provider, no live wallet.
