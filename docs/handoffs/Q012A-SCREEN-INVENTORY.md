# Q-012A — Screen inventory (measured from source)

Branch `claude/q012a-site-studio`. Extracted from the screen maps in `apps/customer/src/v8/zen/home/extra/{orgSales,orgStore,orgBatch16,orgWork}.jsx`
and `apps/customer/src/v8/zen/site-studio/*.jsx`, and from which browser runners open each screen.

**Real API vs fixtures.** Every screen below calls the real backend routes (`/api/v8/org/...`, `/api/v8/org/web/studio/...`) through the real
`zenApi` transport. No screen embeds fixture data, except the Studio extension proposals (EXT-0019–0044), which show labelled synthetic
examples. All browser evidence is against contract doubles (`tests/browser/*/main.jsx`) that mirror the backend source. None of it is
authenticated HTTP, PostgreSQL, RLS or financial acceptance.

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
| ORG001 | Organization discovery (and ORG002–005 registration inline) | orgBatch16.jsx / orgRegister.jsx | own load states; remounts per account | yes | run-crm-scope (discovery); **registration flows: none** |

All 47 tabled screens are connected to backend routes and opened by at least one browser suite. Screens marked "form only" make no read,
so there is no loading or empty state to show; their submit errors are shown in words by `Make`.

## 2. Site Studio screens (Q-012A)

| Screens | File | Backend | Browser suites |
|---|---|---|---|
| WEB-003 template gallery, WEB-008 page editor | SiteStudio.jsx | `/web/studio` catalogue, drafts, save, versions, restore | site-studio-q012a2 `run.mjs` |
| WEB-001 my website, WEB-002 start, WEB-004 | SiteStudioHub.jsx | same | `run.mjs`, `run-a4.mjs` |
| WEB-007 theme customiser, WBD-002 theme store | SiteStudioTheme.jsx | same (two saved looks only) | `run.mjs`, `run-a4.mjs` |
| WBD-001 desktop | SiteStudioDesktop.jsx | same | `run-a4.mjs` |
| WEB-009–018, WBD-003–009 | WebRemaining.jsx | same, where a contract exists | `run-a4.mjs`, `run-a5.mjs` |
| EXT-0019–0044 (proposals) | SparkExtensions.jsx | none; labelled synthetic examples | `run-a4.mjs` (subset by id) |

## 3. Deliberately unavailable actions (no backend contract)

- Studio: Publish / Publish site, Buy domain, Search domains, Export my website, Upload logo, Upload a theme, Buy premium theme,
  Confirm purchase, Accept this quote, Request an app build, Record consent, Open a support ticket, Check / Retry verification,
  Save search text, adding pages. Each is a disabled control that says "not available".
- Business OS: CRM015 commission, POS002 cashier PIN, POS012 offline queue, STR009 barcode labels. These are stated as not available.
- No active control calls a missing route. Write controls are shown to every role and refused by the server in words, because there is
  no caller-capability contract yet (only STR-001 uses `can_manage`).

## 4. Outside Q-012A ownership (not inventoried in detail)

`orgWork.jsx` HRM009, HRM011, EMP002–005, ORG006, ORG007, OAD003 (shares the Branches body with STR-001), and `orgOps.jsx`, `orgBatch15.jsx`,
`org.jsx` screens. None of these has a Q-012A browser suite.

## 5. Outstanding work

| # | Item | Blocked on |
|---|---|---|
| 1 | Browser coverage for ORG002–005 registration (inside ORG001) | Nothing. Next Q-012A task. |
| 2 | Hide write controls per caller capability (CRM, POS, store, grocery, membership) | Codex: caller-capability contract |
| 3 | STR-001 branch management for real owners | Integration of Codex `cbe509b` (`can_manage`) |
| 4 | Re-run CRM014/CRM016 date flows against Codex's strict date validation | Integration of Codex commits after `136167f` |
| 5 | Studio: bind a renderer to `studioAdapter.mjs` output | Gemini fixes (renderer review) and founder approval |
| 6 | Real-backend acceptance of all of the above | Founder gate (PostgreSQL / authenticated HTTP) |
| 7 | Founder visual approval of Q-012A screens | Founder |
