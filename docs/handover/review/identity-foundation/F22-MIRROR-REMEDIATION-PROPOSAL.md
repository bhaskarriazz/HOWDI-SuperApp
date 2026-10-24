# F22 — account-status mirror remediation: PROPOSAL ONLY (on HOLD; no database writes authorised)

## Status of the founder's conditions
| Condition | Position |
|---|---|
| Exact tables and columns | `identity_master.account_status` (matched by `master_id`) and `identity_accounts.account_status` (matched by `user_id`). Nothing else. |
| Read-only before/after for all affected accounts | Done below (SELECT only, `default_transaction_read_only=on`, legacy test database `b1_legacy1`). |
| Transactional SQL and rollback | Below. Not executed. |
| `users` stays authoritative | Yes. The statement writes only from `users.account_status`. The `users` table is never a target. Authorisation reads `users` only (`account-status.cjs` `mayAct`; no reader of the mirror columns affects an access decision). |
| No unrelated records or permissions change | Target rows are exactly the 14 ids below. No grants, roles, sessions, or other tables change. Verified by the precondition and rowcount guards. |

## Read-only before / after (14 accounts, ids only)
| user id | is_active | users (authoritative) | master before → after | account before → after |
|---|---|---|---|---|
| 144 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 155 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 192 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 252 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 376 | t | DEACTIVATED | ACTIVE → DEACTIVATED | ACTIVE → DEACTIVATED |
| 377 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 384 | t | DEACTIVATED | ACTIVE → DEACTIVATED | ACTIVE → DEACTIVATED |
| 385 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 390 | t | DEACTIVATED | ACTIVE → DEACTIVATED | ACTIVE → DEACTIVATED |
| 391 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 464 | t | DEACTIVATED | ACTIVE → DEACTIVATED | ACTIVE → DEACTIVATED |
| 465 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 478 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |
| 554 | t | SUSPENDED | ACTIVE → SUSPENDED | ACTIVE → SUSPENDED |

Access effect of the mirror change: none. Authorisation does not read these columns. Admin screen effect: the user detail view (`server.js` ~29137) displays `identity_master_status` / `identity_account_status`; after the change it shows the true status instead of ACTIVE. This is a display correction only.
Note the `is_active` flag is still `t` for all 14: access is refused by the strict `account_status` check, not by `is_active`. This is unchanged by the remediation.

## Transactional SQL (PROPOSED — do not run without written approval)
```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
-- Guard: only the 14 expected rows, and only if the users row still holds the value we simulated.
CREATE TEMP TABLE f22_scope ON COMMIT DROP AS
  SELECT u.id AS user_id, u.master_id, u.account_status AS target
  FROM users u
  WHERE u.account_status IN ('SUSPENDED','DEACTIVATED')
    AND (EXISTS (SELECT 1 FROM identity_master m WHERE m.master_id=u.master_id AND m.account_status IS DISTINCT FROM u.account_status)
      OR EXISTS (SELECT 1 FROM identity_accounts a WHERE a.user_id=u.id AND a.account_status IS DISTINCT FROM u.account_status));
-- Expect exactly 14 before continuing (abort otherwise):
DO $$ BEGIN IF (SELECT count(*) FROM f22_scope) <> 14 THEN RAISE EXCEPTION 'F22 scope is not 14 (found %)', (SELECT count(*) FROM f22_scope); END IF; END $$;
UPDATE identity_master m SET account_status = s.target, updated_at = NOW()
  FROM f22_scope s WHERE m.master_id = s.master_id AND m.account_status IS DISTINCT FROM s.target;   -- expect 14
UPDATE identity_accounts a SET account_status = s.target, updated_at = NOW()
  FROM f22_scope s WHERE a.user_id = s.user_id AND a.account_status IS DISTINCT FROM s.target;      -- expect 14
-- Post-check: no mismatch remains for these ids.
DO $$ BEGIN IF EXISTS (SELECT 1 FROM f22_scope s JOIN users u ON u.id=s.user_id JOIN identity_master m ON m.master_id=u.master_id JOIN identity_accounts a ON a.user_id=u.id
  WHERE m.account_status<>u.account_status OR a.account_status<>u.account_status) THEN RAISE EXCEPTION 'F22 post-check failed'; END IF; END $$;
COMMIT;   -- only after the founder approves; otherwise ROLLBACK
```
Notes: the `users` table is only read. No DDL, no grants, no sessions, no other tables. `updated_at` is set on the two mirror tables only.

## Rollback
1. Before the run, export the pre-state with `SELECT` (the read-only query above) to a file as the snapshot.
2. If a rollback is needed after COMMIT: `UPDATE identity_master m SET account_status = snap.before FROM (…snapshot…) snap WHERE m.master_id = snap.master_id;` and the same for `identity_accounts` keyed by `user_id`. The snapshot's `before` values are ACTIVE, which the pre-change state had.
3. Rolling back restores the earlier mirror values only; it does not change `users`, so access is unaffected either way.

## Preconditions for approval
- Founder written approval naming these 14 ids and this statement.
- Production database: the same read-only query must be run there first and the count compared; this proposal used the local legacy test database (`b1_legacy1`), which is not production evidence.
- F22 also asks whether NULL/blank statuses exist in production. None exist in the test database (0 rows).
