# HOWDI Private Beta — Release Inventory (01-RELEASE-INVENTORY)

**Owner:** Claude Main · **Date:** 2026-11-10 · **Candidate:** `a41a9db`
(frozen beta `72bda7f` + Gemini auth `0017de0`).
**States:** `integrated/usable` · `integrated-disabled` · `implemented-not-integrated`
· `incomplete` · `blocked` · `not-built`.

Evidence = source paths present on `a41a9db` and the §3 test runs in the
INTEGRATION-MANIFEST. "Runtime acceptance" (authenticated, mounted) is **CW2's
gate** and is not asserted here; where only static/unit evidence exists, the row
says so. Frontend pillars all compile into the Customer build (§4 manifest).

## A. Six dock pillars (Customer — `apps/customer/src/v8`)

Canonical, frozen: **Connect · Shop · Spark (center) · Move · Work · Learn**;
HOWDI logo = Home; Shop and Spark are separate. Freeze asserted by
`tests/howdi-nav-freeze.test.mjs` (passing in the §3 suite).

| Pillar | Source | State | Evidence / notes | Owner |
|---|---|---|---|---|
| Connect | `v8/connect/*`, `v8/zen/home/*` | integrated/usable (synthetic) | feed/For-You, channels/groups, follows, stories; `connect-auth-lifecycle` 21/21, scoped-state/session-boundary suites pass | Claude Main (integration) |
| Shop | `v8/shop/*`, `v8/zen/shop/*` | integrated/usable (synthetic) | catalog/search/wishlist/cart/orders/ratings in `ZenShop`; builds; unit suites pass | Claude Main |
| Spark | `v8/zen/spark/*` | integrated, **1 known contract fail** | `ZenSpark` builds; `howdi-search-contract.test.mjs` fails (`type` vs `types`) — pre-existing on base, Spark/search owner to reconcile | Spark/search owner |
| Move | `v8/move/*`, `v8/zen/move/*` | integrated/usable (synthetic) | rider/delivery/status; `move-*` suites pass (gate, session-boundary, render-isolation, driver-earnings) | Claude Main |
| Work | `v8/works/*`, `v8/zen/work/*` | integrated/usable (synthetic); **H4 mounted pending** | worker marketplace, booking/request, WRK-DRAFT-001 guest→auth draft; `work-request-session-boundary` passes (unit). Mounted H4 guest-provenance = CW2 gate | Claude Main (adapter) + CW2 |
| Learn | `v8/learn/*`, `v8/zen/learn/*` | integrated/usable (synthetic) | student/teacher/school/class/subject/attendance/homework/notices/results; `howdi-learn-*` suites pass; fees screens present, money DISABLED | Claude Main |

## B. Customer platform

| Feature | Source | State | Notes | Owner |
|---|---|---|---|---|
| Auth / session / boundary | `v8/connect/connect-auth-lifecycle.mjs`, `v8/zen/ZenHost.jsx`, `App.jsx` | integrated; **mounted H3/H4 = CW2 gate** | Gemini delta merged; auth-context suite 6/6 (unit). Synthetic-data-only until CW2 passes H3/H4 (#78) | Gemini + CW2 |
| OTP | backend `identity-core.cjs` + customer flows | integrated-disabled (no real provider) | real OTP provider held per #78/§E | Codex Main (provider) |
| Preferences / profile / My Roles | `v8/zen/*`, `howdi-new-prefs` | integrated/usable | prefs suite passes; CUSTOMER base role; internal staff roles excluded | Claude Main |
| Notifications | `v8/zen/*`, backend notify modules | integrated/usable (in-app, synthetic) | external push/WhatsApp held | Codex Main |
| Address Book + geo | backend schema | implemented-not-integrated / **unverified schema** | geo fields (lat/long NUMERIC(10,7), source, accuracy_m) only "if schema-verified" (#78); not verified by Claude Main | Codex Main (DB) |
| Website / Product Studio | `v8/studio/*`, `v8/zen/site-studio/*` | integrated/usable (synthetic) | theme store/detail, `studioAdapter` test passes; Q-012-A delivered earlier | Claude Main |
| Help / FAQ / privacy / about | static/public | implemented (static) | public info surfaces; no account claims | Claude Main |
| HPay / payments | backend payment modules | **integrated-disabled** | `MONEY_DISABLED=true` enforced in `admin-authz.cjs`; no real provider calls | held (founder) |

## C. Admin (`apps/admin`)

| Feature | Source | State | Notes | Owner |
|---|---|---|---|---|
| Admin console (operational) | `apps/admin/src/*` (13 screens) | implemented; **deploy-frozen** | real staff sign-in+MFA, live permissioned API layer; builds (exit 0). Hosting path = Codex Main; keep privileged routes closed until gates pass (#78) | Codex Main (host/RBAC) |
| Staff RBAC / authz | `backend/admin-authz.cjs`, `admin-route-policy.cjs`, `admin-staff.cjs` | implemented | scope-gated; money actions denied; adm-*-pg tests exist | Codex Main |
| Role/Org review, reviewer identities | `backend/admin-*`, `v8` org screens | implemented (synthetic) | role apps / org review live calls; org-scoped roles denied platform screens by design | Codex Main |
| Boost / Subscriptions / SmartView | admin screens | incomplete (no backend) | screens render "Not connected" — backends not built | Codex Main |
| Disputes decision (money) | admin + backend queues | integrated-disabled | AJ decision UI disabled; no money movement | held (founder) |

## D. Backend / API (`backend/*.cjs`)

| Area | Source | State | Notes | Owner |
|---|---|---|---|---|
| Identity / accounts / lifecycle | `identity-core`, `account-lifecycle`, `account-status` | implemented; runtime-acceptance not run by Claude Main | CommonJS + pg; needs reachable DB to open port | Codex Main |
| Module APIs (connect/shop/move/work/learn/studio) | `connect-*`, `commerce-foundation`, `learn-*`, `me-v8`, `global-search-k5b` | implemented; integration-runtime = Codex Main | route modules present on tree | Codex Main |
| Admin/security APIs | `admin-*`, `security-sr02`, `customer-safety` | implemented; **keep closed until gates** | #78 | Codex Main |
| API public endpoint | — | **blocked / not decided** | dark-heart Worker shows coming-soon for `/api/health`, NOT a functioning API (#78); endpoint+routing is Codex Main's recorded decision | Codex Main |
| PostgreSQL migrations | `backend/migrations` (→0033; 0036 disputed) | **blocked (0036 collision)** | do NOT run 0036; 0034/0035 occupied on Codex lane | Codex Main |

## E. Explicitly held / not built

- Real OTP provider, external onboarding, public (Khammam) beta, production
  payments/money — **held** (founder), not built for this private beta.
- Boost / Subscriptions / SmartView admin backends — **not built**.
- Address Book geo schema — **unverified**; treat as not-integrated until Codex
  Main confirms the columns exist.
- `apps/worker`, `apps/vendor` — **not built** on this tree (root `workspaces`
  lists them; directories absent — see manifest §5 packaging note).

## F. Known failures / blockers carried into the release

1. `howdi-search-contract.test.mjs` — pre-existing Spark search contract
   mismatch; owner = Spark/search; not loosened.
2. Mounted H3/H4 runtime acceptance — **CW2 gate**; until green, synthetic data
   only, no founder/customer data (#78).
3. Migration `0036` collision — Codex Main; do not execute.
4. API public endpoint undecided — Codex Main.
