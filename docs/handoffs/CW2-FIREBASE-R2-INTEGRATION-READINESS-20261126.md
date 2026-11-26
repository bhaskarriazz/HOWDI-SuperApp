# HOWDI Firebase R2 Integration Readiness

**Date:** 26 November 2026  
**Owner:** CW2  
**Branch:** `cw2/firebase-auth-fcm-20261126`  
**Source base:** `e7cccc67e0b473cabb3ee5e7cfc722046fe6a7ab`  
**Status:** READY FOR CONTROLLED INTEGRATION REVIEW; NOT LIVE FIREBASE ACCEPTANCE

## Scope and result

This R2 review preserves the published Firebase/FCM implementation and Shop session-security fix. It makes one isolated customer-side compatibility correction: startup no longer unregisters every same-origin service worker or deletes every Cache Storage entry. FCM registration now blocks only when a different worker owns the root scope; nested scopes such as `/learn/` remain alone.

No Firebase Console, backend, PostgreSQL, authentication adapter, payment, protected branch, or deployment change was made. The existing Firebase Auth, FCM delivery, and authenticated backend acceptance remain unverified.

## Required Firebase Web configuration

The existing client reads these build-time values from `apps/customer/.env.example` and `apps/customer/src/v8/push/push-core.mjs`:

| Variable | Firebase value | Used for |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Web app `apiKey` | Firebase client API identification |
| `VITE_FIREBASE_AUTH_DOMAIN` | Web app `authDomain` | Firebase app configuration; no Firebase Auth flow is implemented here |
| `VITE_FIREBASE_PROJECT_ID` | Web app `projectId` | Firebase project selection |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Web app `messagingSenderId` | FCM sender/project association |
| `VITE_FIREBASE_APP_ID` | Web app `appId` | Registered Web app identity |
| `VITE_FIREBASE_VAPID_KEY` | Existing Web Push certificate **public** key | Browser push subscription authorization |

`VITE_API_BASE_URL` is the separate HOWDI API origin, not a Firebase value. `measurementId`, `databaseURL`, and `storageBucket` are not read by the current FCM implementation. Every `VITE_*` value is exposed in the browser build. Firebase Web config and the VAPID public key are client values; never place a Firebase Admin/service-account private key in a `VITE_*` variable.

## Founder Console checklist

These are read/retrieval steps only. Do not generate keys, enable products/APIs, change providers, add domains, or alter production settings under this R2 authorization.

1. Sign in to the Firebase Console and select the already approved HOWDI Firebase/Google Cloud project. Verify the project ID with the Founder before copying values. Do not create another project.
2. Open **Project settings → General → Your apps → the existing Web app → SDK setup and configuration → Config**. Copy `apiKey`, `authDomain`, `projectId`, `messagingSenderId`, and `appId` into the matching beta/staging build variables above. If no Web app is registered, stop for separate Founder authorization before registering one.
3. Open **Project settings → Cloud Messaging → Web configuration → Web Push certificates**. Copy the already-existing public key into `VITE_FIREBASE_VAPID_KEY`. If there is no key pair, stop; do not generate or import one under this task.
4. In the same Google Cloud project, check whether **Firebase Cloud Messaging Registration API** is enabled. If it is disabled, record that as a blocked Founder/Cloud owner action; do not enable it here.
5. Confirm the server-side FCM sender remains configured by the backend owner using the existing `HOWDI_FCM_PROJECT_ID`, `HOWDI_FCM_CLIENT_EMAIL`, and `HOWDI_FCM_PRIVATE_KEY` server environment. Do not copy or expose these values to CW2 or the browser.
6. Keep beta and staging variables isolated and tied to their intended Firebase projects. Verify the built app against the intended `VITE_API_BASE_URL`; do not paste config/token values into tickets, screenshots, or logs.

Firebase's current setup and FCM Web instructions describe Web app registration/config retrieval and VAPID public-key retrieval in these pages: [Add Firebase to a JavaScript project](https://firebase.google.com/docs/web/setup) and [Get started with FCM in Web apps](https://firebase.google.com/docs/cloud-messaging/web/get-started).

## Service worker and hosting compatibility

