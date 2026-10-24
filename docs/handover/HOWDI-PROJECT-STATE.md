# HOWDI project state (recovery snapshot, 24 Oct 2026)

Status: IMPLEMENTATION HOLD. Read-only recovery in progress. Nothing pushed, merged, deployed, hosted or provider-activated. All 13 security gates remain OPEN.

## Code state
- Integration branch: `integration/batch-c-candidate-20261021`, HEAD `824764f` (B1-01 fix, local commit).
- Capture base: `afb2477`. Worktree: `scratchpad/wt-int`.
- Working tree: `backend/node_modules` untracked (not part of the repo). No other uncommitted product changes.
- Only approved local commit this period: `824764f` (B1-01 targeted fix). Verified: 18/18 signup journey x3 fresh databases; 8/8 OTP re-login x3; regression test fails on afb2477 and passes on the fix; signup PostgreSQL suite 28/28.

## Screen and feature classification (register, 758 rows)
| Category | Rows |
|---|---:|
| Partially Implemented | 380 |
| Not Started | 156 |
| Pending | 133 |
| Blocked | 68 |
| On Hold | 13 |
| Completed | 8 |

Register statuses: NOT BUILT 204, IMPLEMENTED-UNVERIFIED 149, SCREEN-SPECIFIC TEST REFERENCE PRESENT 133, BLOCKED-APPROVAL 60, PREVIEW-ONLY 55, PARTIAL 47, HELD 13, BLOCKED-PROVIDER 8, not in register 89 (unregistered code).

Note: the "Completed" count is small because only items with runtime evidence are marked Completed. Many register rows are "approved by global authorisation" in the design column; that label is not visual approval (see HOWDI-FOUNDER-DECISIONS.md, decision 2).

## Unregistered code (89)
- 44 dead or test-only files.
- 45 name-only entries: 11 admin "Not in release" modules are present but flagged; 30 customer legacy names are dispositioned in `UNREGISTERED-LEGACY-30-DISPOSITION.csv` (23 legacy-only, 1 stale-missing, 6 unresolved).

## Visual state
- Visual Acceptance Ledger: 519 screens. LIVE/approved 83; PARTIAL/approved 62; PENDING founder acceptance 180; PREVIEW 74; UNAVAILABLE 120.
- The 180 pending proposals are listed in `HOWDI-APPROVED-VISUAL-INDEX.md` and remain unapproved.
- Runtime check (desktop 1440, guest Shop/Connect view): dock reads Connect · Shop · Spark (centred) · Move · Work · Learn, as decided. Cream palette (#f5f0e5) applies to `<html>` only; `<body>` and the app root render #f6f9ff. Signed-in Zen screens were not measured (evidence gap).

## Codex and external branches (preserved, not merged)
- 119 unintegrated commits on the codex branch: 118 NO_UI_TOUCH, 1 UI_CONFLICT_RISK (`30a7733`, mass snapshot, must not merge).
- 53 external bundles: preserved under `scratchpad/preserve/bundles` with SHA256SUMS. `BUNDLE-INVENTORY.csv` records 53 heads as not in the repo and also 11 heads as ancestors of integration. These two counts overlap and are not reconciled. Product content is unknown until each bundle is reviewed.

## Evidence gaps
- The 13 security gates are not enumerated by name in any repo document reviewed. Their list must come from the founder before they can be tracked or closed.
- Signed-in Zen Home and other signed-in screens were not measured for the cream/green palette.
- Six legacy keys: 4 fall back to Overview or map to live destinations; runtime rendering of the six was not checked.
- Tracker reconciliation: only 20 HIGH ID matches, with conflicting titles.
