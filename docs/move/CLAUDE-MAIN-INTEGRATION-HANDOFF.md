# Claude Main — Move integration handoff (review after 27 Oct 19:30 IST)

Status: all draft, unmerged, undeployed. Author-run tests only; no independent verification. No HPay/payouts.

## Dependency chain (merge order is Claude Main's decision)
1. PR #39 `78ef279` — Move screens M01–M12, R07, R08 (53 journey checks).
2. PR #41 `3f34a70` — live backend integration (45 live checks). Base: #39.
3. PR #50 `50aef28` — live-state coverage, tests/harness/evidence only. Base: #41 branch.
Work handoff is separate: PR #42 `f4c5681` (docs/work/integration/).

## How to verify
- Units: `node --test apps/customer/tests/move-*.test.mjs`
- Journeys: `node apps/customer/tests/move-journeys.browser.mjs` (53)
- Live: `MOVE_PG_URL=<pg> PLAYWRIGHT=<path> node apps/customer/tests/move-live.browser.mjs` (45) and `move-live-states.browser.mjs` (92). Both create and drop a `_preview` DB only and need `HOWDI_RIDES_PREVIEW=1` (set by the lib).

## Known flaky test (PR #41 suite, not product)
`move-live.browser.mjs` passes 45/45 on some runs, 44/45 on others; a different check fails each time (e.g. "driver desk loads…", "M12 shows no fabricated amount") because page text is read before data has loaded. Fix belongs to the suite owner: wait for content before asserting. Do not loosen the assertions.

## Open items (not mine to resolve)
- **M09 driver-document mismatch — OPEN, needs founder approval:** server requires identity, licence, registration, permit, insurance, safety; approved M09 offers four uploads + bank "Not available yet". New applicants cannot submit from the UI. No UI invented.
- **M07 Send items stays Preview:** no `/api/v8/deliveries*` backend; "Book" makes no API call.
- No driver late/no-show UI, driver-side support screen, trip-history screen ID, live location/ETA/SOS. RID-008 Ratings has no approved proof.
- Enabling `zenMove` in the v8 shell, routing and notifications: Claude Main.
- Gates not mine: B5, G1/G2, sharingGrants limits, event-schema parity, CW2.
