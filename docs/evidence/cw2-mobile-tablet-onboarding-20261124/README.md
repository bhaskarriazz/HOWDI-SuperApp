# HOWDI mobile and tablet onboarding — CW2 handoff

**Status:** Implemented and locally tested; authenticated acceptance remains blocked.

## Source lineage

- Branch: `cw2/mobile-tablet-onboarding-20261124`
- Base: `ddd469454400a1704e9113873bee3434894cc9a9`
- Base parent/checkpoint: `aa30ca8f6ea513106825df169d493ed529eec572`
- The supplied `ddd4694…` correction is a local Git object and was not found on the GitHub remote. The supplied Auth V3 SHA `70cedf888e9fe096f34c77008e317be2896181be` could not be resolved either; Auth V3 source is present on the checkpoint. Antigravity must reconcile these local-only source refs before integration.
- The final isolated commit SHA is reported in the CW2 handoff message; no push or merge was performed.

## Changed source files

1. `apps/customer/src/v8/founder-flow/FounderOnboardingHome.css`
2. `apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx`

The remaining artifacts in this folder are implementation evidence and repeatable browser scripts. Desktop styling above 1280px was visually compared with the existing 1440px review captures and retained; no desktop-specific behavior was changed.

## Implementation

- Reworked splash and welcome on mobile/tablet to follow the supplied video: ribbon logo, sky/meadow scene, companion, six-pillar presentation, headline, tagline and CTAs.
- Added responsive signup/login card hierarchy, matching the video’s titles, divider, labels and calls to action. Tablet uses a two-column composition; phones use a single-column flow. Landscape and short viewports scroll instead of clipping the onboarding root.
- Kept real Auth V3 callbacks and native route behavior. Empty required signup fields stop submission before any auth request. No sample name/email, seeded password, fake success, or internal ID is rendered.
- Apple sign-in and “Forgot?” remain clearly unavailable: Apple shows a “not connected” notice, and password recovery is disabled because no recovery contract is connected. Google retains the real existing OAuth redirect.
- Reset the onboarding scroll position on route changes and browser Back/Forward.
- Added minimum touch-control sizing, visible focus treatment, reduced-motion behavior, dark styling and CSS safe-area padding.

## Evidence

- `screenshots/`: 41 screenshots from the mounted Customer React application at 360×800, 390×844, 430×932, 768×1024, 820×1180, 1024×768, 1280×800, plus 844×390 and 932×430 landscape. Includes light/dark and keyboard-space captures.
- `recordings/phone-390x844.webm`: signup/login navigation, pillar selection, required-field validation, Back navigation and theme change.
- `recordings/tablet-768x1024.webm`: same mounted flow at tablet portrait size.
- `recording-results.json`: both clips ended at login, with no session created and no auth request submitted.
- `reference/`: contact sheets and frames extracted from the latest supplied WhatsApp video for design comparison.
- `verify-responsive.mjs` and `record-onboarding-walkthrough.mjs`: repeatable Playwright evidence scripts.
- `responsive-results.json`: 110 passed browser/layout checks, 0 failures, 41 screenshots. Checks include no horizontal overflow, all six pillars, reference copy, 36×44 CSS-pixel visible button minimum, empty form validation, Apple unavailability reporting, Back/Forward scroll reset, mobile landscape scrolling, focus outline, reduced motion, and safe-area CSS padding.

The browser ran the real React app locally with the Auth V3 route flag enabled. It did not use a valid account, issue authenticated API calls, or establish backend acceptance. Safe-area behavior was checked through CSS environment values and minimum spacing; hardware cutouts and a real mobile keyboard were not emulated.

## Verification

- Customer production build: passed; 429 modules transformed. Existing Vite warning remains for large bundles (main JS about 2.29 MB; CSS about 1.60 MB).
- Focused existing Node suites: 20 passed, 0 failed.
- Responsive browser checks: 103 passed, 0 failed.
- Interaction recordings: phone and tablet flow both recorded; native required-field validation prevented submission.

## Blockers and next owners

- Authenticated signup/login, Google OAuth completion, saved account preferences, pillar personalization, companion saving, HOWDI Pass and transition into authenticated Home require valid backend credentials and an approved test account. These screens were not browser-accepted with a synthetic session.
- Apple OAuth and password-recovery endpoints are unavailable; those controls are disabled/non-interactive.
- Real device keyboard, iOS/Android safe-area behavior, and founder visual acceptance remain open.
- Codex/ML Code retains auth and backend contracts. Gemini Antigravity should reconcile the local-only base, mount/verify this branch in its integration environment, and host only after the required approvals.
- No remote push, merge, deployment, database migration or payment change was made.
