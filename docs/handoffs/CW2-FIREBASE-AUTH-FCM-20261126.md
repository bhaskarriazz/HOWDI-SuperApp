# CW2 Firebase Auth / FCM Frontend Handoff

Date: 2026-11-26
Branch: `cw2/firebase-auth-fcm-20261126`
Verified branch base: `d5b2c6cc9679c0cf6d733fec1117d42178f84d7f`
Candidate parent: `83f4e6b131da325c9eea28a6e42c86994382c36d`

## Source relationship

The requested integration candidate `83f4e6b` is the parent of Codex's Shop session-security fix `d5b2c6c`. This branch starts at `d5b2c6c`, preserving that fix as an ancestor. No database acceptance packet or unrelated commit was cherry-picked. The CW2 changes do not edit `App.jsx`, Shop documents, backend routes, schemas, payment code, or protected branches.

## Existing HOWDI authentication preserved

The customer app continues to use its existing server-owned HOWDI authentication:

- Google OAuth: `/api/auth/google/start` and its existing backend callback.
- Email sign-in/verification: `/api/auth/email/verify-request` and `/api/auth/email/verify`.
- Existing approved phone OTP: `/api/auth/otp/request` and `/api/auth/otp/verify`.
- Password and public-username identity: existing `/api/auth/login`, username, signup, and session paths.

No Firebase Authentication provider or parallel user-creation path was added. Source inspection found no Firebase ID-token exchange/link endpoint that verifies a Firebase principal and binds it to an existing HOWDI account. A client-only Firebase login would create an unverified, potentially duplicate identity. Firebase Auth integration therefore remains blocked until Codex publishes a server-verifiable account-link/session-exchange contract.

## FCM implementation

`XA01` now requests browser permission only from the existing user action, registers a browser token using the authenticated HOWDI session, and reports success only after the server confirms token registration. Opt-out stops the worker, asks the authenticated route to revoke the token, and clears local state only after confirmation. Failed revocation restores the active state for a retry. Unknown or cross-account token bindings fail closed.

The runtime observes existing `howdi:auth-change`, `howdi:user`, storage, page lifecycle, and session expiry transitions. It disables worker display at an account boundary and calls the existing authenticated `/api/auth/logout` route with the old session and FCM token. A failed revocation retains the old account binding as inactive, preventing another account from adopting that token.

The root-scoped `public/howdi-fcm-sw.js` handles background notifications, same-origin deep links, stable tags for duplicate suppression, and an IndexedDB opt-in/account gate. Foreground messages use Firebase Messaging and the same notification tag and route sanitizer. The HTML startup cleanup preserves only this HOWDI service worker and unregisters other existing workers as the prior startup code did.

Existing backend contracts used:

- `POST /api/push/v1/tokens` with `{token, platform: "WEB", appBundle}`.
- `DELETE /api/push/v1/tokens` with `{token}`.
- `POST /api/auth/logout` with the old bearer session and `{fcm_token}` when a session boundary closes.

The FCM routes are already mounted by `backend/server.js`. No server code was changed.

## Firebase project configuration

The web app requires the public Vite build values in `apps/customer/.env.example`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, and `VITE_FIREBASE_VAPID_KEY`. These are Firebase Web configuration, not Admin credentials. Do not put Firebase Admin private keys or server credentials in `VITE_*` variables.

Before a real browser delivery test, the Firebase project owner must enable Cloud Messaging, provide the Web App config and Web Push certificate/VAPID key, and allow the approved beta/development origins in Firebase Auth/Hosting settings as applicable. The backend must have its existing `HOWDI_FCM_*` server credentials and token table available. No Firebase Console or production settings were changed by CW2.

## Integration instructions for Antigravity / Codex

1. Integrate this isolated branch's CW2 commits on top of the current candidate without replacing the integration branch or its `d5b2c6c` Shop fix.
2. Keep `apps/customer/public/howdi-fcm-sw.js` at the origin root so scope `/` is valid.
3. Preserve the `index.html` service-worker cleanup exception for `/howdi-fcm-sw.js`; do not add a second FCM worker.
4. Keep permission prompts inside the existing Notifications settings flow. Do not request permission on app load.
5. Keep Google/email/phone sign-in on existing HOWDI APIs until the server-side Firebase identity-link contract is approved.
6. Verify the existing FCM routes and token table on an approved disposable environment before testing authenticated registration, revocation, or real delivery.
7. Run the focused tests and mounted browser check included in this branch; synthetic checks are not Firebase delivery acceptance.

## Verification recorded locally

- Focused unit suites: 26/26 passed, comprising FCM flow/account boundary tests, existing Founder auth API tests, and the preserved Shop document-session tests.
- Vite production build: passed. The build reports an existing large main chunk warning; Firebase Messaging is dynamically imported and does not add its SDK to the initial startup path.
- Chromium mounted-React check: 390, 768, and 1440 px in light/dark; one push control per view, no horizontal overflow, zero page exceptions. The granted-permission/unconfigured-Firebase path showed a truthful error and retained a retry. The separate service-worker handshake confirmed IndexedDB enable/disable state.
- Browser context was synthetic, had no Firebase Web config, and was not authenticated. No Firebase token registration, background push, foreground push, Google/email login, or real delivery was claimed or tested.

Screenshots and machine-readable evidence are under `evidence/browser/`.

## Remaining blockers

- Firebase Auth cannot safely bind Firebase identities to existing HOWDI users without a backend ID-token verification/link and HOWDI-session exchange contract.
- Firebase project Web App configuration and VAPID key have not been provided to the local environment.
- Authenticated token registration/revocation and actual foreground/background notification delivery need an approved Firebase project, signed-in test accounts, and an approved backend environment.
- Mobile Safari and other non-Chromium browser behavior still needs device/browser verification.

No merge, deployment, production database change, or payment setting was changed.
