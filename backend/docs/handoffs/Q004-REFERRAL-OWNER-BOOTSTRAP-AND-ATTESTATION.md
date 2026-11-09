# Q-004 referral owner bootstrap and read-only attestation

## Scope

This isolated package moves the referral schema prerequisite out of ordinary HTTP startup. It does not change `backend/server.js`, runtime routing, payment state or the immutable R7 referral commit (`fed9ce067fd8e44be3cd1a6bdacae57f0af1ae75`).

## Migration number

The checkout contains migrations `0001` through `0035`; no `0036` file exists. The shared ledger describes School Video `0036` as provisional, not reserved. This package therefore uses `0036_referral_schema_bootstrap` as the next unused repository identifier, but it must be reconciled with the canonical integration ledger before any merge or execution.

## Owner migration

`0036_referral_schema_bootstrap.up.sql` is transactional, takes a transaction-scoped advisory lock, and sets bounded lock/statement timeouts. Fresh tables are created with exact columns, defaults, foreign keys, non-negative counter checks, the exact five-value status constraint and the required referrer/created index. Existing tables are admitted only when relation kind, required columns, types, nullability, defaults, data values, named status constraint and index are compatible. Existing rows are never rewritten. Incompatible data or schema raises and rolls back.

The down script is intentionally non-destructive: it refuses when either referral relation exists. Historical referral objects and counters require a separate retention decision before any destructive rollback.

## Serving-role contract

`backend/referral-schema-attestation.cjs` is read-only. It checks exact required columns and defaults, both relation kinds, the validated five-value status constraint, all three non-negative counter constraints, and the exact two-key btree index using PostgreSQL `int2vector` subscripts `[0]` and `[1]` (with the second key DESC). It verifies serving-role SELECT/INSERT/UPDATE/DELETE privileges, rejects TRUNCATE/TRIGGER/REFERENCES and grant options, rejects PUBLIC DML, ownership, elevated attributes and any direct/transitive `SET ROLE` path to the relation or `public` schema owner. Query errors and any failed predicate return `ready: false`; no fallback or DDL is attempted. This is a proposed contract and is not wired into the unchanged R7 startup path.

## Tests

`backend/tests/q004-referral-schema-attestation.test.cjs` runs offline with Node's built-in test runner. It checks transaction/timeouts, no row-rewrite behavior, fail-closed rollback, exact status values, catalog-subscript/index predicates, defaults, counter constraints, ACL/owner escalation predicates, read-only attestation and query-failure behavior. PostgreSQL execution, role creation and startup/listener tests are intentionally not run under this authorization.

## Required independent acceptance

1. Reconstruct the branch and verify the full commit/tree and five file hashes.
2. Review the migration against the canonical migration ledger and resolve the provisional School Video `0036` collision before merge.
3. Execute the owner migration and attestation only on an independently identified disposable PostgreSQL 16 cluster.
4. Verify fresh and matching-existing admission, incompatible schema refusal, live-row preservation, rollback, concurrent bootstrap, cold-start attestation and restricted serving-role DDL denial.
5. Keep Q-004 NO-GO until independent runtime and architecture acceptance are complete.

## DEP-010 / DEP-012 commit comparison

The exact accessible comparison is the frozen integration baseline `5f3af8c` versus the SR-01 protection commit `40074f62e968b9b4af7efbdbb5ae0b0a1031a71a`, with the current referral candidate descended from the protected line. This is a source comparison only; it is not runtime acceptance.

| Finding | Baseline (`5f3af8c`) | Protected line (`40074f6`) | Missing protection in baseline |
|---|---|---|---|
| DEP-010 stale sessions | `backend/server.js:9260-9275` queries `user_sessions` for token, `is_active` and expiry only, then returns `u.*`. It does not require `users.is_active IS TRUE`, does not require normalized `account_status='ACTIVE'`, and does not call `sr01.accountMayAct`. | `backend/server.js:9330-9351` adds both user-status predicates and the redundant `sr01.accountMayAct` check before returning the session. | A session issued before suspension/inactivation could remain accepted until session state was independently revoked; the baseline resolver itself was not fail-closed on current account state. |
| DEP-012 wallet credit | `backend/server.js:52249` authenticates the caller with `k5eRequireSelf`, then continues into arbitrary positive `amount`/credit transaction handling. A signed-in client could create a credit transaction for its own wallet. | `backend/server.js:52548-52556` keeps self-session resolution but immediately returns `403` with `sr01.CLIENT_CREDIT_CLOSED`; the former credit path is unreachable. | The baseline lacked the code-closed financial boundary. Authentication alone did not prevent client-created wallet value. |

The current R7 branch retains the protected behavior in its inherited source history; this referral package does not modify `backend/server.js`.
