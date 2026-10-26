# Organisation OS Slice 0 — rollback scope (corrected)

This corrects the rollback description in the PR #18 evidence package. The earlier wording ("down 0003 → 0001 restores
the exact pre-migration catalog") overstated what the down migrations do. The applied migration SQL is unchanged; this
document and the runner's usage text (`backend/scripts/migrate.cjs`) carry the correction.

## What `migrate.cjs down --to 0000 --confirm-destroy-preview` removes

- The six Organisation OS tables in schema `howdi_org`, **including all their data**.
- Row-level security policies, the `ctx_*` functions and the immutability/bundle-kind triggers (0002).
- The runtime role's table and sequence grants from 0002.
- The seed rows from 0003 (capabilities and store role bundles).
- The ledger rows for versions 0001–0003.

## What it leaves in place

- The `howdi_org` schema itself (created by the DBA bootstrap, owned by `howdi_org_owner`).
- The runner's ledger table `howdi_org.howdi_org_schema_migrations`.
- The three database roles `howdi_org_owner`, `howdi_migrator`, `howdi_app`.
- The bootstrap's schema-level grants (USAGE for `howdi_app` and `howdi_migrator`).

Removing those is a separate, manual database-administrator step and is only ever done on a `_preview` database.

## What the tests prove (and do not)

- **R1** compares the contents of schema `howdi_org` before migrations (bootstrap + empty ledger) and after a full down.
  It now also asserts that the schema, the ledger and the roles remain and that nothing else is left in the schema. It
  does not compare the whole database catalog.
- **R2** re-applies the migrations after a down.
- **R3** is a backup/restore drill of schema `howdi_org` on a disposable database. `pg_restore --no-owner --no-privileges`
  does not restore ownership or grants, so the drill re-applies them by hand (schema and object ownership to
  `howdi_org_owner`, schema USAGE, then the GRANT/REVOKE statements of 0002). Any real restore procedure must include the
  same steps.

## Real environments

A down migration is **never** run against real organisation data. The runner refuses any database whose name does not
end in `_preview`. Rollback in any real environment means restoring from backup (with the ownership and grant steps
above) or shipping a forward-fix migration, each under a separately approved change.
