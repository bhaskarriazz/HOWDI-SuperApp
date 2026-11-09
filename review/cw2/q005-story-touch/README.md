# CW2 Q-005 Story Share touch targets

Authority: founder continuation and Issue #74 comment 6743949581. Child branch `cw2/q005-story-touch-20261109`, parent `b0000dd9950ff44f24d89d3ece8ff488f9fc63e9`.

Production changes only `html body .hsv-btn` and `html body .hsv-options button` in `apps/customer/src/components/HowdiStoriesV8.css`. Each fixed `height:38px` becomes `min-height:44px`; no typography, padding, colors or other selectors change. Verified older CSS preimage blob `ad27bd5f527ae3eff5a5f996308348952f45ed9a` matches the released source.

Actual mobile fixture imports production `HowdiStoriesV8.jsx`, its CSS and existing theme tokens. External requests (including remote fonts) are blocked, leaving the system font fallback. Synthetic Share callbacks, no backend. No full beta mounting is claimed.

Before: 24 PASS / 4 FAIL (the minimum-target assertion fails at each width/theme).
After: 32 PASS / 0 FAIL, zero page errors. Both 390px and 768px pass in light/dark themes: 8/8 checks for each width/theme. Each target measures 38px before and 44px after. Tests include actual bounding boxes for both Share buttons and the More Options Block button, no horizontal clipping or overlapping targets, keyboard Enter and touch dispatch for both Share controls, correct story callback, and unchanged computed font size/weight/family. `results.json` contains per-control widths and heights, exact CSS blobs and per-case results. Typography comparison adds four after-only checks; it does not change the seven shared before/after assertions per width/theme.

Run from repository root:

```sh
CW2_TOOLS=/workspace/work/q005-tools CW2_RESULTS=/workspace/work/story-results.json node review/cw2/q005-story-touch/browser.mjs
```

Tooling is the existing isolated React/React DOM 19.2.8, Vite 8.2.2, Playwright 1.63.0 and system Chromium. `CHROMIUM` overrides the executable; `CW2_SCREENSHOTS` optionally writes production screenshots. `browser-utils.mjs` serves source fixtures on loopback and supports exact-source overrides for before/after checks. Syntax checks and `git diff --check` pass.

This isolated older-source CSS correction is ready for selective integration. Gemini must compare current beta CSS before integration. Q-005 HOLD; Q-004 NO-GO; Q-007 HOLD; M0.1-C BLOCKED; MONEY_DISABLED=true. No App.jsx, backend, main merge, deployment or financial changes.
