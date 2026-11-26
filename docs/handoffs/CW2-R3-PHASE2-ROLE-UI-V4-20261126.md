# HOWDI R3 Phase 2 — Corrected Full-Page Onboarding Review

**Date:** 26 November 2026
**Owner:** CW2
**Branch:** `cw2/r3-role-ui-v4-20261126`
**Base:** `9648cc1ff3c8254f07f693e18670483107ecb08d`
**Review status:** Previous popup submission **rejected**. This full-page correction is submitted for Founder review; it is **not approved**.

## Correction delivered

- Replaced the centered onboarding dialog and blurred duplicate-app presentation with a dedicated, opaque, scrollable page in the existing HOWDI application.
- Kept the actual shared Customer header, responsive navigation and six production pillar controls visible. The underlying workspace is hidden and inert only while onboarding is active; it is restored after the page is left. Home remains reachable through the HOWDI logo. Spark retains the actual center-highlight state and production icon.
- Kept one reuse of the Founder-approved HOWDI Identity Card on the role and completion screens. The page does not add a second HOWDI brand header or identity system.
- Kept the six current primary role options and their existing persona/API values. Role-specific inputs display in the same flow when a role is selected. On desktop the selection and details use two columns; on mobile they stack. The Teacher/Student radio choice and its existing fields are unchanged.
- Kept Kisan language and location steps and the existing Organisation registration destination. Neither path displays the generic workspace-ready confirmation before its existing completion path.
- Kept backend-confirmed routing: a successful HTTP response advances only if `state.primary_persona` exactly matches the requested persona. The completion card says role review remains subject to the existing approval process.
- Preserved the session-owned encrypted draft, role/subrole clearing, stale-response guards and accessible radio/label behavior from R3 Phase 1. The shared production shell itself is not made inert.

## Changed source and verification files

| File | Purpose |
| --- | --- |
| `apps/customer/src/App.jsx` | Passes a session-bound, server-confirmed persona to the existing workspace completion view and routes its shortcut through existing navigation. |
| `apps/customer/src/components/HowdiAuthPortal.jsx` | Mounts onboarding as a page in the shared shell host, isolates only the covered workspace, and keeps current-session completion gating. |
| `apps/customer/src/components/HowdiOnboardingV2.jsx` | Uses the existing Identity Card; composes role selection and its conditional details as one responsive, accessible page; guards mismatched persona responses. |
| `apps/customer/src/components/native-role-ui-v4.css` | Provides page layout and responsive styles scoped to the onboarding components; leaves global shell tokens and the dock untouched. |
| `apps/customer/src/v8/founder-flow/FounderIdentityCard.jsx` | Extracts the existing Founder Identity Card presentation for reuse without introducing another identity design. |
| `apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx` | Renders the extracted card while retaining the existing Founder Home content. |
| `apps/customer/tests/native-role-ui-v4.browser.mjs` | Captures real Customer React screenshots/videos; checks all role options, current shell, page semantics, responsive geometry and confirmation behavior. |
| `apps/customer/tests/native-role-draft-privacy.browser.mjs` | Extends regression checks to ensure Kisan and Organisation keep their existing completion routes. |
| `docs/handoffs/CW2-R3-PHASE2-ROLE-UI-V4-20261126.md` | This implementation receipt. |
| `docs/handoffs/cw2-r3-phase2-v4-evidence/` | Corrected screenshot gallery, continuous browser recordings, JSON receipts and checksums. |

No backend, database schema, auth adapter, shared shell, payment, or global CSS files were changed.

## Verification receipt

- **Customer build:** PASS; 450 modules. Vite reports the existing large-chunk warning for the main bundle.
- **Focused Node tests:** 15 passed, 0 failed, 0 skipped. Includes encrypted draft ownership/reset and stale-response cases, mounted session handling, route checks and role-application policy.
- **Phase 1 privacy browser regression:** 36/36 checks passed across 390×844, 768×1024, 1280×800 and 1440×900. Covers refresh, unknown-owner cleanup, Student→Seller→Student, Account A/logout/Account B, delayed response protection, Kisan language/location, and Organisation registration.
- **Mounted Customer visual/interactions:** 8/8 viewport/theme runs passed at 390×844, 768×1024, 1280×800 and 1440×900 in dark and light. All six role cards were visible; conditional fields were exercised for Personal, Business/Seller, Worker, Teacher/Student, Kisan and Organisation. No role overlap or horizontal overflow. Mobile Continue stays above the fixed dock after scrolling.
- **Backend-confirmation guard:** PASS; a mismatched persona in a synthetic 2xx response does not advance or display Ready.
- **Accessibility checks:** PASS within the browser runs for keyboard entry/exit, named radio groups and form labels, the real pillar navigation in the accessibility tree, and no hidden/inert shared shell controls.
- **Diff whitespace check:** PASS.

All browser API calls were intercepted by synthetic fixtures. These results establish mounted React behavior only. There was no authenticated live-backend, beta, or production acceptance.

## Founder review evidence

Open the [review gallery](./cw2-r3-phase2-v4-evidence/review-gallery.html) or [evidence README](./cw2-r3-phase2-v4-evidence/README.md). They include the rejected centered-popup comparison, actual shell/header/dock captures, Identity Card crops, all three journey states for every requested viewport and theme, 8 continuous recordings, browser JSON, privacy results and SHA-256 checksums.

The browser fixture carries one synthetic account (`Sam Rivera`, `@sample.a`) through role selection, completed Teacher details and a matching server-confirmed response. The account switch is tested separately. Real authenticated success remains unverified.

## Remaining acceptance gate

Founder visual review is pending. Codex/Antigravity must verify the existing persona API and the final component mount on their accepted integration candidate. This isolated branch has not been merged or deployed. No role approval, Kisan location save, Organisation verification, or live authenticated API result is claimed from the synthetic fixtures.
