# HOWDI W28 CW2 → Gemini Antigravity Integration Handoff

**Date:** 28 November 2026
**Owner:** Codex Workspace 2
**Final integration and hosting owner:** Gemini Antigravity
**Branch:** `cw2/w28-admin-reconciled-20261128`
**Reconciled base:** `863183064824c3e0f366a4a42d0bc581c2b5db37`
**Customer candidate included at reconciliation:** `f30b81a3527710acd1ffe87b1c9a9850345ad1cd`

**Implementation/evidence tip before this handoff commit:** `11c200b108069a7f4cc57d352a2541c88ed96c7c`. The handoff commit itself is the next commit on this isolated branch; the delivery receipt supplies the final branch SHA.

This handoff describes implementation evidence only. It does not grant visual approval, authenticated acceptance, merge, migration, release, or hosting authorization.

## Lineage and integration method

The original Admin branch `cw2/admin-frontend-integration-20261127` at `0cc292b0ebdda004b18383c37a7798f7a520df87` is an ancestor of the reconciled base. The then-current Customer candidate was reconciled at `863183064824c3e0f366a4a42d0bc581c2b5db37`; it did not change Admin files. CW2 then applied the Admin queue and domain changes on this isolated branch. The School PR #137 and Spark PR #138 are separate and remain unchanged.

Key CW2 source commits on this branch:

| Commit | Scope |
| --- | --- |
| `2d69a3d0e9c656197efc501176ed654528a51363` | W28-02 permission-aware Admin dashboards |
| `67426d9315b0bf1abb3c004ea8497ccdb912cf0e` | W28-03/04 API-backed Admin role queues and review confirmations |
| `f43a497751551d25350e50aab5d96ce8f868322d` | W28-05 vendor draft/session failure correction |
| `94beb5d964a25e7841b6b733beedb5cefafa4911` | W28-06 worker session-boundary correction |
| `913c51da59c7185e84f2703a79174eff632e5602` | W28-07 rider/driver session-boundary correction |
| `377bbe8f2f63548d4625cacd328e9da540298048` | W28-11 My HOWDI role/application status separation |
| `8120d282389bd7ba8c11ac0abb1bb42328df88aa` | W28-12 fail-closed account preference persistence |

The Admin queue source was cherry-picked by commit; no old feature worktree was merged wholesale. Reconcile against the *current* release candidate before integration. Preserve the branch base and apply only source commits whose changes are still missing; do not replace a newer candidate with this branch.

## Packet register

“Fixture verified” means the React/browser or API boundary ran with synthetic identities/responses. It does not mean authenticated production or staging acceptance. “Existing” means source already present in the reconciled candidate; this handoff does not claim fresh implementation.

