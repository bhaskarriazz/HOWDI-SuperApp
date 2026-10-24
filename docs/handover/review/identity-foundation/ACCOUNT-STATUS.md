# Canonical account-status vocabulary and compatibility mapping (P0-3)

Module: `backend/account-status.cjs`. Tests: `backend/tests/account-status.test.cjs` (V1–V7).

## Authority
`users.account_status` + `users.is_active` is the only authority for authorisation. `identity_master.account_status` and
`identity_accounts.account_status` are mirrors, kept in step by `mirrorStatus` (called from the lifecycle writes) and never read to decide access.
Organisation membership status (invited / active / suspended / ended) is a separate vocabulary and is never folded into this one.

## Canonical states (8)
ACTIVE (only state that may act), PENDING, INACTIVE, SUSPENDED, BLOCKED, DEACTIVATED, DELETION_PENDING, DELETED.
Staff may set PENDING, ACTIVE, SUSPENDED, BLOCKED, INACTIVE, DEACTIVATED, DELETED. DELETION_PENDING is entered only by the person's own deletion request.

## Fail-closed rule
`mayAct(u)` is true only when `is_active === true` AND the normalised status is ACTIVE. Blank, NULL, unknown, non-string and legacy-alias values never act.
SQL form: `sqlMayAct(alias)` / `is_active IS TRUE AND UPPER(TRIM(COALESCE(status,'')))='ACTIVE'`. All `COALESCE(...,'ACTIVE')` fail-open sites and the
rides/customer deny-lists were replaced (connect-home-k5a, customer-bridge, global-search-k5b, spark-gateway, works-v8, works-v8-support, rides-v8, server customer session).
Consequence: DEACTIVATED, DELETION_PENDING, INACTIVE, PENDING and NULL/blank status accounts were previously let through by deny-lists; none are now.

## Compatibility mapping (translation for comparison only; nothing is rewritten)
RESTRICTED→SUSPENDED, DISABLED→INACTIVE, BANNED→BLOCKED, CLOSED→DELETED, DELETE_PENDING / PENDING_DELETION→DELETION_PENDING. No alias can act.

## Existing stores
| Store | Treatment |
|---|---|
| users | unchanged data; read strictly |
| identity_master / identity_accounts | CHECK widened additively at boot (`ensureMirrorChecks`, idempotent); mirrored on lifecycle writes |
| rides / customer deny-lists | replaced by allow-list |
| org memberships | untouched, separate vocabulary |

## Mirror reconciliation query (read-only, for the founder to run when wanted)
```sql
SELECT u.id, u.account_status AS users_status, m.account_status AS master_status, a.account_status AS account_status_mirror
FROM users u LEFT JOIN identity_master m ON m.master_id=u.master_id LEFT JOIN identity_accounts a ON a.user_id=u.id
WHERE m.account_status IS DISTINCT FROM u.account_status OR a.account_status IS DISTINCT FROM u.account_status;
```
## Rollback
Code revert restores the deny-lists. The widened CHECKs stay valid for all earlier values; no data was changed.
## Founder decision
F22: confirm that accounts with NULL/blank status (if any exist in production) should be treated as non-acting; run the query above first.
