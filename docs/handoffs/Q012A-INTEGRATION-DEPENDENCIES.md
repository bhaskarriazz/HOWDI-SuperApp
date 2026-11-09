# Q-012A — Integration dependencies (review closure, 3 Nov 2026)

Branch `claude/q012a-site-studio`. Preserved checkpoint: `82f87c6` (independent correction review: PASS). This file only records what
the Q-012A frontend needs from outside the branch before it can work against a real backend. Nothing here was merged,
cherry-picked, migrated or run against PostgreSQL. Q-007 remains HOLD.

This branch's backend is Codex `136167f`. The Codex commits below were read with `git show` / `git diff` only.

| # | Dependency | Source | On this branch? | Frontend that needs it | Effect until integrated |
|---|---|---|---|---|---|
| 1 | Website Studio API (`/api/v8/org/web/studio/*`: `GET` catalogue, draft, drafts, versions; `POST` drafts, drafts/save, versions, versions/restore) | Codex `0194dcd755434e2d9e7043a7b6b4abe4e064f8d3` (`org-website.cjs`, `org-routes-v8.cjs` body limit) | No | Site Studio (`siteStudioApi.mjs` and every WEB/WBD screen) | Every Studio call gets 404 on this branch's backend. Evidence is the Studio contract double only. |
| 2 | Migration 0034 `org_web_studio_drafts` (up and down) | same commit `0194dcd` | No (branch migrations end at 0033) | Storage behind dependency 1 | Studio drafts and versions cannot persist. Running it is a founder-gated database step; not done. |
| 3 | `can_manage` on `GET /api/v8/org/branches` | Codex `cbe509b` (`org-routes-v8.cjs`; ancestry includes `0194dcd`) | No | STR001 / ORG006 / OAD003 branch management | Fail-closed: the real backend sends no `can_manage`, so branch management is hidden for every role, including owners. |
| 4 | Caller capabilities per organisation (`capabilities` map on `GET /api/v8/org/spaces`) | Requested in `Q012A-CAPABILITY-CONTRACT-REQUEST.md`; **not delivered** by Codex | No (does not exist anywhere yet) | All CRM, POS, store, grocery and membership write controls (reader ready: `orgCapability.mjs`) | Write controls are shown to every role and refused by the server in words. Permission is never inferred from role labels. |
| 1a | Theme-submission API (`/api/v8/org/web/studio/theme-submissions`, `/revise`, `/withdraw`, `theme-submission/versions`) and migration 0035 `org_web_theme_submissions` (up only; no `.down.sql` in that range) | Codex `9d60474d393e462fe422c37a1ec35c0519299ffe` | No | WBD-007 Theme developer studio (`ThemeSubmissions.jsx`, `themeSubmissionApi.mjs`, added 9 Nov 2026) | The list read gets 404, so WBD-007 says "Theme submission is not available on this server yet" and offers no form. Nothing is shown as saved. Evidence is the contract double only (`run-themes.mjs`). |
| 5 | Real-backend acceptance | Founder gate | Not run | Every Q-012A screen; existing `apps/customer/tests/org-register.browser.cjs` (needs a disposable org database) | Evidence is contract-double/browser only: no authenticated HTTP, PostgreSQL, RLS or financial acceptance. |

## Notes for whoever integrates

- **One integration point covers 1–3.** `cbe509b` (`origin/codex/q012c-org-branches-capability`) contains `0194dcd`, so integrating it
  (or a descendant) brings the Studio API, migration 0034 and `can_manage` together. It also brings 69 commits after `136167f`,
  including migration `0035_org_web_theme_submissions.up.sql` (Codex `9d60474`; no `.down.sql` in that range; not used by Studio) and
  strict calendar-date validation (`c50e91d` CRM, `9e8fa29` HR).
- **Re-run after integrating, against the integrated backend:** the Studio runners (`run`, `run-a4`, `run-a5`, `run-themes`), `run-branches` and
  `run-scope` (`can_manage`), and `run` / `run-crm2` / `run-catalog` (CRM014 and CRM016 dates under strict validation). These are
  contract-double runs; real acceptance is still dependency 5.
- **Dependency 4 is not an integration task.** It needs a Codex backend change first. Until then the server stays the only authority.
- **Database work is blocked.** Applying migration 0034 (or 0035), starting PostgreSQL and running `org-register.browser.cjs` or the
  `backend/tests/org-pg/*` suites all wait for founder approval.

## Unchanged by this file

Grocery, membership, registration, Spark consent and inventory corrections stay as accepted in `82f87c6`. No code or test changed;
no suite was re-run, because nothing they test changed.
