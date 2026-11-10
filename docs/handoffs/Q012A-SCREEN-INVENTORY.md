# Q-012A — Screen inventory (measured from source)

Branch `claude/q012a-site-studio`. Extracted from the screen maps in `apps/customer/src/v8/zen/home/extra/{orgSales,orgStore,orgBatch16,orgWork}.jsx`
and `apps/customer/src/v8/zen/site-studio/*.jsx`, and from which browser runners open each screen.

**Real API vs fixtures.** Every screen below calls backend paths (`/api/v8/org/...`, `/api/v8/org/web/studio/...`) through the real
`zenApi` transport (registration uses the global `fetch` with the same headers). No screen embeds fixture data, except the Studio
extension proposals (EXT-0019–0044), which show labelled synthetic examples. **Correction (3 Nov 2026):** the `/api/v8/org/web/studio/*`
routes do **not** exist in this branch's backend (section 2). Everything else in section 1 is served by `backend/org/*.cjs` on this branch.

**Evidence classes, reported separately.**
- *Fixture/browser evidence:* the screens run in a real browser against contract doubles (`tests/browser/*/main.jsx`) written from the
  backend source. This is all the evidence in this file.
- *Authenticated HTTP / backend acceptance:* none. No suite here signs in to a real server, uses PostgreSQL, or checks RLS or money.
  The existing real-backend registration test `apps/customer/tests/org-register.browser.cjs` (O1–O4, needs a disposable org database)
  was not run, per the no-PostgreSQL instruction.

**Error-envelope fidelity (corrected in this commit).** The doubles used to answer errors as `{error: "..."}`. The backend
(`org-http.cjs`) answers `{status: "error", code, message}`. The doubles now send the backend's envelope, including injected failures,
and every suite was re-run (section 6). Screens using `zenApi` read `error || message`; registration's `writeStatusView` reads
`message`, so its server reasons only display with the real envelope.

## 1. Business OS screens owned by Q-012A (47)

| Screen | Title | Module | Loading / error | Empty state | Browser suites |
|---|---|---|---|---|---|
| CRM001 | Sales workspace | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run |
| CRM002 | Lead capture | orgSales.jsx | form only (no read); errors shown in words | n/a (form or single record) | run,run-crm-scope |
| CRM003 | Lead import | orgSales.jsx | form only (no read); errors shown in words | n/a (form or single record) | run |
| CRM004 | Lead assignment | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run |
| CRM005 | Lead pipeline | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run,run-crm-scope |
| CRM006 | Customer profile | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run |
| CRM007 | Call activity | orgSales.jsx | form only (no read); errors shown in words | n/a (form or single record) | run |
| CRM008 | Visit planning | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run |
| CRM009 | Product demonstration | orgSales.jsx | form only (no read); errors shown in words | n/a (form or single record) | run |
| CRM010 | Quotation creation | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run,run-catalog |
| CRM011 | Sales order | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run |
| CRM012 | Follow-up scheduler | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run |
| CRM016 | Sales reporting | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run,run-catalog |
| GRO002 | Local store selection | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| GRO003 | Grocery categories | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| GRO004 | Weight and unit selection | orgSales.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-grocery |
| GRO005 | Fresh produce detail | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| GRO006 | Repeat basket | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| GRO007 | Delivery slot | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| GRO008 | Substitution preferences | orgSales.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-grocery |
| GRO009 | Picking and packing | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| GRO010 | Delivery or pickup confirmation | orgSales.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-grocery |
| STR002 | Stock by location | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-catalog,run-scope,run-store-pos |
| STR003 | Stock inward | orgStore.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-store-pos |
| STR004 | Suppliers | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-store-pos |
| STR005 | Stock transfer | orgStore.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-store-mutations,run-store-pos |
| STR006 | Adjustment / damage | orgStore.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-store-mutations,run-store-pos |
| STR007 | Low stock & reorder | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-store-pos |
| STR008 | Batch & expiry | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-store-pos |
| STR010 | Movement ledger | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-store-mutations,run-store-pos |
| POS001 | Counters & cashiers | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-store-pos |
| POS003 | Open shift | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | n/a (form or single record) | run-pos-bills,run-store-pos |
| POS004 | New sale | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | n/a (form or single record) | run-pos-abandon,run-pos-bills,run-scope,run-store-pos |
| POS005 | Item search | orgStore.jsx | form only (no read); errors shown in words | yes | run-catalog,run-pos-bills,run-scope,run-store-pos |
| POS006 | Discount approval | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-pos-bills,run-store-pos |
| POS007 | Payment method | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-pos-bills,run-store-pos |
| POS008 | Receipt | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-pos-bills,run-store-pos |
| POS009 | Returns | orgStore.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-pos-bills,run-store-pos |
| POS010 | Void with approval | orgStore.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-pos-bills,run-store-pos |
| POS011 | Held bills | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-pos-bills,run-store-pos |
| POS013 | Close shift & cash count | orgStore.jsx | form only (no read); errors shown in words | n/a (form or single record) | run-store-pos |
| POS014 | Daily summary | orgStore.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-pos-bills,run-store-pos |
| ORG009 | Membership requests | orgBatch16.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-membership |
| ORG010 | Role assignment | orgBatch16.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-membership |
| CRM013 | Territory dashboard | orgBatch16.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run,run-crm-scope,run-crm2 |
| CRM014 | Sales targets | orgBatch16.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run,run-crm-scope,run-crm2 |
| STR001 | Branches | orgWork.jsx | shared `Read` (loading, error + retry, 403 in words) | yes | run-branches,run-scope |
| ORG001 | Organization discovery (and ORG002–005 registration inline) | orgBatch16.jsx / orgRegister.jsx | own load states; 503/404 → "isn't available here yet"; remounts per account | yes | run-crm-scope (discovery), run-registration (ORG002–005) |

