# CW2 Admin Role Review Functional Closure

**Branch:** `cw2/admin-role-review-closure-20261128`  
**Base:** `0cc292b0ebdda004b18383c37a7798f7a520df87`  
**Scope:** Admin-owned role application review UI only. No shared shell, backend, database, or hosting files changed.

## Source/API reconciliation

The existing Admin `RoleVerification` screen consumes Codex's V8 role application API. The compatible public reference in the Admin DTO is `public_key` in the `RAP-` family; it is not a numeric database ID. The screen now reads queue rows from `GET /api/admin/v8/roles/applications?status={status}&role={role}`, then loads the selected record from `GET /api/admin/v8/roles/applications/{RAP-reference}`. Review decisions use `POST /api/admin/v8/roles/applications/{RAP-reference}/decide` with `{ decision, reason }`.

Codex's source contract is branch `codex/c28-role-status-references-20261128`, commit `e1a670bd1ee043750846a934ad351b3e6ae5db68`, in `backend/learn-v8.cjs` and `docs/handover/C28-ROLE-STATUS-API-20261128.md`. The queue supports `submitted`, `info_requested`, `approved`, and `rejected`; each response is capped at 100 rows and has no cursor/offset. Decisions are only valid for `submitted`; the API accepts `approve`, `reject`, and `request_info`, with a 5–600 character reason required for the latter two. The returned application history supplies the audit event.

## Implemented behavior

- Public-reference detail fetch and response/reference validation; no fallback to internal IDs.
- Server-backed status and role filters; search, applicant-name/submitted-date sorting, and ten-row pagination within the returned API snapshot.
- Queue refresh, detail refresh, stale-session fencing, loading/empty/denied/expired/unavailable/error states, and retry controls.
- Explicit in-page confirmation before decisions, reason validation, state-conflict messaging, and audit feedback only when the response confirms the reference, expected status, and Admin audit event.
- An approved application is described only as approved. The API detail DTO does not include an active-grant confirmation, so this screen does not claim workspace activation.

## Existing contract boundaries / blockers

- Server-wide pagination, search, and arbitrary sort are not supported by the V8 API. UI controls operate on the returned snapshot; the response cap is disclosed at 100 rows. Codex would need to add an authorized cursor/count contract for complete large-queue traversal.
- The V8 application-decision route has no `suspend` action. Suspension must remain in a separate active-role grant contract and is not offered here.
- The V8 decision response does not expose a verified active role-grant object/status. A separate server-confirmed grant read is needed before an Admin UI can claim activation.
- Codex documents Vendor and Worker public-reference detail/status paths, but their legacy queue DTOs still expose numeric list IDs and their status transition contract is distinct. This branch contains no Vendor/Worker review screen to migrate. Antigravity should not route those records through the V8 `RAP-*` queue.
- Organisation review remains on its distinct tenant `public_code` contract; that code is not represented as an application or membership reference here.
- Browser evidence uses synthetic API responses. No authenticated Admin session, PostgreSQL acceptance, or live role-grant verification was performed.

## Antigravity integration

Cherry-pick the isolated CW2 commit onto the current Admin integration candidate after checking the `RoleVerification.jsx` path for newer ownership changes. Preserve the existing shared client passed as `createClient`; no router or shell change is required. Run the Admin build and the focused `role-review-contract.test.mjs` plus mounted browser scenario. Keep this branch unmerged until independent integration and authenticated API verification.

## Verification and evidence

- `node --test apps/admin/tests/role-review-contract.test.mjs` — **4/4 passed**.
- `npm run build` in `apps/admin` — **passed**.
- `role-review-mounted.browser.mjs` — **10/10 synthetic scenarios passed** at 390, 768, 1280, and 1440 px. It exercises search/empty, role filter, sort, pagination, detail retry, all three supported decisions, confirmation/reason validation, audit readback, no activation claim, unavailable/retry, denied, expired-session sign-out, 44px action targets, and no horizontal overflow. Keyboard confirmation was sent with Enter.
- `git diff --check` — **passed**.
- These mounted-browser fixtures are synthetic and are not authenticated Admin or PostgreSQL acceptance.

Screenshot gallery (same synthetic queue snapshot, captured from mounted Admin React):

| Viewport | Capture |
| --- | --- |
| 390px | [role-review-390.png](evidence/cw2-admin-role-review-closure-20261128/role-review-390.png) |
| 768px | [role-review-768.png](evidence/cw2-admin-role-review-closure-20261128/role-review-768.png) |
| 1280px | [role-review-1280.png](evidence/cw2-admin-role-review-closure-20261128/role-review-1280.png) |
| 1440px | [role-review-1440.png](evidence/cw2-admin-role-review-closure-20261128/role-review-1440.png) |

The full synthetic scenario receipt is [results.json](evidence/cw2-admin-role-review-closure-20261128/results.json). Screenshots contain only visibly synthetic fixture applicants.

## Changed files

- `apps/admin/src/screens/RoleVerification.jsx`
- `apps/admin/src/role-review-contract.mjs`
- `apps/admin/tests/role-review-contract.test.mjs`
- `apps/admin/tests/role-review-mounted.browser.mjs`
- This handoff document and the four screenshots plus scenario JSON under `docs/handover/evidence/cw2-admin-role-review-closure-20261128/`.
