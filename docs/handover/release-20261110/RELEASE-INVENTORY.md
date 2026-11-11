# HOWDI Private Beta — Release Inventory (feature register)

**Owner:** Claude Main. **Date:** 2026-11-11. **Source:** the canonical candidate
(the commit containing this file: `e620a6b` + Gemini Auth correction `eb4db8c`).
Merges and supersedes candidate A's `RELEASE-INVENTORY.md` and candidate B's
`HOWDI-FEATURE-COMPLETENESS-MATRIX-20261110.md`.

## How to read the states

One state per row, from the Issue #78 list:

- **Integrated** — source is in the candidate and compiles into the build.
- **Integrated, disabled** — present, and switched off by code or policy.
- **Implemented, not integrated** — code exists; not wired into a running beta.
- **Incomplete** — part of the feature is missing.
- **Blocked** — cannot be used until a named defect or decision is resolved.
- **Not built** — no implementation in this tree.

"Integrated" is a source-and-build fact. **No row claims the feature works at
runtime**: Claude Main started no backend, signed in to nothing and exercised
no screen in a browser for this candidate. Server-side availability depends on
the backend mode described in `INTEGRATION-MANIFEST.md` section 5.

Navigation is frozen and unchanged: HOWDI logo opens Home; dock is
Connect · Shop · Spark (center) · Move · Work · Learn; Shop and Spark are
separate (`howdi-nav-freeze`, `howdi-dock-spark-label` tests pass).

## A. Six pillars (Customer, `apps/customer/src`)

| Pillar | Frontend source | Backend source | State | Limits, owner, next action |
|---|---|---|---|---|
| Connect (home feed, profile, messages, spaces, stories, create, reports) | `v8/connect/*`, `v8/zen/home/*` | `connect-*.cjs`, routes in `server.js` | Integrated | Runtime not exercised; voice/video depth not assessed. Owner: Claude Main (integration), CW2 (smoke) |
| Shop | `v8/shop/*`, `v8/zen/shop/*` | legacy Shop catalogue API, `commerce-foundation.cjs` | Integrated, **catalogue only** | `/api/v8/shop` and `/api/v8/vendor` always 404; cart/wishlist/address writes, checkout, orders, returns, refunds, vendor activation closed by policy. Owner: Codex Main. Next: none for beta |
| Spark (center) | `v8/zen/spark/*`, `globalSearchK5B*.js` | `spark-gateway.cjs`, `global-search-k5b.cjs` | Integrated, **mock provider** | No real AI provider implemented. Header search has an open `type=`/`types=` contract mismatch (failing test, inherited). Owner: Spark/search (Codex lane). Next: decide the contract, fix source or test |
| Move (rides, delivery status) | `v8/move/*`, `v8/zen/move/*`, `v8/works/Rides.jsx` | `rides-v8.cjs` | Integrated, **preview-gated** | Server routes exist only in preview-sandbox mode; 404 otherwise. Owner: Codex Main (backend mode) |
| Work (booking, request, worker desk, become worker) | `v8/works/*`, `v8/zen/work/*` | `works-v8*.cjs`, `vendor-activation.cjs` | Integrated, **preview-gated**; guest drafting live, with two open host observations | Work R4 adapter included (21/21 unit). Host `eb4db8c` ships `isLiveGuest()`, so guest drafting and the one-time guest→login claim work on the real host; guest drafting is fail-closed after an in-app logout until `ZenHost` remounts, and a retained guest `ctx` can write in the pre-re-render tick of a sign-in (INTEGRATION-MANIFEST section 2). Wallet is sandbox-only. Owners: Gemini (host fence), CW2 (mounted H4/W1), Codex Main (backend mode) |
| Learn (learner, teacher, school, classes, attendance, homework, notices, results) | `v8/learn/*`, `v8/zen/learn/*`, `learnEarn/*` | `learn-v8.cjs`, `learn-teach-v8.cjs`, `teacher-*.cjs`, `backend/school/*` | Integrated, **preview-gated** | `/api/v8/learn/*` only in preview-sandbox mode. Paid actions answer 503 (no provider). Owner: Codex Main (backend mode) |

## B. Customer platform

