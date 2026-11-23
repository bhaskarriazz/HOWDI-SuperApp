# CW2 Founder Auth/Home V3 — local review evidence

This folder contains screenshots and a browser recording of the CW2 React components from the 24 November founder clarification. The images and clip use original synthetic SVG/video scenery and deterministic in-memory sample identities/comments. They are not HOWDI customer content and do not demonstrate a hosted or authenticated HOWDI session.

## Review status

The CW2 React components are committed on branch `cw2/founder-auth-v3-desktop-20261124` at source commit [`7650db3f41507436fb30bc48fa3128231ca4be7b`](https://github.com/bhaskarriazz/HOWDI-SuperApp/commit/7650db3f41507436fb30bc48fa3128231ca4be7b). They have not yet been mounted by the shared application entry point. `App.jsx`, `main.jsx`, authentication/session state and the service controllers remain Codex-owned. The route callback test only verifies that the component calls its host callback.

No screenshot or fixture result is founder visual approval, production acceptance, or authenticated end-to-end evidence. No live API calls, account sign-ins, media uploads, story publication, database changes, payment actions, deployment or merge were performed.

## Screenshots

### Home and entry flow

![Home at 1440px, light theme](screenshots/home-1440-light.png)

![Home at 1440px, dark theme](screenshots/home-1440-dark.png)

### Vibe and comments

![Landscape Vibe with contextual comments, 1440px light theme](screenshots/vibe-16-9-comments-1440.png)

![Portrait Vibe with contextual comments, 1440px light theme](screenshots/vibe-9-16-comments-1440.png)

![Landscape Vibe with contextual comments, 1440px dark theme](screenshots/vibe-16-9-comments-1440-dark.png)

![TV comments panel at 1920px](screenshots/vibe-tv-comments-1920.png)

![Mobile comments sheet at 390px](screenshots/vibe-mobile-comments-resized-390.png)

### Story Quick Send and editor contract state

![Quick Send at 1440px, light theme](screenshots/story-quick-send-close-friends-1440.png)

![Quick Send at 1440px, dark theme](screenshots/story-quick-send-1440-dark.png)

![Optional editor with unsupported tools disabled](screenshots/story-editor-contract-gates-1440.png)

## Coverage and results

- 36 browser screenshots at 390, 768, 820, 1024, 1280, 1440, 1920 and 3840 CSS pixels. Home/welcome evidence includes desktop/laptop/TV widths in light and dark themes; Vibe and Story evidence includes 1440px light/dark views, portrait/landscape stages, a mobile comments sheet and a 1920px TV panel.
- Browser interaction run: **PASS**, 0 browser console errors. It exercises entry-screen navigation, auth/persistence fail-closed states, six-pillar order, inert HPay, retained Vibe playback time, sort/reply/like/comment/delete/count-refresh, comment-sheet resize and focus restoration, TV arrow/back navigation, Story audience/recipient selection, disabled send without services, and the host route callback. All data and service callbacks in this harness are synthetic and in-memory.
- Standalone fixture production build: **PASS**, 21 modules transformed. Reproduce from repository root with `./node_modules/.bin/vite build --config apps/customer/tests/browser/howdi-founder-flow/vite.review.config.mjs --configLoader native`.
- Customer application build: **PASS**, 415 modules transformed. It emitted the existing Vite chunk-size warning (main JS about 2.16 MB minified; main CSS about 1.49 MB). These CW2 modules are not imported by the shared app on this branch, so this build does not compile or mount them.
- Recording: [`cw2-founder-v3-interaction-review.webm`](cw2-founder-v3-interaction-review.webm). It records the local synthetic review run only.

## Run the browser review

Start the Customer Vite server from `apps/customer` on port 5174, then from the repository root run:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs \
HOWDI_REVIEW_URL=http://127.0.0.1:5174/tests/browser/howdi-founder-flow/ \
node apps/customer/tests/browser/founder-flow-review.mjs
```

The browser script rewrites the screenshot folder and the named recording. It does not call HOWDI APIs. The `vite.review.config.mjs` builds just the isolated fixture so the normal multi-page customer configuration is left unchanged.
