# CW2 Phase 3 disposable database gate correction — 18 November 2026

Implemented the coordinator security correction on the PR99 source branch, based on `b468f223b7907b5fe0c0c953db2e95ae7add1a1f`. Verified that the gate and sandbox provisioning SQL at Main integration head `7267026e9e6cdf1e374294b3d570d3b8b673afde` were identical to that base before patching. Main owns applying this follow-up to `codex/phase-integration-20261118`; this receipt does not claim it is already integrated.

`backend/phase3-preview-gate.cjs` explicitly rejects `howdi_b0_preview` and `howdi_b0_runtime`. It accepts only `howdi_disposable_preview`, `howdi_sandbox_preview`, or the `howdi_disposable_` family with a nonempty lowercase ASCII alphanumeric/underscore suffix. Non-string, malformed and former generic `howdi_*_preview` names are rejected. The sandbox provisioning SQL now enforces the same policy before DDL. Runtime environment gates remain mandatory.

Changed source: gate; sandbox-only provisioning SQL. Updated service regressions, PostgreSQL integration fixture and browser fixture database guard to the disposable CW2 namespace; corrected the previous activation documentation. No customer UI, server.js, production schema, migration 0036 or payment-route implementation changed.

## PostgreSQL evidence

Fresh isolated Docker `postgres:16-alpine` container, bound to loopback only. Dedicated database: `howdi_disposable_cw2_gate_20261118`. Synthetic fixtures only; restricted runtime role cannot execute DDL or read the legacy sentinel. No protected HOWDI database was connected or modified.

Command (PHASE3_PG_URL supplied locally; credential omitted):

```sh
node --test --test-reporter=tap backend/tests/phase3-services.test.cjs backend/tests/phase3-http-pg.test.cjs
```

Result: **24 passed, 0 failed, 0 skipped** (9 service tests, 14 PostgreSQL/HTTP subtests and their parent). Raw output: [postgresql-tests.tap](postgresql-tests.tap).

Coverage includes protected-name denial before sandbox schema reads, SQL/runtime allowlist agreement using parameterized names, authenticated synthetic order persistence, server pricing, replay/conflict/isolation, ten concurrent identical orders producing one debit, rollback/retry, decline/insufficient balance, restricted-role permissions, live financial holds and map consent/provider error handling.

A second execution submitted the actual provisioning script to the fresh container's out-of-allowlist `postgres` database: rejected with `Approved disposable HOWDI database required`; zero sandbox tables created. Raw output: [sql-rejection.log](sql-rejection.log). Protected names were tested as values, never connection targets.

Syntax checks passed for all modified JavaScript files; `git diff --check` passed. Browser test guard was syntax checked; browser/UI suite was not rerun for this backend-only policy correction. Prior UI evidence remains in the earlier handover.

MONEY_DISABLED=true and migration 0036 HOLD remain. No deployment or Main merge performed. Gemini live configuration remains independently blocked as recorded in the earlier integration-prep receipt.
