# HOWDI onboarding interaction corrections — CW2 handoff

**Status:** Implemented and locally verified in the mounted Customer React application. Authenticated/backend acceptance remains blocked.

## Source lineage

- Branch: `cw2/mobile-tablet-onboarding-20261124`
- Requested baseline: `ddd469454400a1704e9113873bee3434894cc9a9`, parent/checkpoint `aa30ca8f6ea513106825df169d493ed529eec572`.
- Current branch began at local source commit `8c5e9bf8118ea70ba2b3638255b476d820baa95a`.
- The supplied `ddd4694…` correction and Auth V3 SHA `70cedf888e9fe096f34c77008e317be2896181be` were not resolvable from the GitHub remote during the baseline check. Their source is represented in the local parent history. Gemini should reconcile these refs before integration.
- Final isolated commit SHA is provided in the CW2 handoff message. No push, merge or deployment was performed.

## Changed source and test files

1. `apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx`
2. `apps/customer/src/v8/founder-flow/FounderOnboardingHome.css`
3. `apps/customer/src/v8/founder-flow/FounderDesktopShell.jsx`
4. `apps/customer/src/v8/founder-flow/FounderDesktopHome.jsx`
5. `apps/customer/tests/founder-auth-flow-source.test.mjs`

The desktop source changes only add the specifically requested Spark welcome control, companion states, official identity label and accurate pillar descriptions. No host router, shared service or Auth V3 API was changed. The source test was updated to reject the stale inaccurate descriptions rather than require them.

## Implemented corrections

- Preserved the approved sky/meadow, HOWDI ribbon, purple/teal companion, frosted cards, six pillars and existing signup/login layout.
- Standardized the official identity as **HOWDI — One Identity, Many Opportunities** and replaced outdated pillar copy across onboarding and Home. Move describes mobility, rides, transport and parcel journeys.
- All six welcome and personalization pillar controls now update a `role=status` / `aria-live` announcement, an emoji reaction and a companion expression.
- Added the requested “Ask Spark about HOWDI…” entry and send button to the bottom of the welcome card. The local guide can suggest a canonical pillar destination and calls the existing `onOpenNative` host route only after the user chooses Open. It does not send text to an AI service or take account, purchase, booking or other consequential actions. Unmatched queries say that live AI was not contacted and offer the existing Spark route. Empty input has an accessible error; a short local-resolution state is announced.
- Companion states now cover idle, greeting, focus, typing, privacy, send, thinking, success, error and each pillar. Password privacy is driven only by focus/blur; the animation code never checks password contents. Reduced motion disables animation while retaining the static pose.
- Spark submission keeps keyboard focus during the local loading/result state. TV-style keyboard focus can reach the text entry and suggested route action.
- Auth V3 callbacks, session handling, native Home handoff, signup validation, account boundaries and provider availability notices were preserved.

## Evidence

- `screenshots/corrections/`: mounted-app screenshots for splash, welcome, Spark suggestion, signup and login across 360×800, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×800, 1440×900 and 1920×1080. Includes light/dark views and 390×520 keyboard-reduced view.
- `recordings/companion-pillars-spark-phone-390x844.webm`: phone greeting, six pillar reactions, Spark typing and guided suggestion.
- `recordings/companion-pillars-tablet-820x1180.webm`: tablet pillar and Spark interactions.
- `recordings/privacy-keyboard-fit-phone-390x844.webm`: signup typing, focus and privacy pose. The clip uses sample text only and does not submit the form.
- `recordings/spark-remote-focus-tv-1920x1080.webm`: TV-sized keyboard navigation to Spark, text entry and the existing host route action.
- `verify-corrections.mjs` and `correction-results.json`: repeatable responsive/interaction checks and exact pass/fail output.
- `record-corrections-walkthrough.mjs` and `correction-recording-results.json`: repeatable recording script and clip inventory.
- `verify-responsive.mjs` and `responsive-results.json`: the retained baseline regression run, **110 passed, 0 failed** across mobile/tablet plus landscape viewports.
- Earlier baseline screenshots, reference frames and clips remain under `screenshots/`, `reference/` and the original `recordings/` files.

## Verification

- Customer production build: passed, 429 modules transformed. Vite reports existing large CSS/JS bundle warnings (about 1.61 MB CSS and 2.30 MB main JS).
- Focused Auth V3, onboarding-source, Story and Vibe Node suites: **20 passed, 0 failed** with `node --test apps/customer/tests/founder-auth-flow-source.test.mjs apps/customer/tests/founder-auth-api.test.mjs apps/customer/tests/founder-story-workflow-source.test.mjs apps/customer/tests/founder-vibe-comments-source.test.mjs`.
- `correction-results.json`: **297 passed, 0 failed, 74 screenshots** across the nine requested viewports, with checks for light/dark screens, splash, welcome, all pillar reactions, Spark loading/error/suggestions, signup/login, focus, touch targets, keyboard-reduced layout, reduced motion and TV-style keyboard routing.
- Browser checks used local Vite/Chromium with no valid user session. They did not establish authenticated signup/login, OAuth completion or backend acceptance.

## Dependencies and limits

- Live Spark AI is not connected by this correction. The onboarding guide intentionally provides local destination suggestions only. To use authenticated Spark responses, Gemini/Codex must supply an approved Spark controller/service prop that returns a response and supported destination; do not infer AI availability from this local guide.
- Authenticated signup/login, preferences persistence, personalization saves, HOWDI Pass and Home with a real account still require an approved test account and backend environment.
- The TV route recording confirms the existing `onOpenNative` handoff was invoked. After the host mounted, the local app logged `HOWDI MOST PURCHASED ERROR: Failed to fetch` from `apps/customer/src/App.jsx`; Gemini/Codex should recheck the destination with the backend available. This does not count as authenticated route acceptance.
- Phone keyboard behavior was represented by reducing the browser viewport; physical mobile keyboards, hardware safe areas and assistive hardware were not emulated. TV remote behavior used keyboard Tab/Shift+Tab and text entry, not a physical remote.
- No production database changes, migration, payment operation, push, merge or deployment was performed. Founder visual acceptance and Gemini integration verification remain separate gates.
