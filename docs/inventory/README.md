# HOWDI approved-versus-built register (23 Oct 2026)

Durable evidence, reconciled from the Visual Acceptance Ledger (519), Atlas (586), the founder's Auth/Onboarding board,
admin proofs, role journeys, the AI Task Tracker and the Git source at the time of writing. Read-only reconciliation; it
grants no approval and marks nothing COMPLETE.

- `HOWDI-INVENTORY.csv` — 669 rows: approved proof, source files, routes, status, tests, visual comparison, owner, blocker,
  next action and batch.
- `HOWDI-INVENTORY-SUMMARY.md` — counts, duplicates/collisions, discrepancies (original reconciliation counts).
- `HOWDI-COMPLETION-PLAN.md` — dependency-ordered batches 0–8 and the not-activatable list.
- `tools/` — `build.py`, then `post.py`, then `durable.py` rebuild the register.

Status rules (corrected 23 Oct after founder review):
- IMPLEMENTED-VERIFIED needs a SCREEN-SPECIFIC test reference (screen id or its own routes) in a suite, and all routes present.
  A module-level suite matched only by file name does not count: 86 Organisation rows were downgraded to IMPLEMENTED-UNVERIFIED.
- Test references were not executed for this register; suite pass/fail comes from the regression logs recorded in the tracker.
- Design approval (founder frame or global authorisation) is not implementation acceptance.

Corrected counts: VERIFIED 133 · UNVERIFIED 149 · PARTIAL 47 · PREVIEW-ONLY 55 · NOT BUILT 204 · BLOCKED-APPROVAL 60 ·
BLOCKED-PROVIDER 8 · HELD 13.