| Feature | Source | State | Limits, owner, next action |
|---|---|---|---|
| Session / account isolation (Auth V2 host) | `connect-auth-lifecycle.mjs`, `App.jsx`, `v8/zen/ZenHost.jsx` | Integrated, **awaiting CW2** | Host is Gemini `eb4db8c` (pre-dispatch fence, pending-logout re-render guard, invalid-identity provenance, `isLiveGuest()`). Claude Main's real-`ZenHost` author check held H1/H2/H3/H4 for authenticated callers; two guest-path observations are open for Gemini. Not independently verified. Until CW2 passes: synthetic data only |
| Sign-up / sign-in / password | `identity-core.cjs`, `signup-flow.cjs`, `password-add.cjs`, `password-reset.cjs` | Implemented, not integrated | Not brought up against a database here. Owner: Codex Main |
| OTP | `otp-delivery.cjs` | **Blocked** | No SMS/WhatsApp provider connected; in production mode codes are issued and delivered nowhere. Owner: Codex Main + founder (provider held). Next: decide the founder sign-in path for the beta |
| First-Founder bootstrap | `first-founder-bootstrap.cjs`, `founder-bootstrap-operator-auth.cjs` | Implemented, not integrated | Refuses `NODE_ENV=production` and non-loopback databases. Owner: Codex Main |
| My HOWDI: profile, family, size | `v8/zen/roles/*`, `me-v8.cjs` | Integrated, preview-gated | Owner: Codex Main (backend mode) |
| My HOWDI: account deletion, data export, rewards | `me-v8.cjs` | Integrated, disabled | Always 404 `ME_FEATURE_DISABLED` |
| Roles / personas (Customer base role; creator, vendor, worker, learner, teacher) | `v8/zen/roles/*`, `onboarding-personas.cjs` | Integrated, preview-gated | `/api/v8/roles/*` only in preview-sandbox mode. Owner: Codex Main (backend mode) |
| Preferences, Today, active days | `today-prefs.cjs`, `active-days.cjs` | Integrated | On when `HOWDI_TODAY_PREFS=1` / `HOWDI_ACTIVE_DAYS=1` or customer preview flag |
| Notifications (in-app) | `notify-gate.cjs`, `v8-customer-support.cjs` | Integrated | No external push/SMS/WhatsApp delivery. Owner: Codex Main |
| Address Book | Customer address components | Integrated, **writes disabled** | Address writes are closed by the Shop policy gate. Geo columns (latitude, longitude, location_source, location_accuracy_m) not schema-verified. Owner: Codex Main (DB). Next: confirm schema before enabling |
| Organisations (create, representatives, verification, invitations) | `v8/zen/home/extra/*`, `backend/org/*` | Integrated | Uses `HOWDI_ORG_DATABASE_URL`; migrations `0001`–`0033`. Runtime not exercised here. Owner: Codex Main |
| Business verticals (school, college, institute, startup, NGO, pharmacy, grocery, store/POS, hospitality, CRM, kisan) | Zen org screens, `backend/org/*`, `kisan-profile.cjs` | Integrated | Screen-level; pharmacy/grocery/store/POS/hospitality/CRM were mocked-browser verified earlier in Q-012, none against a live backend |
| Website / Product Studio | `v8/studio/*`, `v8/zen/site-studio/*`, `studio-v8.cjs` | Integrated | Storefront preview takes no payments |
| Help, FAQ, privacy, about, contact | public info screens | Integrated | Static content; no account claims |
| Customer support / safety reports | `v8-customer-support.cjs`, `customer-safety.cjs` | Integrated | Runtime not exercised |
| HPay / payments / refunds | `HPayUtilities.jsx`, `refund-state-policy.cjs`, `ledger-v8-schema.cjs` | **Integrated, disabled** | `/api/v8/hpay/*` always 503; checkout closed in the build; no provider. Held by founder |

## C. Admin (`apps/admin`)

