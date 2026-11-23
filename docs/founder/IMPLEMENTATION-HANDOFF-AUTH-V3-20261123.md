# HOWDI Founder Auth + Onboarding + Home V3 — isolated React candidate

Date: 23 November 2026. Source of truth: founder-supplied `howdi-onboarding-home-flow.html` and secondary style reference `howdi_signup_and_login_ui.html`.

## Included code
- `apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx` — eight real routes, full UI, no debug stepper, account-gated Home, six-canonical-pillar floating bottom dock, 8 ordered top utilities, light/dark glass, account-scoped personalization, responsive layout.
- `apps/customer/src/v8/founder-flow/FounderOnboardingHome.css` — fully scoped styles; no permanent left rail.
- `apps/customer/src/v8/founder-flow/founderAuthApi.mjs` — real backend login, SMS OTP, email OTP, signup, username, Google start, WebAuthn login/enrollment, server logout; no mock success paths.
- `apps/customer/src/main.jsx` — routing for `/start`, `/welcome`, `/auth/signup`, `/auth/login`, `/onboarding/pillars`, `/onboarding/companion`, `/onboarding/pass`, `/home`; legacy App preserved on `/` and all other routes until founder feature flag is enabled.
- `apps/customer/tests/founder-auth-api.test.mjs`, `apps/customer/tests/founder-auth-flow-source.test.mjs` — 11 Node tests passing in isolated runtime.

## Activation & backend
- Isolated review routes are available directly regardless of flag. To make root `/` use first-visit/returning/signed-in routing, set `VITE_FOUNDER_AUTH_V3=1` **only after operational acceptance and approval**.
- API default on local loopback is `http://127.0.0.1:5050`. Set `VITE_API_BASE_URL=https://api-preview.howdi.in` only when CORS, WebAuthn RP/Origin, OAuth callback and session storage across origins are verified. For `beta.howdi.in`, a same-origin `/api/*` reverse proxy is safer for Google OAuth callback/session continuity.
- Existing backend contracts verified via GitHub source: `/api/auth/login`, `/api/auth/otp/request|verify`, `/api/auth/signup/start|status|verify|complete|resend`, `/api/auth/email/verify-request|verify`, `/api/auth/google/start`, `PUT /api/auth/username`, `/api/auth/passkeys/capabilities|authenticate/options|authenticate/verify|register/options|register/verify`, `/api/auth/logout`.
- Phone OTP is **SMS only** on verified current `backend/otp-delivery.cjs`; WhatsApp provider is NOT connected. Never show false WhatsApp delivery success.
- New server schema for unified cross-device pillars/aura/nickname was NOT verified; current component persists to identity-scoped **device-local** storage and labels synchronization as pending. Do not claim cloud sync.
- `Go to existing HOWDI destination` crosses from the new Home preview into legacy App by existing `howdi:navigate` event; full production shell replacement/navigation parity across old native modules is NOT finished. The legacy App may still use older shell chrome. Do not claim all product pillars share the final 8-button/no-left-rail shell until integrated and visually verified.
- Passkeys require backend flag `HOWDI_CUSTOMER_PASSKEYS=1`, WebAuthn RP ID/origin, correct DB and HTTPS secure context; unsupported/unconfigured cases explicitly refuse.
- `HOWDI PASS` shows name/`@handle` only; no UUID. It NEVER claims HPay escrow or wallets active, nor assigns verification badges.

## Compliance and safety guards
- No cryptographic currency modules added; HPay financial actions stay disabled (`MONEY_DISABLED=true`).
- Shop preview contains Grandma's Handmade with Love and intentionally no drugs/pharmacy listing; backend catalog moderation still requires separate source/API enforcement before production.
- Move Women Special preview does NOT dispatch a ride. Dispatch must require verified female driver and zero silent fallback on its protected backend route.
- Learn preview includes Grandma's crochet courses and HOTS animated lessons (ages 2–14); course availability is still backend-dependent.
- Do not activate migrations `0036` or `0045`, Google OAuth without validated provider credentials, payment rails, hosting or production deployment.

## Local verification performed here
`node --test apps/customer/tests/founder-auth*.test.mjs` = 11/11 PASS. JSX syntactic conversion using TypeScript `transpileModule` = 0 parse diagnostics. Vite production build NOT RUN (repository dependencies inaccessible to this isolated container), no live backend E2E or screenshot pixel parity performed.

## Required acceptance before integration
1. In authorized isolated worktree, build `apps/customer` with full dependencies; test routes and no-leak DOM at 390, 768, 1280, 1440, each theme.
2. Real phone SMS and email OTP with disposable users; backend request/resend/verify, expired/invalid/rate limited, password signup and server logout. WhatsApp remains disabled pending provider.
3. Google callback across actual beta origin and passkey login/register under configured secure origin.
4. Verify `/home` 8 top utilities and 6 bottom dock, no left sidebar, preservation of previously approved pillar functionality when routed back to native App.
5. Add approved server-side preferences storage/retrieval with account isolation and device sync. Include PII minimization.
6. Account A/B isolation, no stale responses, provider/block/rate-limit tests, role/entitlements and nonfunctional money gates.
7. Founder visual acceptance; only then consider protected merge/beta hosting (separate authorization).