| Packet | Status | Source / evidence | Limits and owner action |
| --- | --- | --- | --- |
| **W28-01 Staff login, MFA, step-up, expiry** | Existing; fixture verified | `apps/admin/src/SignIn.jsx`, `apps/admin/src/StaffStepUp.jsx`, `apps/admin/src/live.js`; `evidence/admin-final/staff-sign-in-390-light.png`, `staff-step-up-1280-light.png`, `evidence/admin-final/browser-results.json` | Sign-in, MFA/recovery/enrolment, step-up, expiry, retry, and denial were exercised only with synthetic staff/API fixtures. Real staff/MFA acceptance and hosting attestation are blocked by issue #140. |
| **W28-02 Permission-aware command centre** | Implemented; fixture verified | `apps/admin/src/screens/Dashboard.jsx`, Admin-local CSS and tests; `apps/admin/W28-02-DASHBOARD-HANDOFF-20261128.md`; `evidence/w28-02/`, `evidence/admin-final/` | Uses existing route/grant contracts. A global Auditor role is not present; audit cards require actual `audit.read`. Live grant/API acceptance remains outstanding. |
| **W28-03 Application queues** | Implemented for API-supported states; fixture verified | `apps/admin/src/screens/RoleVerification.jsx`, `role-queue.mjs`, Admin-local CSS; `apps/admin/docs/W28-03-04-ROLE-QUEUE-HANDOFF-20261128.md`; `apps/admin/docs/evidence/w28-03-04-role-queues/` | Current endpoint provides `submitted`, `info_requested`, `approved`, and `rejected` across a limited page. Assigned/active/suspended/expired, server pagination/search/sort are not exposed. UI leaves these unavailable. |
| **W28-04 Applicant review** | Implemented for existing decision API; fixture verified | Same source/evidence as W28-03 | Confirmation, returned reason text and server response validation are implemented. No document attachments or structured reason-code contract exists; no role grant is created by the UI. Authenticated Admin decision acceptance remains pending. |
| **W28-05 Vendor onboarding** | Implemented; fixture verified | `apps/customer/src/v8/zen/roles/ZenBizA.jsx`; `apps/customer/W28-05-VENDOR-ONBOARDING-HANDOFF-20261128.md`; `evidence/w28-05/` | Uses existing role, vendor draft, submit and profile routes. Real authenticated draft/review/storefront acceptance remains pending; storefront requires server role grant/active profile. Payout remains preview-only. |
| **W28-06 Worker onboarding** | Implemented; fixture verified | `apps/customer/src/v8/zen/work/ZenWorkWorker.jsx`; `apps/customer/W28-06-WORKER-APPLICATION-HANDOFF-20261128.md`; `evidence/w28-06/` | Existing five-step API flow and approved-only desk preserved. Browser evidence is synthetic; the existing full Zen shell test does not reach W09. |
| **W28-07 Rider/driver** | Implemented; fixture verified | `apps/customer/src/v8/zen/move/PartnerScreens.jsx`, `moveCore.jsx`; `apps/customer/W28-07-MOVE-DRIVER-APPLICATION-HANDOFF-20261128.md`; `evidence/w28-07/` | Existing M09/M10 application and approved-only desk preserved. No live application, dispatch, availability, or database acceptance. |
| **W28-08 School/institute operations** | Existing; focused regression verified | `apps/customer/src/v8/zen/learn/CampusScreens.jsx`, `CollegeScreens.jsx`, `SchoolShared.jsx`, `SchoolMore.jsx`, `schoolApi.js`; `apps/customer/tests/howdi-school-journeys.test.mjs`, `howdi-school-education-complete.test.mjs`, `school-auth-session-mounted.test.mjs` | The existing School workflows cover permitted setup, staff/student records, attendance, homework, notices/results and school-scoped states. The selected regression run passed 20/20 with fixture/contract evidence; no new School implementation or PR change was made. Live tenant permissions/data and complete school lifecycle still need authenticated acceptance. |
| **W28-09 Teacher/Student/Guardian** | Existing; focused regression verified | Same School files and tests as W28-08 | Existing invitations, memberships, guardian links/consent and restricted views are reused. Minor-data consent and cross-account/tenant boundaries need real approved identities and backend acceptance; no new invitation or permission endpoint was invented. |
| **W28-10 My HOWDI profile/settings** | Existing; partial fixture verification | `apps/customer/src/v8/zen/home/HomeAccount.jsx`, `HomeMore.jsx`, `HomeSettings.jsx`, `apps/customer/src/v8/zen/account/ThemeStudio.jsx`; `evidence/w28-10/verification.json`, related screenshots in `evidence/w28-11/` | No visual redesign. Focused theme/account/notification and session-boundary fixtures passed; the packet did not re-test every profile, address, accessibility, privacy and security control. One optional render-only check skipped because `esbuild` is unavailable. No live setting persistence acceptance. |
| **W28-11 Roles and applications** | Implemented; fixture verified | `apps/customer/src/v8/zen/home/HomeAccount.jsx`, role status components/helpers; `apps/customer/W28-11-MY-HOWDI-ROLE-STATUS-HANDOFF-20261128.md`; `evidence/w28-11/` | Public capabilities are separated from applications and pending states. Existing status APIs do not supply a public application reference or all normalized domain states. A full mounted-shell 1280px return-to-My-HOWDI path failed to find the Roles shortcut; Antigravity should verify the shell handoff before acceptance. |
| **W28-12 Signup/login/preferences/session** | Targeted correction implemented; fixture verified | `apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx`, `apps/customer/tests/founder-auth-flow-source.test.mjs`, `apps/customer/tests/founder-preferences-session.browser.mjs`; `evidence/w28-12/` | Pillar/companion preferences now remain in memory until the existing account-scoped `GET/PUT /api/customer/home-preferences` returns success; there is no shared localStorage draft and continuation is disabled/blocked on load or save failure. Current candidate has only fixture/source acceptance. A live account test needs the preference table/service to exist and a disposable authenticated account. |
| **W28-13 Remaining 10X flows** | Partial; selected child flows fixture verified | `apps/customer/tests/browser/10x-child.browser.cjs`; `evidence/w28-13/10x-child/`, `evidence/w28-13/10x-root/status.json` | Eight responsive/theme combinations passed for existing Connect post controls, Shop variant/server validation, Move focus/safety and Work missing-worker states. The root signed-in navigation check is blocked because the test had no authenticated session and correctly redirected to `/welcome`. Spark and Learn child behavior and a signed-in six-pillar journey are not claimed covered by this W28 evidence. |
| **W28-14 Microflows/regression evidence** | Partial; focused available regressions passed | `evidence/w28-14/regression-results.json`, `evidence/w28-14/SHA256SUMS` | The listed focused suites passed; this is not an exhaustive click-through of every control in every screen and is not full 20X acceptance. Remaining authenticated root navigation, provider gates, pagination/service contracts and broader integrated-device journeys remain open. |

