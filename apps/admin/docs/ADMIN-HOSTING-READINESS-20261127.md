# HOWDI Admin frontend handoff — 27 November 2026

## Status

The native `apps/admin` frontend builds successfully and passed synthetic mounted-browser verification on the integration candidate. This is a handoff for controlled integration. It is not live staff-authentication, PostgreSQL, production-host, or release acceptance.

## Source and visual baseline

- Feature branch: `cw2/admin-frontend-integration-20261127`
- Source base: `cc245e303ce23d7c0756e2f758395e84000fc4ce` (`release/candidate-20261127`)
- The branch preserves the existing AD00–AD06 Admin composition, visual tokens, routes, and navigation. Changes are limited to Admin-owned source, styles, tests, and this handoff note.
- Design records: `ADM-MASTER-001` in the Admin Visual Proof ledger; `ADMIN-VISUAL-002`, AD01–AD06, and AJ01–AJ07 in the Spark Visual Approval Ledger. The archived PDF reference is `ADMIN-VISUAL-002` (SHA-256 `2c7a10f62a38142b28452242c5ee2c9e1bc05df5a438b1ec0976c40bce67ff5e`). The historical Batch A prototype is not the active native shell and was not imported.

## What changed

- Navigation visibility and direct route checks now use the current staff grant response. Protected screens stay denied while permissions are loading or unavailable. Scoped staff-read access is handled separately from platform-only views.
- Mobile navigation closes with Escape, traps keyboard focus within the open drawer, restores focus to its trigger, and excludes the closed drawer from keyboard navigation. Theme selection preserves the current route and query state.
- Search appears active only on screens with a supported loaded-record search. Other pages keep an explicitly unavailable, disabled search control.
- The authenticated request transport uses no-store behavior, fences stale results across session changes, and distinguishes session expiry from an invalid step-up code. Step-up verification uses the current staff session. A protected action is never submitted again automatically; the staff member explicitly retries it.
- Staff invitation and permission controls require matching grants, scope, target status, and target identity. The Founder-specific lifecycle grants remain separate.
- Boost approvals and campaign lifecycle actions use distinct review/manage grants, retain current-record context, validate returned status before confirmation, and disclose the limit of the available search/result contracts.
- Support Cases validates the case and event response, filters only loaded IDs/references, scopes write controls to the current assignment and status, isolates notes by selected case, and requires matching server confirmation before showing success.
- The seven-column account directory retains readable column widths on phones in a labelled, keyboard-focusable horizontal scroll region instead of collapsing text into narrow letter stacks.
- Responsive Admin CSS changes are local to `apps/admin`.

## Backend roles and frontend behavior

The backend role identifiers are `founder`, `super_admin`, `operations`, `support`, `finance`, and `reviewer`. There is no `manager` role identifier; the closest existing role label is `operations`. A role label alone grants no permission. Each screen depends on the exact current grant and its scope.

The Overview is shared. Each metric is loaded only when the current staff member has its required global grant; otherwise it shows no access or no service without sending the request. The menu follows the same rule. The browser checks used explicit synthetic grants to exercise authorized screens, then tested organization-scoped `operations`, `support`, `finance`, and `reviewer` sessions against platform routes. Those routes remained hidden or denied before data requests.

The source backend defines the HPay oversight, support queues/cases, Learn overview, masked user records, and several operational dashboards as platform-scope services. Organization-scoped role templates cannot hold global grants. Consequently, an organization-scoped Finance staff account cannot open the platform HPay overview, and Operations/Manager or Support users cannot open platform-only queues unless an authorized global grant is actually returned. The UI does not infer access from the role name or bypass that backend policy. Codex/Antigravity should resolve any desired organization-level dashboard with an approved, organization-filtered API and authorization policy.

Organisation review has a separate identity gap. `backend/org/org-admin-api-v1.cjs` authorizes `org_reviewer`, `org_supervisor`, and `org_auditor` roles. Its source states that mapping individual Admin staff to those roles is not implemented; configured mappings only work for test identities in development/test mode. The synthetic browser fixture exercises the presentation only. A secure staff-to-Organisation-role mapping and live API acceptance are required before the real Admin staff can use this screen.

Money actions remain disabled. HPay rehearsal remains fixed synthetic-only and is labelled as such. No refund, payout, payment, database, or provider operation was enabled.

## Verification evidence

- Production build: `npm run build -w apps/admin` — passed. Vite emitted `apps/admin/dist`.
- Admin automated tests: **62 passed, 0 failed** when the unrelated archived Shop/Learn fixture test is excluded.
- Full Admin test discovery: the same 62 tests passed; `apps/admin/tests/shop-learn-live.test.mjs` failed before assertions because `backend/tests/shop-learn-protected-fixture.cjs` cannot apply `docs/handover/shop-learn-final/vendor-catalogue-atomic.patch` at `backend/server.js:9938`.
- Baseline reproduction: the fixture failure was rerun at the clean source base `cc245e303ce23d7c0756e2f758395e84000fc4ce`. The relevant backend and archived patch files are byte-identical to the feature branch; this failure is not from the Admin changes.
- Mounted browser: **27/27 scenarios passed**, zero page errors and zero unexpected external requests. The built Admin was mounted at `/admin/` with same-origin API interception. Scenarios cover 390, 768, 1280, and 1440 px, Light/Dark, navigation, filters, search, staff grant scopes, Support case ownership, sign-in/MFA/expiry, and explicit step-up retry.
- Browser identities, grants, API responses, and writes were synthetic. No real Admin credentials, staff session, MFA device, or PostgreSQL-backed API was available. No screenshot or browser fixture demonstrates authenticated acceptance.

The handoff package includes the `browser-final` screenshot gallery, `browser-results.json`, and `run.log`.

## Controlled integration checklist for Antigravity

1. Integrate this branch only after comparing its source base with the current release candidate. Preserve newer source and keep the branch unmerged until the separate release gate is satisfied.
2. Build Admin as its own restricted application on the existing separate `admin.howdi.in` origin. Keep the Admin frontend separate from the Customer App shell.
3. Route same-origin `/api/*` requests to the authorized backend before any SPA fallback. Preserve request method/body and `x-howdi-admin-token`; do not turn API redirects or HTML fallback responses into successful API results.
4. Keep protected HTML and API responses uncached in line with the Admin deployment runbook. Hashed static asset caching must follow the approved hosting policy.
5. In an approved isolated staging environment, verify real staff login, MFA enrollment/challenge, session expiry/revocation, per-account grants, organization scope, 403 and unavailable recovery, and the exact screens intended for each role.
6. Verify finance is read-only and `MONEY_DISABLED=true`; do not use this package to enable financial operations or migrations.
7. Record the deployed source SHA and browser results only after separately authorized deployment. Keep Cloudflare/DNS and production routing unchanged until then.

## Outstanding blockers

- Real authenticated browser acceptance with PostgreSQL-backed staff identities, grants, MFA, and session revocation is pending.
- There is no tested production or staging Admin origin in this handoff. The hosting steps above are preparation only.
- The existing role model/API combination does not currently provide organization-filtered versions of the platform dashboards noted above.
- Organisation review's staff-session-to-`org_reviewer`/`org_supervisor`/`org_auditor` mapping is not available outside test/development, so that workflow lacks live authenticated Admin integration.
- The archived Shop/Learn source fixture fails against the current server baseline and needs its owning team to refresh or retire it.
- No actual Manager role exists in the backend role contract; use of `operations` as Manager needs product/authorization-owner confirmation.
