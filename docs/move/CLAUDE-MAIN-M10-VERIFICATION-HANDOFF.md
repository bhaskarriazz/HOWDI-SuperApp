# Claude Main — M10 contrast correction: independent verification handoff

**Status: FIXED — INTEGRATION VERIFICATION PENDING.** Do not treat as closed until independently verified. Draft PR #58 (isolated, unmerged). Founder decision FD-MOVE-M10-A11Y-001: Option A only; founder accepted the implementation as delivered (27 Oct). All results below are author-run, not independently verified.

- **Commit:** `21bd42c069e25581d302f9efea37aa0691b5a718` on `claude-temp/move-m09-m10-proposals` (base: PR #56 branch `claude-temp/move-a11y-fixes`, which carries the two structural fixes — `MoveMap`, `MoveProgress`).
- **Change:** one rule in `apps/customer/src/v8/zen/move/zen-move.css`: `.zmv .zmv-teal small{color:var(--z-muted)}`. Applies to "Earned today" and "Settlement status only" on M10. No new colour/token. Options B, C, D not implemented.
- **Changed files in the commit:** `zen-move.css`; tests `move-m10-a11y.browser.mjs` (new), `move-a11y.browser.mjs` (exception removed); docs `MOVE-A11Y-FIXES.md`, `proposals/MOVE-M09-M10-FOUNDER-REVIEW.md`; evidence `docs/move/evidence/m10/`.
- **Before/after screenshots:** `docs/move/evidence/m10/M10-{before,after,before-after}-{390,768,1280,1440}.png`.

## How to verify independently
```
cd apps/customer
AXE=<path to axe-core axe.min.js> PLAYWRIGHT=<playwright index.mjs> SHOTS=<dir> node tests/move-m10-a11y.browser.mjs   # expect 24 passed
AXE=… PLAYWRIGHT=… node tests/move-a11y.browser.mjs                                                                      # expect 0 violations, 32 points
PLAYWRIGHT=… node tests/move-journeys.browser.mjs                                                                         # expect 53 passed
```
Author-run results: M10 test 24/24 (axe WCAG 2 A/AA zero violations at 390/768/1280/1440; both labels compute to `--z-muted`; teal card, number and every element's position/size identical before/after); strict a11y suite 0 violations; journeys 53/53; live-states 92/92; M09 proposal test 36/36; six unit files pass; Vite build OK.

## Kept separate — NOT part of M10 acceptance
The `move-live` M12 timing flake is documented in `docs/move/KNOWN-FLAKE-move-live.md`. It predates and is unrelated to this change.

## Still open (not M10)
- M09 Option B: **FOUNDER VISUAL APPROVAL PENDING** (static, unregistered, not in the active M09); six backend document requirements untouched; the "Safety document" label is a placeholder until Codex Main answers the question on PR #53.
- Shared-kit root causes (`ZMap` role on a container that can hold controls, `ZProgress` without a name) remain in `ZenKit.jsx` for Claude Main.
