# Site Studio visual delta evidence — 2026-12-01

Synthetic fixture screenshots from the production React WEB003 and WEB008 screens. Every capture carries the in-image label `SYNTHETIC API FIXTURE · NOT AUTHENTICATED ACCEPTANCE`; no real account or authenticated service was used.

The comparison baseline is the previously published source at `3d3ab311b9eec93012507535a1149a6d36609801`, under `docs/evidence/issue-174-unified-studio-20261130/screenshots/`. Compare the matching `web003-{mobile,desktop}-{light,dark}.png` and `web008-{mobile,desktop}-{light,dark}.png` names between the baseline and this folder.

## Captures

- `web003-*.png`: top-of-gallery comparison views at 390×920 and 1280×920, in Light and Dark.
- `web003-all-*.png`: extended-height gallery captures showing all 15 starter templates, at 390×3000 and 1280×2100, in Light and Dark.
- `web008-*.png`: WEB008 editor comparison views at 390×920 and 1280×920, in Light and Dark.
- `web008-canvas-mobile-*.png`: mobile canvas/preview view after scrolling below the compact editing controls.

## Verification receipts

- `visual-browser-results.json`: 15 focused browser assertions passed, including 15 gallery cards, 9 exact Product Studio mappings, five dedicated canonical previews, one explicit generic fallback, selected Light/Dark appearance, responsive layout, no API writes, and no browser/API errors.
- `overwrite-protection-browser-results.json`: 19 focused synthetic checks passed for one-draft overwrite confirmation, cancel/keep behavior, unsaved-change guard, and the updated WEB003 card selector.
- Pure helper tests: 2/2 passed.
- Customer Vite production build: passed; Vite emitted its existing large-chunk advisory.

The visual change is limited to Site Studio WEB003/WEB008. No backend integration, publishing, domain setup, checkout, or payment action was exercised.