- Source: `apps/customer/public/howdi-fcm-sw.js`; Vite copies it to the built app root as `/howdi-fcm-sw.js`.
- Registration: `apps/customer/src/v8/push/howdi-push.mjs` supplies the explicit registration to Firebase `getToken()` and requests `{scope: "/", updateViaCache: "none"}`. Because the script is at the origin root, scope `/` is within its permitted path. The site must use HTTPS (localhost is allowed for local development).
- The worker itself is a custom Push API handler with IndexedDB opt-in/account state, same-origin route sanitization, notification tags, and click handling. It does not load the Firebase Messaging SDK or call `onBackgroundMessage`; its actual FCM background payload and click behavior must therefore be verified with a real FCM message.
- R2 correction: `apps/customer/index.html` previously unregistered all other same-origin workers and deleted all Cache Storage entries at every startup. That could remove another app scope or offline cache. It now leaves registrations/caches untouched. `hasRootServiceWorkerConflict()` blocks only a different worker registered at `/`, avoiding accidental replacement while allowing narrower scopes to coexist.
- Local verification: Vite served `/howdi-fcm-sw.js` as `200 text/javascript`, and the production build included `dist/howdi-fcm-sw.js`.
- Beta verification is blocked from an unauthenticated probe: `GET https://beta.howdi.in/howdi-fcm-sw.js` redirects to Cloudflare Access (`302` with an HTML login response). The protected browser session is needed to confirm the actual deployed script, MIME type, redirects, cache headers, and registration. Do not weaken Cloudflare Access to satisfy this check. Antigravity should verify the worker URL in the already authorized beta browser session.

