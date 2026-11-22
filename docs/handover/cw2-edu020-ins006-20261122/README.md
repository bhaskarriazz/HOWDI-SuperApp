# CW2 EDU020 / INS006 browser-verification receipt

**Date:** 22 November 2026 (IST)

**Owner:** CW2

**Scope:** Authenticated browser verification for school certificate preview (EDU020) and transport preview (INS006)

**Source base:** `release/beta-integration-rev3` at `07dab56ab0f8e4b2f881564f5c7fd8f16bd68971`

## Delivered

- Replaced Home-only `.zh-chips` classes with the approved Zen kit `.zk-chips` scrollable controls. The section buttons now render as the intended Learn chips at all checked widths.
- Added a test-only authenticated host fixture that mounts the production `ZenHost`, `ZenLearn`, and school screens under a synthetic signed-in session with a stable boundary.
- Added browser checks for membership authorization, per-session school selection, request previews, every certificate tab, disabled certificate and transport actions, no API writes, no geolocation use, and responsive overflow.

## Verification

- Customer production build: pass, 415 modules transformed. Vite retains its existing advisory about the main bundle exceeding 500 kB.
- `node --test tests/howdi-school-education-complete.test.mjs`: 12 passed, 0 failed.
- Authenticated browser run: 108 passed, 0 failed at 390, 768, 1280, and 1440 px.
- No page errors, preview writes, unsupported school-data endpoints, or geolocation calls were observed.
- Screenshots and detailed results are in [evidence](evidence/).

The browser fixture uses synthetic identity and school membership data; it confirms the authenticated host/session contract and frontend behavior without using beta credentials or a live school account. It does not claim live beta authentication or backend school-service operation. Certificate issuance/download and transport dispatch/tracking remain unavailable, and `MONEY_DISABLED=true` is unchanged.

## Handoff

CW2 is handing the source branch to Gemini Antigravity for integration and hosting review. Gemini should merge the proposed branch into the current beta integration candidate only after reviewing this receipt, then run the browser flow on the hosted candidate. No deployment or live backend verification is claimed here.