| Feature | Source | State | Limits, owner, next action |
|---|---|---|---|
| Admin console shell, staff sign-in + MFA + invite activation | `apps/admin/src/{App,SignIn,live}.js(x)` | Integrated; **Blocked** for exposure | Builds. Needs same-origin `/api`. RBAC, reviewer separation and unsafe-operation disablement not accepted. Owner: Codex Main |
| Staff roles / RBAC | `StaffRoles.jsx`, `admin-authz.cjs`, `admin-route-policy.cjs`, `admin-staff.cjs` | Implemented, not integrated | Money-flagged actions denied by default. Owner: Codex Main |
| Role verification, Organisation review, Reviewer identities | `RoleVerification.jsx`, `OrgReview.jsx`, `ReviewerIdentities.jsx`, `admin-*.cjs` | Implemented, not integrated | Role-decision routes are documented as preview-only (`docs/admin/ADMIN-BATCH4.md`). Owner: Codex Main |
| Support access | `SupportAccess.jsx`, `admin-support-access.cjs` | Implemented, not integrated | Owner: Codex Main |
| Disputes | `Disputes.jsx` | Integrated, disabled (decision step) | Read-only queue; decision/money step disabled |
| Campaigns | `Campaigns.jsx` | Implemented, not integrated | Read-only dashboard |
| Boost approvals, Subscriptions, SmartView safety | `BoostApprovals.jsx`, `Subscriptions.jsx`, `SmartViewSafety.jsx` | **Incomplete** | Screens exist; no Admin backend. Show "Not connected". Owner: Codex Main |
| Moderation, audit | `admin-moderation.cjs`, security modules | Implemented, not integrated | Owner: Codex Main |
| Static Admin holding page | — | **Not built** | Nothing in the repo; `apps/admin` is the operational app only |

## D. Backend, data, security

| Area | Source | State | Limits, owner, next action |
|---|---|---|---|
| API server | `backend/server.js` + feature `*.cjs` | Implemented, not integrated | Syntax check passes; not started here. No lockfile. Owner: Codex Main |
| Public API endpoint and routing | — | **Blocked** | Not decided; existing Worker returns coming-soon HTML. Owner: Codex Main |
| PostgreSQL migrations | `backend/migrations` | **Blocked** at `0036` | `0001`–`0033` present; `0034`/`0035` occupied elsewhere; `0036` disputed, not run. Owner: Codex Main |
| Restricted runtime DB role | — | Not built (in this tree) | Owner: Codex Main (`04-CODEX-ADMIN-BACKEND`) |
| Security modules (SR01–SR05, route policy, customer gate) | `security-sr0*.cjs`, `security-batch1.cjs`, `v8-customer-gate.cjs` | Implemented, not integrated | Independent acceptance pending. Owners: CW2, Codex Main |
| Fulfilment / delivery / ledger | `howdi-fulfillment-evidence.cjs`, `howdi-delivery-transitions.cjs`, `ledger-v8-schema.cjs` | Implemented, not integrated | Money-adjacent paths closed |
| Referral, sports, activity | `referral-schema-attestation.cjs`, `sports-v8.cjs`, `zen-activity-v8.cjs` | Implemented, not integrated | Referral schema tied to disputed `0036` |

## E. Not built / held

- `apps/worker`, `apps/vendor`: listed in root `workspaces`, no directories.
  Worker and vendor functions live inside the Customer app.
- Real OTP provider, real AI provider, payment provider, external
  notifications, public (Khammam) beta: held; not built for this beta.
- Colleges, institutes, startups and NGOs are **organisation kinds** in the
  catalogue (migration `0030_org_kinds_catalogue`) and are referenced in both
  Customer and backend source; they are covered by the Organisations row. How
  deep each kind's own screens go was not assessed for this register.

## F. Open items carried by this candidate

| # | Item | Owner | Next action |
|---|---|---|---|
| 1 | Two guest-path host observations on `eb4db8c` (pre-re-render guest write on sign-in; `pendingLogoutEpoch` never reset) | Gemini | Decide and, if changed, publish a host SHA; Claude Main re-merges |
| 2 | Mounted verification of the canonical SHA | CW2 | Run focused set; PASS/FAIL to `05` |
| 3 | Founder sign-in path (OTP undeliverable) and backend mode (preview-gated pillars) | Codex Main | Decide and record |
| 4 | Admin RBAC / restricted DB role evidence | Codex Main | Publish to `04` |
| 5 | Migration `0036` collision | Codex Main | Resolve; do not run as is |
| 6 | `howdi-search-contract` failing test | Spark/search (Codex lane) | Settle `type` vs `types` |
| 7 | Backend has no lockfile | Codex Main | Pin `pg`, `dotenv` |
