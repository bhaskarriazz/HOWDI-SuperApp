# Legacy table `howdi_v8_account_deletions`: migration and rollback review (NOT executed)

Founder direction (24 Oct 2026): do not drop `howdi_v8_account_deletions`; prepare a separate migration and rollback review if cleanup
is required later. This document is that review. **Nothing here has been run. No migration file exists for it.**

## Current state (facts from the code)
- Created by `backend/me-v8.cjs` `ensureSchema()` (`CREATE TABLE IF NOT EXISTS`, columns: user_id PK, status, reason, requested_at,
  scheduled_for, cancelled_at). The creating code is unchanged.
- The old `/api/v8/me/deletion` handler that wrote to it was removed in `acae218`. No code path writes to or reads from it now; there was
  never an executor job for it.
- Two customer-v8 tests reference it: `01-disabled-by-default.cjs` (expects the table not to exist while the module is disabled) and
  `03-my-howdi-preview.cjs` (counts rows in the preview database).
- It is absent from the disposable test database only because the module that creates it is switched off there. Production row
  count: **unknown** (not inspected; no production access from here).
- Account deletion now uses `account_lifecycle_events` with a 30-day cancellation window; final deletion stays blocked until the
  retention matrix is approved.

## Before any cleanup (all must be answered)
1. Row count and contents in each deployed database (read-only query, by an operator).
2. Do any rows represent deletion requests a person made and that were never honoured or cancelled? Those people must be contacted or
   their requests carried over into `account_lifecycle_events`, not discarded.
3. Which retention class covers these rows (`account_profile` / `audit_trails`)? Its approved retention decides how long they are kept.
4. Owner sign-off for the migration and its rollback.

## Proposed migration (for review only)
1. **Archive, don't drop:** `ALTER TABLE howdi_v8_account_deletions RENAME TO howdi_v8_account_deletions_archived_<date>;` plus a comment
   with the approval reference. Revoke write privileges from the application role.
2. Remove the `CREATE TABLE` line from `me-v8.cjs` in the same reviewed change (otherwise the server recreates an empty table), and
   update the two tests above.
3. Carry over any unresolved requests found in step 2 above into `account_lifecycle_events` (separate, reviewed data step).
4. Final removal of the archived table only after the approved retention period, as its own approval.

## Rollback
- Step 1: `ALTER TABLE howdi_v8_account_deletions_archived_<date> RENAME TO howdi_v8_account_deletions;` and restore the privileges.
- Step 2: revert the code change (the `CREATE TABLE IF NOT EXISTS` line is idempotent, so restoring it is safe).
- Step 3: carried-over lifecycle rows are additive and tagged with the migration reference, so they can be identified and reviewed.
- No data is deleted at any step before step 4, so every step before it is fully reversible.
