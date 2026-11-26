# HOWDI R3 Phase 1 role draft privacy

26 November 2026 · CW2

Founder approval covers the P0 privacy correction from audit commit `8fbb48bd922212729fbbc003ede03762822b9711`. The isolated branch is `cw2/r3-role-draft-privacy-20261126`.

## What changed

- The native role form clears its details and subtype when the parent changes. Switching Teacher ↔ Student also clears the two detail fields. The visible labels and radio options are unchanged. Text labels now focus their associated fields. Arrow keys move from the focused radio, Home and End move to the endpoints, and native Space selects.
- The app supplies its existing verified session boundary to the native portal. The form checks the live browser account and credential before work and checks again before applying a response. Losing the active session removes the private form. An in-flight persona response can't continue it after the account changes.
- The old device-wide role draft is deleted and never read. The current form stores only an encrypted draft in tab storage, scoped to the exact signed-in session. Refreshing the same tab while that session is valid restores it. A new login starts fresh. If Web Crypto or tab storage is unavailable, the draft remains usable in the form and lasts until the form closes.
- The existing persona request still sends only `persona` and `primary`. Successful Organisation and Kisan selections branch from the confirmed result. A pre-existing, account-owned Area step can recover the Kisan branch through the signed-in account's existing onboarding-state endpoint. No ownerless fields are recovered.
- Founder signup, interests, companion and HOWDI Identity source are outside this change. Backend auth, role authorization, PostgreSQL and payment files are outside the patch.

## Review and integration

Cherry-pick the Phase 1 correction commit onto the current integration candidate. The App change is a single prop passing the existing session scope. The remaining code is the native onboarding portal, role form, cache cleanup and draft helper. The correction uses existing Customer APIs and needs no server configuration or schema change.

Before release, the integration owner can run the included browser suite against a Customer build. The suite uses intercepted synthetic identities and API responses. It asserts native privacy, root flow continuity, and an allowed new-account persona submission. Authenticated beta acceptance remains open. Where keyboard behavior passes, it is based on browser interactions and accessible names. A screen reader was not used in this run.

## Verification

- `npm run build --workspace=apps/customer` passed. Vite reported its existing large chunk warning.
- `node --test apps/customer/tests/native-role-draft.test.mjs apps/customer/tests/handle-session-mounted.test.mjs apps/customer/tests/zen-routes.test.mjs backend/tests/my-howdi-role-application-policy.test.cjs` passed 15 tests with zero failures or skips. The routing suite reported 21 internal checks.
- `apps/customer/tests/native-role-draft-privacy.browser.mjs` passed all nine scenarios at 390 × 844, 768 × 1024, 1280 × 800 and 1440 × 900. The screenshots capture same-session refresh, clean Account B fields and Founder Identity. A second browser tab signed in as B while A's tab remained on the original document. The old response was delivered after the switch in all four runs and did not advance the page. Kisan resumed the legacy Area step and Organisation reached its existing registration route at all four widths.
- [Screenshots and browser results](./cw2-r3-phase1-role-draft-evidence/README.md).
