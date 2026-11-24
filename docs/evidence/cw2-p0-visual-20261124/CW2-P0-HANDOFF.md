# CW2 P0 visual correction handoff

**Date:** 24 November 2026

**Owner:** CW2

**Branch:** `cw2/p0-visual-20261124`
**Base:** `aa30ca8f6ea513106825df169d493ed529eec572` (`codex/founder-p0-review-20261124`)

## Implemented in this branch

- Replaced the invented ribbon mark with the approved HOWDI mark and replaced text glyphs with the shared `HowdiIcon` set across Welcome, onboarding, Home, header utilities and the six-pillar dock.
- Replaced the generic capsule with the founder-reference purple, teal, cyan and coral companion SVG. The existing reduced-motion CSS disables its movement when requested.
- Kept all six pillars, eight header controls (seven utilities and the theme control), theme toggle and existing route/auth callbacks.
- Replaced the unsupported `Khammam · pilot` location claim with an accessible `Location unavailable` control and `Not set` status.
- Increased sign-up field contrast in light and dark themes.

The React host, router, services, backend contracts and existing functional callbacks were not changed. Codex's writer-freeze acknowledgment covers the five presentation source files touched here.

## Verification

- `npm run build --workspace=apps/customer` — **PASS**, 429 modules. Vite reports existing oversized main chunks (about 2.29 MB JS and 1.59 MB CSS).
- `node --test apps/customer/tests/founder-auth-flow-source.test.mjs apps/customer/tests/founder-auth-api.test.mjs apps/customer/tests/founder-story-workflow-source.test.mjs apps/customer/tests/founder-vibe-comments-source.test.mjs` — **20 passed, 0 failed**.
- Mounted React / Chromium interactions — **28 checks, 0 recorded failures**; details in [`interaction-results.json`](./interaction-results.json).
- **41 screenshots** are in [`screenshots/`](./screenshots/). They cover Welcome, sign-up and Home across 390, 768, 820, 1024, 1280, 1440 and 1920 pixel widths where applicable, in light and dark themes; plus native Connect Feed at 1440 and native Messages at 390 and 1440.

The native app screenshots used the explicitly invalid `invalid-local-visual-fixture` token. They are visual/runtime evidence only. The app returned `Failed to fetch`; Messages returned “Chats couldn’t load / Sign in to view your conversations,” and Connect showed a loading feed. These are not authenticated backend acceptance results.

## Not verified / blockers

- No valid authenticated account was available. No Story audience publish, PostgreSQL allow/deny, private-media URL or byte-range test is claimed.
- Vibe authenticated media authorization, revocation, session-switch and cache/range protections remain Codex-owned and unverified by this branch.
- Story audience authorization against real PostgreSQL remains Codex-owned and unverified by this branch.
- Fresh-install intro playback, Skip, persisted completion, reduced-motion runtime and destination callbacks remain Codex-owned; this handoff does not accept those behaviors.
- TV/remote navigation and the native host header issue were not changed or verified here. Native shell integration is present, but backend-dependent screens did not load authenticated data.
- The screenshots are local Chromium evidence. Gemini/Antigravity and Founder independent visual acceptance are pending.

## CW2 recommendation

**PASS** for this isolated visual correction's source/build/local browser scope. **BLOCKED** for overall HOWDI P0 acceptance until authenticated backend security, Story authorization, launch-intro runtime and independent integrated-app review are completed.

The branch is local and isolated. No push, merge, migration, payment activation or deployment was performed. Codex can review the branch and commit locally; remote publication remains subject to the current founder control.
