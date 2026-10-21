# Future migration requirement: `howdi_v8_ledger`

Commit f4fbe1c added `CREATE TABLE IF NOT EXISTS howdi_v8_ledger` (+ `howdi_v8_ledger_user_idx`) to
`backend/works-v8-support.cjs` `ensureSchema()` so `GET /api/v8/works/worker/me` stops returning 500.
No other module in this repository creates that table, although Learn, Me and Works write to it.
Required before any shared environment: a reviewed, versioned migration owning this table (columns, constraints,
status values, ownership across Learn/Me/Works), replacing the inline `ensureSchema` DDL. Sandbox/preview only today;
no live money. Not reviewed further in the Move batch (founder instruction).
