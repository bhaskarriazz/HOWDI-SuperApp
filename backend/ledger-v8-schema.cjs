'use strict';
// howdi_v8_ledger — shared sandbox ledger written by Learn, Me and Works (Preview/Test money only; no live provider).
// Migration contract (safe for EXISTING databases, idempotent, additive, never destructive):
//   1. CREATE TABLE IF NOT EXISTS with the full column set (fresh databases).
//   2. For a table that already exists (any older shape): ADD COLUMN IF NOT EXISTS for every column the code reads or
//      writes. New NOT NULL columns get safe defaults, so existing rows stay valid. No column is dropped or retyped,
//      no row is rewritten beyond those defaults.
//   3. The UNIQUE(txn_code) index is created only when the existing data has no duplicate txn_code values; otherwise it is
//      skipped (reported, never fatal) and a plain index is used, so a dirty legacy table can never block startup.
//   4. A per-user lookup index.
// Returns { created, addedColumns:[], uniqueIndex: 'created'|'exists'|'skipped-duplicates' } for logging/tests.
const COLUMNS = [
  ['txn_code', 'VARCHAR(40)'],
  ['user_id', 'BIGINT'],
  ['direction', "VARCHAR(8) NOT NULL DEFAULT 'CREDIT'"],
  ['amount', 'NUMERIC(14,2) NOT NULL DEFAULT 0'],
  ['kind', "VARCHAR(32) NOT NULL DEFAULT 'UNKNOWN'"],
  ['counterparty_user_id', 'BIGINT'],
  ['reference', 'VARCHAR(80)'],
  ['note', 'VARCHAR(300)'],
  ['status', "VARCHAR(12) NOT NULL DEFAULT 'COMPLETED'"],
  ['created_at', 'TIMESTAMPTZ NOT NULL DEFAULT NOW()'],
];
async function ensureLedgerSchema(pool) {
  const existed = (await pool.query(`SELECT to_regclass('public.howdi_v8_ledger') AS t`)).rows[0].t !== null;
  await pool.query(`CREATE TABLE IF NOT EXISTS howdi_v8_ledger(id BIGSERIAL PRIMARY KEY, txn_code VARCHAR(40) NOT NULL, user_id BIGINT NOT NULL, direction VARCHAR(8) NOT NULL, amount NUMERIC(14,2) NOT NULL, kind VARCHAR(32) NOT NULL, counterparty_user_id BIGINT, reference VARCHAR(80), note VARCHAR(300), status VARCHAR(12) NOT NULL DEFAULT 'COMPLETED', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const have = new Set((await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='howdi_v8_ledger'`)).rows.map((r) => r.column_name));
  const addedColumns = [];
  for (const [name, ddl] of COLUMNS) if (!have.has(name)) { await pool.query(`ALTER TABLE howdi_v8_ledger ADD COLUMN IF NOT EXISTS ${name} ${ddl}`); addedColumns.push(name); }
  let uniqueIndex = 'exists';
  const idx = (await pool.query(`SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='howdi_v8_ledger_txn_code_uq'`)).rows.length;
  if (!idx) {
    const dup = (await pool.query(`SELECT 1 FROM howdi_v8_ledger WHERE txn_code IS NOT NULL GROUP BY txn_code HAVING COUNT(*)>1 LIMIT 1`)).rows.length;
    if (dup) { uniqueIndex = 'skipped-duplicates'; await pool.query(`CREATE INDEX IF NOT EXISTS howdi_v8_ledger_txn_code_idx ON howdi_v8_ledger(txn_code)`); }
    else { await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_v8_ledger_txn_code_uq ON howdi_v8_ledger(txn_code)`); uniqueIndex = 'created'; }
  }
  await pool.query(`CREATE INDEX IF NOT EXISTS howdi_v8_ledger_user_idx ON howdi_v8_ledger(user_id, created_at DESC)`);
  return { created: !existed, addedColumns, uniqueIndex };
}
module.exports = { ensureLedgerSchema, COLUMNS };
