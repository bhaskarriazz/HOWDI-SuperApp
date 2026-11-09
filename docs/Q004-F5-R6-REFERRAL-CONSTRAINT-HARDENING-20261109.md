# Q-004 F5-R6 Referral Constraint Hardening

- Exact R5 custody verified: `40dc6a03109bf4d9b37021231fdfd94f131e0d9d`.
- R5 parent: `ea67c19214e65a2eabd2976f9b02f6b1fbb1d6d8`.
- R6 scope: only referral status-domain validation and its focused tests/logs.

## Correction

`isExactStatusConstraint` now rejects boolean wideners and alternate logic before accepting a canonical constraint. `OR TRUE`, `AND TRUE`, NULL allowances, `NOT`, alternate operators and `LIKE` are incompatible. The transaction drops incompatible status checks and installs the exact five-value `user_referrals_status_contract_ck`; existing invalid rows cause rollback rather than data rewriting.

## Runtime evidence

- R6 adversarial PG16 runner: **9/9 PASS**. It used the canonical-name `CHECK ((status IN (...) OR TRUE))`, verified startup repair, then verified `CANCELLED` fails with SQLSTATE `23514`.
- SR-02 containment: **143/143 PASS**.
- Legacy referral compatibility: **10/10 PASS**.
- Offline R3/R4/R5/R6 checks: **11/11 PASS**.
- Syntax and `git diff --check`: PASS.

The isolated PG16 cluster was stopped after testing. No production/shared database, migration, provider call or deployment was used. Original R5 behavior for negative counters, non-zero defaults, rollback, pool acquisition and concurrent invitations remains covered by the retained suites.
