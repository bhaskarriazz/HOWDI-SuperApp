# W28-02 Admin dashboard handoff

**Status:** Implemented; synthetic mounted-browser verified. Live staff acceptance remains pending.

## Source lineage

- Work branch: `cw2/w28-admin-reconciled-20261128`
- Work base: reconciled Customer checkpoint `863183064824c3e0f366a4a42d0bc581c2b5db37`
- Existing Admin branch `cw2/admin-frontend-integration-20261127` at `0cc292b0ebdda004b18383c37a7798f7a520df87` is an ancestor of the reconciled checkpoint. Its Admin application and approved `ADM-MASTER-001` styling remain in place.
- No protected branch, backend source, shared Customer shell, database, deployment configuration, or payment behavior was changed.

## Implemented

The Admin Overview now groups the current staff member's live summaries into Review and Trust, Operations, and Finance and Platform sections. Each tile is shown only when the authenticated global permission grant allows its existing API request. Role names do not grant access. Tiles link by keyboard-accessible anchors to their existing Admin route, and preserve the selected theme.

Existing endpoint and response fields reused:

| Grant | Read | Dashboard summary |
| --- | --- | --- |
| `roles.review` | `GET /api/admin/v8/roles/applications?status=submitted` | `counts.submitted` |
| `boost.read` | `GET /api/admin/boosts` | `counts.pending` |
| `safety.read` | `GET /api/admin/smartview` | returned `reports` list, capped as a lower bound at 100 |
| `support.case.read` | `GET /api/admin/v165c/support` | recent returned `items`, capped at 100 |
| `learn.read` | `GET /api/admin/learn-earn/overview` | `overview.courses.total` |
| `finance.read` | `GET /api/shop/v162d/admin/queues` | returned `disputes` list, capped at 100 |
| `subscriptions.read` | `GET /api/admin/subscriptions` | returned `plans` list |
| `audit.read` | `GET /api/admin/v165c/audit` | recent returned `audit` list, capped at 100 |

No new API or permission contract was introduced. Services unavailable to the current environment retain an unavailable display rather than a fabricated count. The Finance overview remains read-only and keeps `MONEY_DISABLED=true`.

The backend staff role contract includes `founder`, `super_admin`, `operations`, `support`, `finance`, and `reviewer`; it does not define a global `auditor` staff role. The dashboard exposes audit summaries only to a staff session with the actual `audit.read` grant. Organisation auditor authorization remains a separate backend role mapping dependency and is not inferred from the Admin role title.

## Verification

- Admin production build: passed (52 modules; existing Vite chunking is unchanged).
- Focused count-safety tests: 2 passed, 0 failed.
- Built React Admin browser suite: 31 passed, 0 failed, 0 page errors, 0 unexpected requests.
- Viewports covered: 390, 768, 1280, and 1440 pixels. The suite covers Light/Dark Overview screenshots, role-specific grants, no unauthorized finance/support/audit calls, keyboard tile activation, direct routes, loading, empty, unavailable, denied, MFA, step-up, and expired sessions.
- The browser suite uses synthetic staff tokens, grant sets, and same-origin API fixtures. It is not authenticated PostgreSQL or live Admin acceptance.

Evidence files: [`evidence/w28-02`](../../evidence/w28-02/).

## Integration notes and blockers

- Antigravity can integrate the Admin-only files independently. The source branch is based on the reconciled checkpoint, which already contains the existing Admin branch; do not merge the old role-queue worktree as a whole because that queue commit is not in the latest checkpoint.
- The dashboard does not create role grants. An auditor-specific global dashboard requires a supported staff mapping and `audit.read` grant from the backend authorization owner.
- Live staff login, MFA device, permission grants, audit reads, and PostgreSQL-backed service behavior remain to be tested in approved staging.
- No deployment, protected merge, database modification, or payment activation was performed.