Firebase requires HTTPS for Web Messaging and documents supplying an explicit service-worker registration to `getToken()`. See [FCM Web setup](https://firebase.google.com/docs/cloud-messaging/web/get-started), [getToken options](https://firebase.google.com/docs/reference/js/messaging.gettokenoptions), and [receive messages](https://firebase.google.com/docs/cloud-messaging/web/receive-messages).

### Firebase SDK compatibility watch

The current source uses `getToken()` and stores an FCM registration token, matching the existing backend's `fcm_token` column and HTTP v1 send utility. Firebase's current Web guide marks token-registration APIs as deprecated and recommends Firebase Installation IDs for new integrations. Do not switch the client to FIDs independently: Codex must first confirm that the existing database contract, send path, revoke path, token validation, and account-uniqueness guarantees all accept the new identifier and define its lifecycle.

## Authenticated API contracts found in source

The routes are mounted from `backend/server.js` and implemented in `backend/fcm-push-routes.cjs`. The route resolves identity from the HOWDI bearer session, never from a caller-supplied user ID.

| Request | Required auth/body | Success | Errors/behavior |
| --- | --- | --- | --- |
| `POST /api/push/v1/tokens` | `Authorization: Bearer <HOWDI session>`; JSON `{ "token": "<FCM registration token>", "platform": "WEB", "appBundle": "in.howdi.superapp.customer-web" }` | `{ "ok": true, "registered": true, "platform": "WEB" }` | `401 AUTH_REQUIRED`, `400 INVALID_TOKEN`, `429 RATE_LIMIT_EXCEEDED` (20 registrations/user/hour), or `500 INTERNAL_ERROR`. Upsert is keyed by `(user_id, fcm_token)`. |
| `DELETE /api/push/v1/tokens` | `Authorization: Bearer <HOWDI session>`; JSON `{ "token": "<FCM registration token>" }` | `{ "ok": true, "revoked": true }` | `401 AUTH_REQUIRED`, `400 INVALID_TOKEN`, or `500 INTERNAL_ERROR`. SQL scopes the update to the authenticated `user_id`; zero matched rows still return the idempotent success shape. |
| `POST /api/auth/logout` | Old HOWDI bearer session; JSON `{ "fcm_token": "<FCM registration token>" }` | `{ "status": "success", "message": "Signed out" }` | Session is revoked. The FCM token update is best-effort and its SQL error is swallowed before returning success. The frontend currently treats `status: success` as proof of token revocation; it is not proof when that update failed. |

The client passes `Authorization` through the existing `sessionRequests()` helper for settings actions; its background refresh/revoke and session-boundary paths send the old HOWDI bearer directly. Firebase tokens and caller user IDs are not sent as account identity; backend session lookup is authoritative.

### Codex backend dependency matrix

| Dependency | Current source finding | Required acceptance before real account-switch proof |
| --- | --- | --- |
| Token storage | Migration `0038` defines `howdi_device_tokens`; route startup checks table readability without creating it. Constraint is unique on `(user_id, fcm_token)`, not globally on token. | In the approved disposable DB, verify schema is present and prove one FCM token cannot remain active for two HOWDI accounts. The client normally revokes A before B registration, but cleared local state or failed revocation can bypass that assumption. |
| Logout revocation result | `/api/auth/logout` suppresses token-update errors and returns the same success response. | Make token revocation outcome observable to the client without preventing session logout; update frontend interpretation only after the backend publishes the contract. Verify the old account row is revoked before treating a token as transferable to B. |
| Token ownership on registration | POST upserts `(user_id, token)` and does not remove a matching token from another user. The service worker cannot identify the intended HOWDI recipient from accountScope; it only checks local push opt-in. | Codex must enforce/verify globally safe ownership or an equivalent atomic transfer rule, then test A→B with the same FCM token and ensure A-targeted data cannot appear while B is active. |
| Actual storage and sender | `howdi_device_tokens` and server FCM credentials are required. | Verify route registration, DB access, sender credentials, rate limit, revocation and delivery in an approved disposable environment; no database acceptance is inferred here. |
| Payload and deep links | Sender builds `webpush.fcm_options.link` from `data.route`; worker reads/sanitizes `data.route` and defaults to `/`. | Send a real test payload with notification + route, verify foreground/background display and click destination; test absent, malformed, external, and duplicate IDs. |
| Session expiry while offline | The background worker gates on its last local opt-in/account marker; it cannot query the current HOWDI session while the page is closed. | Codex/Antigravity must define expiry/revocation behavior and keep lock-screen payloads free of private message content unless separately approved. Test expiry while open, closed, and after return. |
| Current Firebase token API | Client uses `getToken()`; Firebase now documents this registration-token API as deprecated. | Decide with Codex whether to retain it temporarily or migrate client and backend together to FID semantics. No client-only migration. |

These dependencies leave FCM account isolation and revocation **BLOCKED for authenticated acceptance** even though the frontend fails closed in its local state tests.

## Is Firebase Authentication required?

No. Firebase Authentication is not a prerequisite for Firebase Cloud Messaging. The current product can keep HOWDI's existing Google OAuth, email, and approved OTP flows as the single identity authority while Firebase Messaging supplies browser push. The current FCM integration imports `firebase/app` and `firebase/messaging`; it does not create Firebase Auth users or add `firebase/auth` sign-in.

No Firebase Auth provider or account-link endpoint was found in this change. Do not add a parallel Firebase-only identity. If product requirements later explicitly require Firebase Authentication, Codex must propose and own a server-side contract that verifies Firebase ID tokens (signature, issuer/project audience, expiry and revocation), explicitly links a verified provider principal to one existing HOWDI account, rejects collisions/unverified automatic email linking, and exchanges the verified identity for a normal HOWDI session. Logout and account-switch semantics must revoke HOWDI sessions and associated push registrations. This is a proposal only, not implemented.

## Non-secret beta/staging checklist

- [ ] Approved Firebase project ID and existing Web App match the target environment.
- [ ] All six `VITE_FIREBASE_*` build values exist for the chosen app; no `HOWDI_FCM_*` server credential appears in the client build.
- [ ] HTTPS origin is used; user permission is requested only after an explicit notification settings action.
- [ ] In an authenticated browser session, `/howdi-fcm-sw.js` returns the worker JavaScript itself (`200`, JavaScript MIME type), not a Cloudflare Access redirect, HTML app fallback, or cross-origin redirect.
- [ ] Worker scope is `/`; registration does not unregister unrelated workers or clear unrelated caches. Any other root-scope worker produces a clear blocked state.
- [ ] Firebase Cloud Messaging Registration API and sender project are verified by the authorized owner. No production setting is changed by CW2.
- [ ] Backend routes are reachable from the build's `VITE_API_BASE_URL`; if cross-origin, CORS permits the bearer `Authorization` and JSON headers. All requests use `no-store` and no token is logged.
- [ ] `howdi_device_tokens` is available in the approved disposable environment, with account-unique token ownership and confirmed logout/DELETE revocation.
- [ ] Permission denied, unsupported browser, missing config, `401`, rate-limit, server error, retry and logout failure stay honest and do not show a false enabled state.
- [ ] `MONEY_DISABLED=true` remains in force; no database changes, protected merge, or deployment occurs as part of R2.

## Real-device test matrix

Use a dedicated Firebase test project, synthetic test notifications without personal content, HOWDI test accounts A/B, and an approved disposable backend. Redact FCM/session tokens in all evidence.

| Device/browser | Setup gate | Required scenarios |
| --- | --- | --- |
| Android, current Chrome | HTTPS, install as Home Screen app and browser tab; user permission | Foreground; background; app/browser closed then reopened; token refresh; A logout→B login; revoke; duplicate ID; same-origin deep link; permission denied/re-enabled. |
| Desktop, current Chrome and Edge | HTTPS; permission granted by click | Foreground/background; browser restart; root worker registration and update; A/B switch; server 401/429/500; duplicate and deep-link cases. |
| Desktop, current Firefox | Confirm Firebase SDK `isSupported()` and Push API behavior | Repeat foreground/background, notification click, logout/revoke, account switch, duplicate and permission-denied tests. |
| macOS, current Safari | Confirm Firebase Messaging support in the target Safari version | Foreground/background and notification click; account switch and revocation; permission controls. Do not infer from Chromium. |
| iPhone/iPad, iOS/iPadOS 16.4+ Home Screen web app | Add HOWDI to Home Screen; user gesture for permission | Foreground/background, app terminated/reopened, permission denied/recovery, token registration/revocation, A/B switch and deep links. Apple documents Web Push for Home Screen web apps on iOS 16.4+; do not assume an ordinary Safari tab has the same behavior. |
| Unsupported/in-app/older browsers | `isSupported()` false or no required APIs | Confirm clear unavailable UI, no token registration, no service-worker replacement, and no unhandled exception. |

For every supported browser, include: A signs in/enables push; send a benign notification to A; A logs out; confirm DB revocation; B signs in on the same device; confirm only B's permitted notifications appear; test a duplicate payload and same-origin deep link; then logout B and confirm revocation. Repeat with session expiration while the page is open and after reopening. Test pushes carry no private message body or sensitive data until lock-screen privacy is explicitly approved.

Firebase's current supported-environments page should be checked before selecting official browser targets. Apple's Web Push requirement for iOS Home Screen web apps is documented [here](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers). Eligibility is not delivery evidence; actual devices are required.

## R2 source change and verification

Changed files:

1. `apps/customer/index.html` — removed global service-worker unregistration and Cache Storage deletion.
2. `apps/customer/src/v8/push/howdi-push.mjs` — checks root-scope conflict only before registering HOWDI's worker.
3. `apps/customer/src/v8/push/push-core.mjs` — added pure root-scope conflict detection.
4. `apps/customer/tests/howdi-push.test.mjs` — regression test for nested worker coexistence and root conflict.
5. `docs/handoffs/CW2-FIREBASE-R2-INTEGRATION-READINESS-20261126.md` — this readiness package.

Verification run on the isolated branch:

- `node --test apps/customer/tests/howdi-push.test.mjs`: **16 passed, 0 failed**.
- `PLAYWRIGHT_MODULE=/workspace/work/runtime/node_modules/playwright/index.mjs node tests/howdi-push-settings.browser.mjs`: **8 passed, 0 failed**. Synthetic mounted React only; no Firebase config, authenticated HOWDI session, network token registration, or notification delivery. The service-worker state handshake was tested; no message was sent.
- `npm run build --workspace=apps/customer`: **passed**. Existing Vite warning remains for the ~2.4 MB main JS chunk.
- `git diff --check`: **passed**.
- Local worker path: `200 text/javascript`; the built worker exists at `apps/customer/dist/howdi-fcm-sw.js`.
- Beta worker anonymous probe: **blocked** by Cloudflare Access `302`; no claim about deployed beta asset or real push.

## Integration instructions for Antigravity and Codex

1. Apply only the R2 frontend diff on top of the pinned CW2 branch; do not replace the integration candidate, Codex source, or Shop security fix.
2. Preserve `/howdi-fcm-sw.js` at the origin root and the exact explicit registration passed to Firebase Messaging. Do not add a second root FCM worker.
3. Preserve unrelated service-worker scopes and caches. A conflicting root worker should block push setup visibly rather than being silently unregistered.
4. Keep HOWDI Google/email/approved OTP as the identity authority. Do not add Firebase Auth or a second account store without an approved backend link contract.
5. Before authenticated acceptance, Codex must resolve token ownership/revocation guarantees and confirm the current FCM token identifier contract in the approved disposable database.
6. Antigravity verifies the script and requests in the authorized browser session, then runs the device matrix. Keep synthetic evidence distinct from actual Firebase/DB acceptance.
7. Preserve `MONEY_DISABLED=true`. No migration, protected merge, or deployment is part of this R2 handoff.

## Sources

- [Firebase Web app setup](https://firebase.google.com/docs/web/setup)
- [FCM Web setup, VAPID, and current token API guidance](https://firebase.google.com/docs/cloud-messaging/web/get-started)
- [FCM JavaScript SDK supported environments](https://firebase.google.com/docs/web/environments-js-sdk)
- [FCM receive messages](https://firebase.google.com/docs/cloud-messaging/web/receive-messages)
- [Apple Web Push for web apps and browsers](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)
