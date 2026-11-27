# W28-03 / W28-04 Role Queue Handoff

**Date:** 28 November 2026  
**Owner:** CW2  
**Status:** Source implemented; synthetic UI checks passed; authenticated Admin acceptance remains pending.

## Source reconciliation

- Prior Admin source: `cw2/admin-frontend-integration-20261127` at `0cc292b0ebdda004b18383c37a7798f7a520df87`.
- Latest Customer candidate: `release/candidate-20261127` at `f30b81a3527710acd1ffe87b1c9a9850345ad1cd`.
- The candidate is one commit ahead of the Admin branch's base `cc245e303ce23d7c0756f2e758395e84000fc4ce`; its seven changed files are Customer onboarding and the approved Home-preferences implementation. It does not modify Admin files.
- Reconciliation merge: `863183064824c3e0f366a4a42d0bc581c2b5db37` on `cw2/w28-reconciled-20261128`; both source lines are preserved.
- Implementation branch: `cw2/w28-03-04-role-queues-20261128`, based on the reconciliation merge. The existing `cw2/admin-frontend-integration-20261127` branch remains untouched.

## Packet evidence and behavior

| Packet | Existing source and behavior | Implemented in this patch | API-backed behavior | Blocked / not claimed |
|---|---|---|---|---|
| W28-03 | `apps/admin/src/screens/RoleVerification.jsx` displayed only `submitted` applications, grouped role tabs from the loaded page, with no queue search, role filter, sort, or refresh control. | Status navigation for the four statuses exposed by the API; role filter; search and sort across the current loaded page; refresh; empty, denied, loading, offline, invalid-response and retry states. | `GET /api/admin/v8/roles/applications?role=&status=` from `backend/learn-v8.cjs`; the server returns grouped counts and at most 100 records. | `assigned`, `active`, `suspended`, and `expired` queues, server pagination, and server-side search/sort are absent from this endpoint. UI does not imply they exist. |
| W28-04 | Existing detail view showed returned application fields, missing required fields, history, and approve/reject/request-info buttons. It had no decision confirmation. | Added inline confirmation, server-provided reason-text suggestions, reason validation, and response-status verification before showing a recorded decision. Retained the existing public application key and hidden-contact behavior. | Existing `GET /api/admin/v8/roles/applications` response includes `fields`, `missing`, `history`, and `reject_templates`. Existing `POST /api/admin/v8/roles/applications/{RAP}/decide` accepts `{decision, reason}` for `approve`, `reject`, or `request_info`; the screen refreshes after a server-confirmed matching status. | The API has no structured reason-code field and returns no document attachments. No document view, structured reason code, active/suspend action, or client-side role grant was invented. Server authorization remains authoritative. |

The role queue contract currently supports only Teacher, Institute/College, and Startup applications. Vendor, Worker, Rider, School and other role lifecycles must use their separate verified APIs. This patch does not combine their statuses into the Learn role queue.

## Changed files

- `apps/admin/src/screens/RoleVerification.jsx`
- `apps/admin/src/screens/role-queue.mjs`
- `apps/admin/src/styles.css` (Admin-local responsive queue controls only)
- `apps/admin/tests/role-queue-contract.test.mjs`
- `apps/admin/tests/role-queue-mounted.browser.mjs`
- `apps/admin/docs/evidence/w28-03-04-role-queues/` (8 responsive Light/Dark captures, one confirmation capture, results and checksums)
- This handoff report.

No `apps/admin/src/App.jsx`, Customer shell, shared navigation, theme variables/engine, backend, database, authentication adapter, deployment, or protected branch files were edited by the implementation patch.

## Verification

- Focused contract tests: **3 passed, 0 failed**.
- Mounted React/Chromium scenarios: **12 passed, 0 failed**. Covers 390/768/1280/1440px in Light/Dark, status queues, keyboard activation, filter/search/sort, confirmation/cancel, reason validation, API decision payload and response, 409 conflict, offline retry, denied state, session switch fencing, overflow, and minimum touch targets.
- Admin production build: **53 modules transformed; build passed**.
- Browser/API tests used synthetic staff identities and synthetic application fixtures. They are not authenticated backend or staff-login acceptance.

Screenshots and `role-queue-results.json` are stored in `apps/admin/docs/evidence/w28-03-04-role-queues/`. `SHA256SUMS` lists their checksums.

## Antigravity integration

The existing route `roles` already mounts `RoleVerification` and passes the scoped `createClient` plus route `params`. Keep that mount and session-bound transport. No host router change is required. Integrate this patch by its Admin-local files only; do not replace `App.jsx` or the shared shell. Confirm the deployed Admin bundle SHA and test with an authorized staff account before treating any application decision as live acceptance.

## Remaining packets and release gates

This commit closes only the API-backed portions of W28-03 and W28-04. Admin W28-01 source remains on the previously published Admin branch. Real staff authentication, MFA and permission acceptance remain blocked by Issue #140. W28-02 and W28-05 through W28-14 are not claimed complete by this patch. Money remains disabled; no protected merge, migration, deployment, or payment activation occurred.
