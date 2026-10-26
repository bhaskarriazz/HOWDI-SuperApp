# MOVE M1–M3 — live-state coverage (Issue #48) — HANDOFF TO CLAUDE MAIN

Draft, isolated, not integrated. Base: PR #41 (`claude-temp/move-live-integration`, `3f34a70`). No HPay, payouts, deploy or merge. No change to `App.jsx`, `server.js`, routing, notifications, Admin, Learn, Spark or Codex backend files.

## Inventory result
Every founder-approved Move ID is already built and tested (PR #39 / #41): M01–M12, R07 No Driver, R08 Receipt (atlas tab `12 Screen Atlas Review`, ledger rows `ZEN-V2-GALLERY-20261012`, `AMENDMENT-REVIEW-20261012`, `FOUNDER-BULK-VISUAL-20261022`). RID-008 Ratings has no approved proof and is NOT built. No new screen was invented. This batch adds **real-backend state coverage and 4-width evidence** for the existing screens.

## What this PR adds (tests + harness only, no product source change)
- `apps/customer/tests/move-live.lib.mjs` — shared disposable-Postgres + real `backend/server.js` (`HOWDI_RIDES_PREVIEW=1`) setup.
- `apps/customer/tests/move-live-states.browser.mjs` — 92 checks: R07 (retry countdown, Try Cab, schedule, cancel, expired), driver decline → offer moves to next driver, privacy sweep of every driver/rider payload before consent, rider cancel after accept, support case from M06 and R08 (real `howdi_ride_cases` rows), receipt download, application states (new/draft/submitted/rejected/info-requested), suspended and expired-licence drivers refused, M07 stays Preview (no API call), 4-width overflow/page-error checks.
- `tests/move-harness/main.jsx` — `?entry=<ID>&code=` and response log (harness only).
- Screens at 390/768/1280/1440: `docs/move/evidence/states/` (M03, M04, M05, M06, M09, M11, R07, R08 + state shots). Results: `docs/move/evidence/move-live-states.RESULT.txt`.

## Test results (author-run; not independently verified)
move-live-states 92/92; move-journeys 53/53; unit tests 9/9 pass; Vite build OK. `move-live` (PR #41 suite, untouched) is 45/45 on some runs and 44/45 on others with a different timing-dependent check failing each time (desk text read before data loads) — a pre-existing race in that test, not a product failure; needs a wait-for-content fix by its owner.

## Missing API / approval contracts (reported, not worked around)
1. **Driver documents**: server requires 6 docs (identity, licence, registration, permit, insurance, safety); approved M09 offers 4 uploads (+ bank "Not available yet"). A new applicant cannot submit from the UI; the server message is shown. Needs founder decision on permit/safety upload visuals. Test documents this as `GAP`.
2. `/api/v8/deliveries*` has no backend → M07 Send items stays Preview.
3. No driver UI for late / no-show (no approved visual); no approved driver-side support screen; no trip-history list screen ID.
4. No live location, ETA, SOS dispatch or trusted-contact sharing — screens make none of these claims.
5. HPay `pay` and payouts are off; M02 "HPay Test" chip is labelled Preview and moves no money.
6. Enabling `zenMove` in the v8 shell is Claude Main's decision.
7. Suspended driver tokens receive 401 (not 403) on accept — refused either way.

## Claude Main handoff
Review after 27 Oct 19:30 IST. Run: `MOVE_PG_URL=<postgres> PLAYWRIGHT=<path> node apps/customer/tests/move-live-states.browser.mjs` (creates/drops a `_preview` DB only). Merge order: PR #39 → #41 → this PR.
