# Q-004 F5-R5 Referral Schema Correction

- Base: `ea67c19214e65a2eabd2976f9b02f6b1fbb1d6d8`
- Scope: negative persisted counters, exact zero defaults, deterministic referral-status domain.
- Runtime target: disposable PostgreSQL 16, `127.0.0.1:55433`, system identifier `7705692563323162328`.

## Pre-fix reproduction

`f5-r5-pre-fix-reproduction.log` records the three R4 weaknesses before the R5 edit: a negative `total_invites` was not checked; substring `/0/` accepted `DEFAULT 10`; and a status CHECK containing the approved values could still admit `CANCELLED`.

## Correction

`backend/server.js` now:

1. Counts negative `total_invites`, `successful_referrals` and `pending_referrals` before commit and fails with `REFERRAL_SCHEMA_NEGATIVE_COUNTER_DATA`; it never rewrites those rows.
2. Accepts only syntactically exact zero defaults (zero literals with supported numeric casts), rejecting non-zero expressions such as `10` and `100`.
3. Inspects validated status CHECK constraints, transactionally removes incompatible status checks and installs the named `user_referrals_status_contract_ck` constraint for exactly `INVITED`, `REGISTERED`, `QUALIFIED`, `REWARDED`, and `EXPIRED`. Existing incompatible rows cause the transaction to fail and roll back.

All R3/R4 transaction, startup fail-closed, pool cleanup and conflict-safe invite behavior remains unchanged.

## Tests

- R5 static + R3/R4 offline tests: **10/10 PASS**.
- Fresh disposable PG16 schema runner: **9/9 PASS** (negative data preserved, non-zero default preserved, permissive status repaired, `CANCELLED` rejected with SQLSTATE 23514).
- Existing SR-02 containment suite: **143/143 PASS**.
- Existing legacy referral compatibility suite: **10/10 PASS**.
- Syntax and `git diff --check`: PASS.
- CW2-reported 159 original, 41 supplemental and 4 connection-acquisition checks are not present as runnable files in this checkout; their prior R4 evidence is preserved but not relabeled as independently rerun here.

No production/shared database, migration, payment provider or deployment was used. The disposable cluster was stopped and its temporary HBA file removed after execution.
