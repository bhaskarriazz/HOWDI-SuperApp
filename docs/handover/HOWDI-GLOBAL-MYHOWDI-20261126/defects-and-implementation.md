# Global My HOWDI — Defect and implementation report

## Corrected in this isolated source branch

- **G06 role summary:** adds separate “Active public capabilities” and “Role applications in review” sections sourced from the existing `/api/my-howdi/roles` and `/api/v8/rides` status responses. Loading, guest/session, error/retry and empty states do not infer activation. A failed rides-status request leaves Rider capability/application state unavailable rather than claiming there are no capabilities or applications. Role-specific screens and authorization remain untouched.
- **G14 Saved session boundary:** reads and rendered records are keyed to the current account/session; stale/late responses cannot render after account change/logout.
- **G20 Security session boundary:** screen remount and guarded reads prevent prior-account session data from appearing in the next account’s Security screen.
- **G20 phone sign-in copy:** describes the number as “On file” and explicitly states SMS sign-in codes are not active. It no longer implies that having a number enables OTP.
- **G15 Help & support:** fixes the previous Help self-loop. It uses configured support categories, actual support ticket/history/detail/reply routes, server-confirmed ticket receipt, and a history recheck after an uncertain submission to avoid blind duplicate sends. Unsupported categories and server errors remain unavailable/errors.
- **Legacy account routing:** support/help now opens G15; G23 support navigation opens G15; existing legacy communities/requests and unknown destinations retain explicit intent or unavailable states rather than falling back to G06.
- **G06 Data & storage and privacy/membership paths:** entry points open XA02, G21 and existing Spark P04; previous static plan price claims were removed in the reviewed baseline.

## Exact modified source/test files

See `source-manifest.json` and the Git diff. The source boundary excludes backend, App.jsx, shared shell and role-specific modules.

## Focused verification

- `node apps/customer/tests/zen-routes.test.mjs` — 21/21 passed.
- `node apps/customer/tests/zen-xa-collision.test.mjs` — passed.
- `SAVED_BOUNDARY_EVIDENCE=/workspace/shared/howdi-global-myhowdi-evidence-20261126 PLAYWRIGHT_MODULE=/workspace/work/runtime/node_modules/playwright/index.mjs CHROMIUM_PATH=/usr/bin/chromium node apps/customer/tests/home-saved-boundary.browser.mjs` — 24/24 Chromium component-fixture assertions after targeted rider-status failure regression; synthetic API only.
- `npm run build --workspace howdi-customer` — passed; existing >500 kB chunk warning remains.
- `git diff --check` — passed.

## Acceptance boundary

These tests execute the React components and handlers in Chromium with synthetic responses. They do **not** prove authenticated persistence, the current server’s conditional support-route availability, cross-device session revocation, account privacy enforcement, or release acceptance. No authenticated disposable API credentials/environment were available in this execution. No authenticated item is marked `VERIFIED_WORKING`.