All 47 tabled screens are connected to backend routes and opened by at least one browser suite. Screens marked "form only" make no read,
so there is no loading or empty state to show; their submit errors are shown in words by `Make`.

## 2. Site Studio screens (Q-012A)

**Backend dependency (not on this branch).** This branch's backend is Codex `136167f`. It has no `/web/studio/*` route: `org-website.cjs`
here has only the migration-0014 website functions, and there is no migration 0034. Against this branch's backend every Studio call
below would get 404. The routes are in a separate Codex commit:

| | |
|---|---|
| Commit | `0194dcd755434e2d9e7043a7b6b4abe4e064f8d3` "feat(org): add persisted Website Studio draft API" (Codex Main, 2 Nov 2026) |
| Files | `backend/migrations/0034_org_web_studio_drafts.{up,down}.sql`, `backend/org/org-website.cjs`, `backend/org/org-routes-v8.cjs` (body limit), Codex tests and `docs/handoffs/Q012-C-WEB-STUDIO-DRAFTS.md` |
| Routes | `GET studio/catalogue`, `studio/draft`, `studio/drafts`, `studio/versions`; `POST studio/drafts`, `studio/drafts/save`, `studio/versions`, `studio/versions/restore` (all under `/api/v8/org/web/`), the same paths as `siteStudioApi.mjs` |
| Relation to this branch | `136167f` is an ancestor of `0194dcd`; `0194dcd` is not an ancestor of this branch |
| Where it already is | ancestry of `cbe509b` (`origin/codex/q012c-org-branches-capability`, which also carries `can_manage`), and the `origin/codex/q012-c-*-20261103` branches |
| Not used by Studio | later Codex `9d60474` (tenant-scoped theme submissions) |

Integrating `cbe509b` (or any descendant) would bring both the Studio routes and `can_manage`. Nothing was cherry-picked, merged or run
against a database here. Studio evidence is the Studio contract double only.

| Screens | File | Backend (in `0194dcd`, absent here) | Browser suites |
|---|---|---|---|
| WEB-003 template gallery, WEB-008 page editor | SiteStudio.jsx | `/web/studio` catalogue, drafts, save, versions, restore | site-studio-q012a2 `run.mjs` |
| WEB-001 my website, WEB-002 start, WEB-004 | SiteStudioHub.jsx | same | `run.mjs`, `run-a4.mjs` |
| WEB-007 theme customiser, WBD-002 theme store | SiteStudioTheme.jsx | same (two saved looks only) | `run.mjs`, `run-a4.mjs` |
| WBD-002 theme store, WBD-003 theme detail (server-backed, read-only; Q-012-A7) | SiteStudioTheme.jsx | `/web/studio/catalogue` and `/web/studio/drafts` | `run-store.mjs` (36) |
| WBD-001 desktop | SiteStudioDesktop.jsx | same | `run-a4.mjs` |
| WEB-009–018, WBD-004–006, WBD-008, WBD-009 | WebRemaining.jsx | same, where a contract exists | `run-a4.mjs`, `run-a5.mjs` |
| WBD-007 theme developer studio (creator theme submissions) | ThemeSubmissions.jsx, themeSubmissionApi.mjs | `/web/studio/theme-submissions` list, create, revise, withdraw, versions (Codex `9d60474`; not on this branch) | `run-themes.mjs` (49), `themeSubmissionApi.test.mjs` (13) |
| EXT-0019–0044 (proposals) | SparkExtensions.jsx | none; labelled synthetic examples | `run-a4.mjs` (subset by id) |

## 3. Deliberately unavailable actions (no backend contract)

- Studio: Publish / Publish site, Buy domain, Search domains, Export my website, Upload logo, Upload a theme, Buy premium theme,
  Confirm purchase, Accept this quote, Request an app build, Record consent, Open a support ticket, Check / Retry verification,
  Save search text, adding pages. Each is a disabled control that says "not available".