## Test and build receipts

The result breakdown is in `evidence/w28-14/regression-results.json`. Summarized:

- Admin consolidated mounted browser: **31/31**, zero page errors and zero unexpected requests (synthetic staff/API fixtures).
- Admin role queue contract + browser: **15/15** (3 contract + 12 mounted scenarios; synthetic).
- School journey/auth regressions: **20/20** (fixture/contract).
- My HOWDI tests: **24 passed, 0 failed, 1 skipped**; notifications browser **14/14**; account/session boundary browser **32/32**.
- Customer auth/onboarding source/API tests **15/15**, mounted handle/session checks **2/2**, preference failure/recovery **7/7** (synthetic).
- Existing 10X child flows: **8/8** matrix combinations; signed-in root route proof is **blocked**, not passed.
- Admin production build passed after W28-02 through W28-04 (53 modules). Customer production build passed (463 modules; existing large-chunk warning remains).

No run establishes live staff or customer authentication, Firebase delivery, PostgreSQL persistence, real role approval, payment behavior, or hosted acceptance. In one My HOWDI suite, the optional G20/G21 render check was skipped because `esbuild` was unavailable.

Evidence checksums are stored beside the new capture sets in `evidence/admin-final/SHA256SUMS`, `evidence/w28-10/SHA256SUMS`, `evidence/w28-12/SHA256SUMS`, `evidence/w28-13/SHA256SUMS`, and `evidence/w28-14/SHA256SUMS`. Verify with `sha256sum -c <path>` from the repository root.

## API and authenticated blockers

1. **Issue #140:** no approved live staff sign-in/MFA test environment or hosting attestation was available for Admin acceptance.
2. **Admin review API:** no assigned/active/suspended/expired queue, server pagination/search/sort, returned document attachments, or structured reason-code contract. Supported queue operations only are exposed; CW2 did not fabricate missing states.
3. **Auditor:** no global Auditor staff role mapping is defined. Audit summaries are shown only from an actual `audit.read` grant.
4. **Customer preferences:** the existing home-preferences service/table must be present in the approved runtime. A successful fixture response does not prove production persistence.
5. **Role and school flows:** real authorized identities, tenant membership, verification, review, and approved role grant behavior require Antigravity/Codex's approved disposable environment.
6. **W28-13:** a valid approved signed-in session fixture is needed for the native root route and dock test; Spark/Learn are not represented by the limited child-flow matrix.
7. **Commerce:** checkout remains preview-only while `MONEY_DISABLED=true`. No money operation was enabled.

## Files touched by the final evidence and W28-12 correction

W28-12 source/test files:

- `apps/customer/src/v8/founder-flow/FounderOnboardingHome.jsx`
- `apps/customer/tests/founder-auth-flow-source.test.mjs`
- `apps/customer/tests/founder-preferences-session.browser.mjs`
- `evidence/w28-12/`

Cross-packet regression harness/evidence additions are in the separate commit `11c200b108069a7f4cc57d352a2541c88ed96c7c`. They do not change production behavior. W28-02 through W28-11 implementation files and handoffs are listed above and in their individual packet reports.

The complete baseline-to-branch changed-path list is `docs/handoffs/HOWDI-W28-CHANGED-FILES-20261128.txt`.

## Integration boundaries

- Gemini Antigravity owns the actual shared React route/shell integration, integrated visual review, staging/hosting preparation and release workflow.
- Preserve six-pillar navigation, frozen Customer visuals, existing role approval policy and current session boundaries.
- Apply only the focused component/route files listed per packet. Do not replace shared `App.jsx`, `ZenHost.jsx`, the global theme/navigation or backend source.
- Keep School PR #137 draft, unchanged, and unmerged. Keep Spark PR #138 and its navigation/design gates unchanged.
- Do not apply migrations or alter databases. Keep `MONEY_DISABLED=true`.
- No merge into a protected branch, deployment, Cloudflare/DNS change, or payment activation was performed or authorized by this handoff.
