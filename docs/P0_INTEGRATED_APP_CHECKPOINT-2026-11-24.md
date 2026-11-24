# P0 integrated app checkpoint — 2026-11-24

Checkpoint reviewed: `aa30ca8f6ea513106825df169d493ed529eec572`  
Review branch: `codex/founder-p0-review-20261124`

## Launch intro correction

`apps/customer/src/main.jsx` now wraps the normal `FounderRouteSwitch` in `HowdiLaunchIntro`. This includes the Auth V3 routes as well as the native app route, while retaining the native `<App />`, `<HowdiDockV2 fixedPillars />`, connection banner and existing `howdiTo` history/event handoff. The two DEV-only review routes remain outside the wrapper.

The supplied launch video and its existing intro component were preserved. A mounted local preview at `127.0.0.1:5175` showed the video and Skip control on `/start?intro=1`; after Skip, the app remained on the regular Welcome screen, and a subsequent `/start` visit did not show the intro again. The preview's first load had already recorded the intro as seen, so first-install playback was not independently observed in this browser session. The source regression tests cover first-open/returning/auth-callback/manual-replay policy, Escape, media failure/stall and reduced-motion fallback. Reduced motion was not emulated in the browser.

## Shell/header finding

The route switch renders either `FounderOnboardingHome` or the native `App` with the six-pillar dock. It does not render both shell headers simultaneously. The visible header change at the boundary is the transition from the Founder/Auth shell to the native app's own header/navigation. Preserve the native destination callback and navigation; do not remove navigation to make the two shell states look alike. CW2 owns the five presentation files listed in Issue #136 and they were not changed by this correction.

## Backend/security acceptance blockers

- **Vibe media authorization:** `backend/server.js` labels the local Vibe media store public and dispatches `/media/vibes/...` before API routing. The file handler serves matching files without resolving a session or Vibe visibility, with public immutable caching and wildcard CORS. Vibe creation accepts `public`, `followers` and `private` visibility. Therefore this source does not prove private-media authorization or safe range delivery. Do not treat a `206` response as acceptance: an authenticated streaming or short-lived authorized-media design must bind each requested object to the Vibe owner, viewer, visibility and block/follow rules, then test allowed and denied byte-range requests against the real backend.
- **Named Story audiences:** the frontend calls `/api/connect/story-audiences`; backend readiness fails closed with `503 STORY_AUDIENCE_SCHEMA_REQUIRED` when the required schema/permissions are unavailable. `backend/tests/connect-story-audiences.test.cjs` exercises service behavior with a mock harness; it is not PostgreSQL or authenticated runtime evidence. Audience privacy, publish snapshots, blocks and Account A/B isolation remain pending disposable-DB verification.
- **Authenticated app tests:** no authorized disposable database/native-session runtime was available for this check. No authenticated Feed, Story, comments, reactions, sharing, Vibe visibility, account-switching or PostgreSQL acceptance is claimed. The local mounted preview only verifies the launch intro/Welcome shell behavior.
- **Runtime role and deployment:** the serving Node pool role, production media store, hosted route wiring and beta deployment were not inspected or changed in this task.

## Verification performed

- Focused source regressions: 15/15 passed (`howdi-launch-intro-source`, Founder Story workflow, Founder Vibe/comments, Founder Auth flow).
- Customer Vite production build: passed, 429 modules. Vite emitted the existing large-chunk warning for the main JavaScript and CSS bundles.
- Mounted preview: manual `?intro=1` replay and Skip-to-Welcome behavior observed. This is visual/local-preview evidence only, not authenticated acceptance.

No database change, migration, merge, push, deployment or payment operation was performed.
