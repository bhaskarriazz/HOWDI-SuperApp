# Work — independent verification guide (for CW2 / any reviewer)

Everything below runs on a **disposable** PostgreSQL (database names end `_preview`, created and dropped by the test) with fictional data. No production data, no hosting, no deployment.
Requires Node 22, `vite`, Playwright (`PLAYWRIGHT=<path to playwright/index.mjs>`), PostgreSQL 16 and a backend directory that has `server.js` plus `node_modules`.

```bash
# 1. a throw-away Postgres on port 54330
initdb -D /tmp/pgx --auth=trust -U postgres && pg_ctl -D /tmp/pgx -o '-p 54330 -k /tmp' -l /tmp/pgx.log start

# 2. unit tests (no database)
cd apps/customer
node --test tests/zen-work.logic.test.mjs tests/zen-work-draft.test.mjs

# 3. choose the backend under test (see WORK-BACKEND-INTEGRATION-HANDOFF.md):
#    a) PR #3 backend + the 5-file overlay in works-backend-overlay.patch  (expected 50/50 and 94/94)
#    b) PR #3 backend unmodified                                           (expected failures: worker desk 500)
export WORK_BACKEND_DIR=/path/to/backend
export WORK_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres
export PLAYWRIGHT=/path/to/playwright/index.mjs

# 4. real-backend browser suites (each builds the Work-only harness, starts the real server, drives Chromium)
SHOTS=/tmp/shots-a node tests/work-live.browser.mjs            # booking journey, 50 checks
SHOTS=/tmp/shots-b node tests/work-live-journeys.browser.mjs   # decline, expiry, reschedule, chat, dispute, application, Teach, widths: 94 checks
```

Harness: `tests/work-harness/` mounts the real `ZenWork` module only (no `App.jsx`, shell or dock). `?as=<name>&token=<session token>` selects who is signed in; `#zen=<ID>` opens a screen; `?entry=<ID>&code=BKG-…` opens a screen with a booking code, as the shell does when a notice or list row is tapped. Shared setup is `tests/work-live.lib.mjs`.

## What each suite proves (every assertion reads the database or the real API; screens are driven with real clicks)
| Protection | Where |
|---|---|
| Role separation: customer cannot accept/decline (403); outsider gets 404; anonymous 401; only the worker can accept/decline a reschedule; customer cannot accept their own; outsider cannot touch it | work-live, journeys §1 §3 |
| Consent + address privacy: worker offer has no address/phone; address appears only after consent; API payload for the worker has no address before consent | work-live |
| Job PIN: customer-only display; wrong PIN refused and job not started; right PIN starts the job | work-live |
| Idempotency: double-click creates one booking; same key twice returns `replayed:true` | work-live |
| Cancellation: CANCELLED, removed from offers | work-live |
| Decline / expiry: DECLINED with reason; request lapses after 30 min → EXPIRED; accept refused afterwards; slot freed | journeys §1 §2 |
| Reschedule: time changes only on worker accept; history rows cannot be rewritten (DB guard); decline, withdraw, same-time, too-late, per-booking limit, number-in-reason refused | journeys §3 |
| Chat: closed before consent; outsider 404; both sides see messages; empty message refused | journeys §4 |
| Dispute: stored with reason/details; DISPUTED; customer cannot confirm; worker/outsider cannot raise one | journeys §5 |
| Application: incomplete refused; real file uploads; submitted and locked; no ID photo data in any payload; no worker access before approval | journeys §6 |
| Founder restrictions: pay-after-job only, payout button disabled, sandbox wallet labelled "Test … not payable", quote / photo / Workplace labelled Preview | work-live, journeys |
| Widths 390/768/1280/1440: no horizontal overflow, no page errors on W01, W03, W10, W12 (work-live) and W06, W08, W11, W09 (journeys) | both |

## Known limits (do not read the green numbers as more than this)
Disposable database, fictional data, single worker, one machine. Not covered: 5xx recovery, offer expiry through the UI timer, saved/blocked workers, hourly pricing (no backend), teacher with courses (T02–T04 live), admin approval of an application, notification list (needs shared shell patch), HPay/payouts (disabled by founder rule). This is the author's own run, not independent verification.