- Business OS: CRM015 commission, POS002 cashier PIN, POS012 offline queue. These are stated as not available.
- **Correction:** STR009 barcode labels is **functional**, not unavailable. Screen `orgOps.jsx` `Labels` (outside Q-012A ownership; listed
  in its `LIVE` set) reads `GET /api/v8/org/ops/labels?skus=` (`org-ops.cjs` `labels()`, routed by `org-routes-v8.cjs` `/ops/`, needs
  `stock.view` or `stock.manage`, active items only, barcode or SKU as the value). It draws Code 128 on the device and prints with the
  browser. Both parts are on this branch. Gap: no Q-012A browser suite opens STR009. The earlier wrong statement was also in an
  `orgStore.jsx` comment and the compatibility matrix; both are corrected.
- No active control calls a missing route. Write controls are shown to every role and refused by the server in words, because there is
  no caller-capability contract yet (only STR-001 uses `can_manage`).

## 4. Outside Q-012A ownership (not inventoried in detail)

`orgWork.jsx` HRM009, HRM011, EMP002–005, ORG006, ORG007, OAD003 (shares the Branches body with STR-001), and `orgOps.jsx`, `orgBatch15.jsx`,
`org.jsx` screens. None of these has a Q-012A browser suite.

## 5. Outstanding work

| # | Item | Blocked on |
|---|---|---|
| 1 | Studio backend routes on the branch Studio would ship with | Integration of Codex `0194dcd` (via `cbe509b` or later); not done here |
| 2 | Hide write controls per caller capability (CRM, POS, store, grocery, membership) | Codex: caller-capability contract |
| 3 | STR-001 branch management for real owners | Integration of Codex `cbe509b` (`can_manage`) |
| 3a | Browser coverage of STR009 labels | Nothing technical; `orgOps.jsx` is outside Q-012A ownership, so not added without approval |
| 4 | Re-run CRM014/CRM016 date flows against Codex's strict date validation | Integration of Codex commits after `136167f` |
| 5 | Studio: bind a renderer to `studioAdapter.mjs` output | Gemini fixes (renderer review) and founder approval |
| 6 | Real-backend acceptance of all of the above, including `org-register.browser.cjs` | Founder gate (PostgreSQL / authenticated HTTP) |
| 7 | Founder visual approval of Q-012A screens | Founder |

## 6. ORG002–005 registration coverage (`run-registration.mjs`, 42/42)

Contract double `applicationsRoute` in `business-os-q012a/main.jsx`, written from `org-routes-v8.cjs` (user routes),
`org-tenants.cjs` (`applyForOrganisation`, `myApplications`) and `org-verification.cjs` (details, evidence sniffing, resubmit). The phone
code the double accepts is `2468`; real SMS delivery is outside the frontend. HOWDI's review decision has no Q-012A screen and is
simulated with `window.__appDecide`.

| Screen part | Covered |
|---|---|
| ORG002 apply | empty state; organisation types from the server; local checks (no code, incomplete fields) send nothing; code field digits only; contact-code route; wrong code 401 shown in the server's words and nothing created; right code creates the application, shows its code, clears the form; server holds the typed details |
| ORG003 evidence | no file / no description stop locally; wrong type, content not matching its type refused in words and nothing stored; a real PDF stored and listed; adding evidence to a closed application refused (409) |
| ORG004 correction | decision reason shown; resubmit pre-filled; only one application open at a time; resubmit without evidence refused in words; no code stops locally; wrong code refused; success returns to review with corrected details and clears the reason; resubmit without a correction request refused (409) |
| ORG005 outcome | rejection reason and "application is closed" shown; rejected application cannot be opened; fourth open application refused in words (409) |
| Boundaries | another account sees none of the first account's applications or typed text; 503 and 404 show "isn't available here yet"; 500 shows a load failure instead; no internal ids; no horizontal scroll at 390px; no page errors |

Not covered: approval through handover to an active organisation (needs the review service and a database; covered only by the
real-backend `org-register.browser.cjs`, not run), file-size refusal above 4 MB, and slow-network states.

## 7. Tests run for this commit

All against contract doubles; none is authenticated HTTP or backend acceptance.

| Suite | Result |
|---|---|
| business-os-q012a `run-registration` (new) | 42/42 |
| `run` 52/52, `run-store-pos` 41/41, `run-pos-bills` 43/43, `run-store-mutations` 19/19, `run-crm2` 20/20, `run-scope` 45/45, `run-crm-scope` 23/23, `run-branches` 20/20, `run-pos-abandon` 24/24, `run-catalog` 38/38, `run-grocery` 46/46, `run-membership` 21/21 | all pass with the corrected error envelope |
| site-studio-q012a2 `run` / `run-a4` / `run-a5` | 47/47, 24/24, 25/25 |
| spark-consent-q012a | 9/9 |
| Node unit (site-studio ×5, `orgCapability`, `org-screen-registry`, `howdi-account-cache`) | 55/55 |
| customer `vite build` | passes |
