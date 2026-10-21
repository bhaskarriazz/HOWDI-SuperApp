# BATCH 03 — Verified visual corrections (no redesign)
Branch: claude/visual-b2-responsive-20261021 · Nav: FOUNDER-NAV-FREEZE-001 untouched (header + six-pillar dock)

## Approved proof IDs / affected screens
- Section links ("Customise", "All", "Manage"): G01 and every Zen screen using `.zk-link` in Home, Learn, Spark, Roles (cobalt, 700, 13px per kit).
- `.zk-btn` base type (15px / 800) in the same modules.
- C02 (Connect post detail): empty/loading comments state wrapped one word per line at 390.

## Code scope
- `v8/zen/zen-kit.css`: `.zk .zk-link`, `.zk .zk-btn` restate the kit's own declared values at winning specificity.
- `v8/connect/connect-home-v2.css`: `.ch .ch-c > .g:only-child{grid-column:1/-1}`.
- No JSX, routes, backend, header, dock or Shop S3 changes.

## Verification criteria
1. Rebuild; render affected screens at 390/768/1280/1440; `.zk-link` computes to cobalt/700/13px.
2. C02 empty-comments text on one flowing line block at 390.
3. `howdi-nav-freeze.test.mjs`, `zen-xa-collision.test.mjs` pass; `harness/nav-freeze-check.mjs` passes.

## Deferred (not in this batch)
G03 gold focus outline (source not located), R02 greyed Edit/Undo caption, L01 hero/extra chip, G03 prices, global density difference.
