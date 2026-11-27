# R3 V4 Founder Follow-up — integrated completion correction

**Branch:** `cw2/r3-role-ui-v4-20261126`  
**Base:** `8c2dcc1e8a701e482842b54298ceee63270191ee`  
**Scope:** remove the floating completion panel; after a real successful persona response, end onboarding and reveal the actual HOWDI Home workspace. No Home or shared-navigation source was changed in this follow-up.

## Source changes

- `apps/customer/src/App.jsx`: remove the overlay state/import/mount.
- `apps/customer/src/components/HowdiAuthPortal.jsx`: remove overlay component and its prop bridge; successful completion clears the role draft and invokes the existing host continuation.
- `apps/customer/src/components/HowdiOnboardingV2.jsx`: remove the unused completion overlay and role-to-next-screen copy.
- `apps/customer/src/components/native-role-ui-v4.css`: remove styles used only by the deleted overlay.
- `apps/customer/tests/native-role-ui-v4.browser.mjs`: assert real Home continuation, no floating overlay or role approval claim, styled initial/refresh paint, and current dock geometry.

R3 Phase 1 draft ownership, encryption, role-switch clearing, account/session boundaries, stale-response protection, Kisan/Organisation destinations and keyboard/form accessibility remain in place.

## Verification already run

- Role draft unit tests: **5/5 passed** (`node --test apps/customer/tests/native-role-draft.test.mjs`).
- Mounted React onboarding browser matrix: **8 view/theme cases × 17 checks = 136 passed**, 0 failed; an additional mismatched-2xx confirmation guard passed.
- Privacy/browser regression: **4 viewport cases × 9 checks = 36 passed**.
- Customer production build: **passed** (Vite 8.2.2, 450 modules). Vite reported the existing large main-chunk warning.
- All browser/backend interactions used intercepted synthetic HTTP fixtures. This is local UI evidence, not authenticated backend acceptance.
- `git diff --check`: passed after removing an extra blank EOF line.

## Evidence

- `browser-results.json` and `privacy/browser-results.json` contain exact case results.
- `walkthroughs/` contains continuous mobile/tablet/desktop Light and Dark browser recordings.
- PNGs contain role selection, teacher details, actual Home continuation, styled first paint/refresh, approved shell/Identity Card comparison, and account-boundary states.
- Test pages use synthetic accounts only; no credentials or real user records are included.

## Home visual audit scope separation

The separate Home provenance gallery is at `/workspace/scratch/howdi-home-provenance-20261127/index.html`. Home source findings and screenshots are intentionally not included in this R3 onboarding correction commit.
