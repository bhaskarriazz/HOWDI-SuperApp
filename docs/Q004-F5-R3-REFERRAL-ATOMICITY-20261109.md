# Q-004 F5-R3 Referral Atomicity Handoff

Status: isolated implementation complete; independent review pending. Q-004 remains NO-GO.

## Source

- Branch: `codex/q004-f5-r3-referral-atomicity`
- Ancestry base: `4079595b3a3be2abbfa211414aef11bae9db8628`
- Immediate parent: `bcd443924ade7ea3c862bb2e095bc458ea5200f1`
- New commit: recorded in the final handoff receipt
- Changed source/test files:
  - `backend/server.js`
  - `backend/tests/sr02-pg/run.cjs`
  - `backend/tests/q004-f5-r3-referral-contract.test.cjs`
  - `backend/tests/q004-f5-r3-referral-legacy-pg/run.cjs`

## Corrections

1. Referral bootstrap now checks the existing `public.user_referral_profiles` and
   `public.user_referrals` shapes before HTTP is opened. Missing `pending_referrals`,
   `total_rewards` and `status` fields are added. A non-integer legacy
   `pending_referrals` column is converted only when every value is blank or a
   non-negative decimal string; invalid values fail the mandatory bootstrap path.
   Existing defaults are dropped before type conversion and restored afterward.
2. Both invite routes use one acquired PostgreSQL client, `BEGIN`, row locking,
   insert/update, `COMMIT`, rollback on every failure and exactly-once release.
   Failed writes return generic 503 responses and bounded fixed-stage diagnostics;
   raw SQL/error messages are not returned.
3. Referral compatibility failures are rethrown from the legacy initializer so an
   incompatible referral schema cannot continue into the HTTP listener.

## Evidence

Disposable PostgreSQL 16 only:

- Host `127.0.0.1`, port `55433`
- Data directory `C:\Users\Temp\AppData\Local\Temp\howdi-b0-pg16-0f321db5c71e49ca8ce1cc17a7bf20f6`
- System identifier `7705692563323162328`
- Synthetic role `howdi_b0_dba`
- No production/shared database was used; cluster stopped after each run.

Results:

- `node --test backend/tests/q004-f5-r3-referral-contract.test.cjs` — 3/3 PASS.
- `node --check backend/server.js` — PASS.
- `node --check backend/tests/sr02-pg/run.cjs` — PASS.
- `node --check backend/tests/q004-f5-r3-referral-legacy-pg/run.cjs` — PASS.
- `git diff --check` — PASS.
- `backend/tests/sr02-pg/run.cjs` — **143/143 PASS**. Includes fresh-schema invite,
  four concurrent invites with exact counters, injected profile-update failure,
  generic 503 and no inserted referral after rollback.
- `backend/tests/q004-f5-r3-referral-legacy-pg/run.cjs` — **10/10 PASS**. Includes
  legacy text-to-integer conversion, missing `status` restoration, successful invite,
  exact counters and invalid legacy value startup rejection.

Raw logs are supplied alongside this report as `f5-r3-sr02-final.log` and
`f5-r3-legacy.log`.

## Not run / remaining gates

- No production/shared PostgreSQL, migration, backend deployment or payment/provider
  call was performed.
- The owner-managed identity/bootstrap and restricted-serving grant architecture is
  unchanged and remains a separate acceptance gate.
- Authenticated HTTP acceptance beyond the disposable runners remains pending
  independent review.
