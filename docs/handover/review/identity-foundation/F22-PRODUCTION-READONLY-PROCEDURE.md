# F22 — production-safe, read-only verification procedure (NOT EXECUTED; requires separate written authorisation)

Scope: count the users whose identity mirror copies disagree with `users.account_status`. It is verification only. It produces no writes, no DDL, no grants and no data export containing personal fields.

## 0. Authorisation gate (must all be true before anyone connects to production)
- [ ] Written founder authorisation naming this procedure, the environment, and the date window.
- [ ] A named operator and a second person who watches the session (two-person rule).
- [ ] A read-only database role exists, created by the environment owner. It must have `SELECT` only on `users`, `identity_master`, `identity_accounts`, and `CONNECT`. It must not be SUPERUSER, BYPASSRLS or owner of any table. (This procedure does not create it.)
- [ ] Connection through the approved bastion, not from a laptop, with session logging on.

## 1. Session settings (run first, every session)
```sql
SET default_transaction_read_only = on;
SET statement_timeout = '30s';
SET lock_timeout = '2s';
SET idle_in_transaction_session_timeout = '60s';
BEGIN READ ONLY;
```
Every statement below runs inside this transaction. End with `ROLLBACK;` (never `COMMIT`).

## 2. Checks (counts only; no names, no e-mail, no phone)
```sql
-- A. population
SELECT count(*) AS users_total FROM users;
-- B. authoritative status vocabulary (must be zero unexpected values)
SELECT count(*) AS null_or_blank FROM users WHERE account_status IS NULL OR TRIM(account_status) = '';
SELECT count(*) AS null_is_active FROM users WHERE is_active IS NULL;
SELECT account_status, is_active, count(*) FROM users GROUP BY 1,2 ORDER BY 3 DESC;
-- C. mirror mismatches (the F22 population)
SELECT count(*) AS master_mismatch
  FROM users u JOIN identity_master m ON m.master_id = u.master_id
 WHERE m.account_status IS DISTINCT FROM u.account_status;
SELECT count(*) AS accounts_mismatch
  FROM users u JOIN identity_accounts a ON a.user_id = u.id
 WHERE a.account_status IS DISTINCT FROM u.account_status;
-- D. mismatch breakdown by status pair (counts only)
SELECT u.account_status AS users_status, m.account_status AS master_status, a.account_status AS accounts_status, count(*)
  FROM users u
  LEFT JOIN identity_master m ON m.master_id = u.master_id
  LEFT JOIN identity_accounts a ON a.user_id = u.id
 WHERE m.account_status IS DISTINCT FROM u.account_status OR a.account_status IS DISTINCT FROM u.account_status
 GROUP BY 1,2,3 ORDER BY 4 DESC;
-- E. orphan check: mirror rows with no matching user
SELECT count(*) AS orphan_master FROM identity_master m WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.master_id = m.master_id);
SELECT count(*) AS orphan_accounts FROM identity_accounts a WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = a.user_id);
-- F. access-relevant cross-check: accounts that may act now (should equal the number of ACTIVE users with is_active = true)
SELECT count(*) AS may_act FROM users WHERE is_active IS TRUE AND UPPER(TRIM(COALESCE(account_status,''))) = 'ACTIVE';
```
Then `ROLLBACK;`.

## 3. Expected output (for the local test database these were: 499 users; 0 null/blank; 0 null is_active; master 14; accounts 14; breakdown: users SUSPENDED with mirrors ACTIVE 10; users DEACTIVATED with mirrors ACTIVE 4). Production will differ. A difference is a finding, not a failure of this procedure.

## 4. Stop conditions (stop, roll back, report)
- Any statement is refused for read-only (the session is not read-only): stop.
- `statement_timeout` or lock timeout: stop; do not retry at a higher limit without approval.
- Any unexpected account_status value (not one of the eight canonical states or a documented legacy alias): stop and report the value only.
- Any requirement to write, create, alter, or export personal fields: stop.

## 5. Evidence to retain (no personal data)
- The session start and end time, operator and witness names, the bastion session reference.
- The exact SQL run (this file, with its version hash).
- The output of §2 only (counts and the status-pair breakdown).
- The rollback confirmation.

## 6. What this procedure does NOT do
- It does not repair any mirror row. Any repair is a separate proposal (see F22-MIRROR-REMEDIATION-PROPOSAL.md), needs its own authorisation, and is executed only after a fresh read-only count.
- It does not change `users` in any way. Authorisation is decided by `users` (account-status.cjs `mayAct`).
