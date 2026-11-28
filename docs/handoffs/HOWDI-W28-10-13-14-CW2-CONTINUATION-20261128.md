# HOWDI W28-10 / W28-13 / W28-14 — CW2 Continuation Handoff

**Date:** 28 November 2026
**Branch:** `cw2/w28-10-13-14-continuation-20261128`
**Base:** `3983b21a7ec18345c47c9de8b3b8c18de2fdbc74`
**Owner:** CW2
**Integration owner:** Gemini Antigravity

## Scope and source changes

This continuation verified the mounted Customer React application and fixed one W28-10 screen-level persistence gap. It did not edit protected application shell routing or backend code.

- `apps/customer/src/v8/zen/home/HomeSettings.jsx`: G12 now mirrors text scale and reduced-motion selections into the existing provider's device-scoped preference store, alongside the existing V8 preference record. Theme mode stays in the existing account-local theme store; no server-side theme endpoint was added.
- `apps/customer/tests/w28-10-13-14-fullapp.browser.mjs`: new mounted-app Playwright suite covering the signed-in root/dock, settings, account boundary, Spark, and Learn flows with synthetic identity and API fixtures.
- `evidence/w28-10-13-14/`: JSON receipt, full screenshot set, build log and checksums.

The Settings, shell and API source are existing HOWDI components/contracts. Synthetic browser responses below are not authenticated backend acceptance.

## Verification

- Production Customer build: **PASS**, Vite 8.3.8, 463 modules. Existing large main bundle warning remains.
- Mounted production-preview browser suite: **151 assertions; 149 PASS, 0 FAIL, 2 BLOCKED; 0 uncaught page errors**.
- Root route matrix: 390, 768, 1280 and 1440px in Light and Dark. The six dock labels/order are Connect, Shop, Spark, Move, Work, Learn; Spark remains third; HOWDI logo opens Home; all six pillar routes mount; no horizontal overflow detected.
- My HOWDI: current public handle displays without the synthetic internal account ID; notification save error/retry uses the existing `/api/notifications/preferences/me` contract and account-free payload; local theme/text-scale/reduced-motion restoration; address validation/create/edit/delete through the existing address routes; logout and Account A → Account B isolation in the mounted synthetic session.
- Privacy controls in G21 remain honestly unavailable; the device-only recent-search clear action works without a server write.
- Spark: typed question produces a review draft without submitting an AI/job request; News and gated Learn child views mount. “Open HOWDI Learn” mounts the Learn experience; its page heading does not change the existing `howdiTo=spark` query.
- Learn: catalog search reaches `/api/v8/learn/courses`, shows a real empty state under the fixture, and the path-start action stays disabled without a course.

Run commands from `apps/customer`:

```sh
node node_modules/vite/bin/vite.js build
PLAYWRIGHT=/workspace/work/runtime/node_modules/playwright/index.mjs node tests/w28-10-13-14-fullapp.browser.mjs
```

The suite serves the Vite production build and uses Chromium. Every API and session in the suite is synthetic. No live account, real backend, external provider, or production beta was exercised.

## Blockers for Antigravity

1. **G05 profile edit callback:** On G06 → “Profile & roles” → G05 → “Edit profile”, the existing button leaves G05 mounted but no `ProfileEditorV2` dialog appears. `App.jsx` mounts that editor inside the Connect branch while `G05` is mounted in the Home branch. Reconcile the existing editor mount/route so the native account entry opens the same editor; do not create a second editor. The browser proof is `evidence/w28-10-13-14/screenshots/myhowdi/g05-profile-editor-callback-unavailable-390-light.png`.
2. **My HOWDI header destination:** The visible `.fhv-account` “My HOWDI” control dispatches `profile`, which resolves to G05. The G06 My HOWDI dashboard is the separate `account` destination. The actual shell-to-route mapping is protected/shared; route the control to the approved account dashboard in Antigravity's integration patch. See `myhowdi/header-myhowdi-control-routes-g05-390-light.png`.
3. **High contrast restore:** V8 stores `highContrast=true`, but the shared `CrossPillarThemeProvider` reapplies `data-contrast="normal"` on reload. G12's local feature screen cannot correct that shared theme authority. Antigravity should add the preference to the existing device-scoped theme store/provider and pass it through to `applyThemeToDom`; keep it independent from Light/Dark mode. No backend change is needed.
4. **Privacy and live account acceptance:** G21 currently reports audiences and custom lists unavailable. Live profile, notification and address persistence, real account-switch security, role permissions, privacy writes and authenticated session behavior remain unverified because this run used route-intercepted synthetic data.
5. **Coverage limits:** The exercised Learn fixtures were empty, so cursor pagination did not occur. No real 401/403 or expired-session response was exercised in this continuation. Root direct links and UI routing work under the synthetic session; the Spark-to-Learn view mounts but retains the Spark query string.

## Evidence

- Full machine-readable receipt: [`verification.json`](../../evidence/w28-10-13-14/verification.json)
- Screenshot index: [`README.md`](../../evidence/w28-10-13-14/README.md)
- Checksums: [`SHA256SUMS`](../../evidence/w28-10-13-14/SHA256SUMS)

Representative screenshots:

- [390px Home, Light](../../evidence/w28-10-13-14/screenshots/root/home-390-light.png)
- [768px Home, Dark](../../evidence/w28-10-13-14/screenshots/root/home-768-dark.png)
- [1440px Connect, Light](../../evidence/w28-10-13-14/screenshots/root/connect-1440-light.png)
- [1440px Spark, Dark](../../evidence/w28-10-13-14/screenshots/root/spark-1440-dark.png)
- [390px My HOWDI accessibility settings](../../evidence/w28-10-13-14/screenshots/myhowdi/g12-accessibility-390-dark-after-refresh.png)
- [390px Account B after switch](../../evidence/w28-10-13-14/screenshots/myhowdi/account-b-after-switch-390-light.png)
- [390px Spark query draft](../../evidence/w28-10-13-14/screenshots/spark/sp01-query-review-draft-390-light.png)
- [390px Learn empty course path](../../evidence/w28-10-13-14/screenshots/learn/l02-empty-learning-path-390-light.png)

## Governance

No backend, protected shell route, navigation, payment, migration, merge or deployment changes were made. `MONEY_DISABLED=true` remains untouched. School PR #137 and the prior W28 handoff commit remain separate and unchanged. This branch is an integration-ready CW2 source/evidence patch, not release acceptance.
