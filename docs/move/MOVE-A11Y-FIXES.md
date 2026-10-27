# Move accessibility corrections (axe-core, WCAG 2.0/2.1 A + AA)

Isolated draft, based on PR #50 (`432bf32`). Move-owned files only; no shared kit, shell, routing or backend change. Author-run, not independently verified.

Method: `apps/customer/tests/move-a11y.browser.mjs` runs the existing move-journeys flow (same mock rides contract) with an axe scan at each of its 32 screenshot points (M01–M12, R07/R08 states, driver and rider, 390/768/1280/1440).

| Finding (before) | Where | Fix (Move-owned) |
|---|---|---|
| `color-contrast` 4.34:1 on both small labels of the M10 teal card (#0E7C86 on #E0F4F5, 12px bold) | M10 driver desk | **FIXED — INTEGRATION VERIFICATION PENDING (FD-MOVE-M10-A11Y-001, founder-approved Option A, 27 Oct; commit `21bd42c`):** both labels ("Earned today", "Settlement status only") now use the existing `--z-muted` token (≈4.97:1). No new colour or token; teal card, number, spacing, type and layout unchanged (`zen-move.css`). Evidence: `docs/move/evidence/m10/` |
| `nested-interactive`: "Change pickup" button inside the `role="img"` map | M01, M05 | New `MoveMap` in `moveCore.jsx`: the picture is its own `role="img"` element; controls are siblings. Same look (compared M01 screenshot) |
| `aria-progressbar-name`: progress bar had no name | M06 matching | New `MoveProgress` with `aria-label="Looking for a driver"` and range attributes |

After: 32 scan points, 0 violations (the strict suite no longer lists any exception). Shared-kit root causes (`ZMap` puts role="img" on a container that may hold controls; `ZProgress` cannot take a name; `.zk-teal` contrast) are in `ZenKit.jsx`/`zen-kit.css`, which Claude Main owns — not changed here. The same `ZMap`/`ZProgress` pattern is used outside Move (e.g. Civic) and may need the same fix there.

Regression (author-run): journeys 53/53, live-states 92/92, live 45/45 (two runs), six unit files pass.
