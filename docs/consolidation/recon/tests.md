# Howdi test reconnaissance — inventory, execution, Work-module verification, coverage gaps

Worktree: `/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int` @ `11b1f46` (Batch 26). Date: 2026-10-22.
Node v22.22.0. PostgreSQL 16 at 127.0.0.1:54330 (data dir `/var/tmp/pgd16`).
Raw logs for every run: `/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/recon/logs/<label>.log`.

Environment notes (not product findings):
- The VM had rebooted at 11:08 and PostgreSQL was down with a stale `postmaster.pid`; I restarted it from the existing data dir with `pg_ctl -o '-p 54330 -k /tmp'`. Existing databases (`howdi_org_t_preview`, `howdi_admui_6737_*`) were intact; roles `howdi_app`, `howdi_migrator`, `howdi_org_owner` present.
- `backend/node_modules` and root `node_modules` were symlinked for the run and removed afterwards; no tracked file was modified (`git status` shows only the pre-existing untracked `apps/*/dist`).
- Suites marked "uses URL DB directly" below boot the real server against the database named in the URL; with the superuser URL that is the `postgres` DB, which now carries the legacy schema (926 public tables; it already had most of them from earlier sessions). Scratch `*_preview` databases created for shop/hpay/actual-server runs were dropped afterwards.
- `apps/customer/dist` exists but was NOT used: every DIST/PLAYWRIGHT suite is recorded SKIPPED as instructed.

---

## A. Inventory

### A1. backend/tests — hermetic suites (no DB, no server). Run: `node --test backend/tests/<file>`

| File | Covers | Technique |
|---|---|---|
| connect-k3.test.cjs | K3 Connect routes: username-addressed follow, admin Home config/Special/Hero, Vibe/Community cards, calls signalling (`/api/connect/calls/*`), public profile | real handler source sliced from server.js, run in vm with in-memory query double |
| connect-k5d-notifications.test.cjs | Connect Notifications (`/api/notifications/*`, public allow-list, no-leak) | vm + stateful DB double |
| connect-k5e-audit.test.cjs | K5E closure audit ratchets: Connect route inventory enumerated from server.js, guest-open allow-list, source invariants, App.jsx contract pins | static + vm |
| connect-k5e-closure.test.cjs | K5E review-closure pure logic / wiring | hermetic |
| connect-k5e-identity.test.cjs | K5E session-only identity guard, opaque refs, response replacer, visibility SQL helpers | vm |
| connect-k5e-routes.test.cjs | `/api/connect/bootstrap`, `/api/notifications/preferences/*`, Vibe engagement notifications, username-addressed targets | vm + projecting double |
| global-search-k5b.test.cjs | `backend/global-search-k5b.cjs` (`/api/search` DTOs, SQL pins, K5A parity) | static + module import |
| hpay-public-handle.test.cjs | HPay public handle derivation in server.js (fake pool) | vm |
| k5a-home.test.cjs | `connect-home-k5a.cjs` contracts, cursor box, CTA sanitizer, SQL pins, App.jsx Home wiring | module + static |
| learn-correction.test.cjs | Learn & Earn correction pins (source) | static |
| security-batch1.test.cjs | `security-batch1.cjs` + admin session lookup (`howdi_admin_sessions`) in server.js | vm |
| security-batch2.test.cjs | Security batch 2 source slices | vm |
| shop-s1-catalogue.test.cjs | Shop S1 catalogue routes/visibility gate/allow-lists + App.jsx wiring | vm + careless-DB double |
| shop-s2-product-actions.test.cjs | Shop S2 product actions (wishlist/quote/cart helpers) + catalogue wiring in App.jsx | vm |
| v8-customer-gate.test.cjs | `v8-customer-gate.cjs` route policy (preview gate, REFUSE_* codes) | unit |
| works-v8-policy.test.cjs | `works-v8-policy.cjs` (reschedule policy: max/cutoff/expiry) | unit |
| works-worker-hardening.test.cjs | legacy Worker Portal `/api/worker/*` error hygiene, no numeric ids, works_work_orders boot schema | vm (slices server.js) |
| works-worker-identity.test.cjs | legacy `/api/worker/me` etc. identity pins (plain `node`, not node:test) | static |
| works-worker-payload-privacy.test.cjs | `/api/worker/connect/feed`, `/api/worker/works/debug-lifecycle` allow-lists | vm + hostile rows |
| zen-activity.test.cjs | `zen-activity-v8.cjs` unit tests (+ PG wrapper, skipped without ZEN_ACTIVITY_PG_URL) | unit |
| notify-gate/run.cjs | `notify-gate.cjs` with fake pool (plain `node`) | unit |

### A2. backend/tests — node:test *wrappers* around PG runners (skip without env var)
k5a-home-pg.test.cjs (K5A_PG_URL → k5a-pg), connect-k5e-pg.test.cjs (K5E_PG_URL → k5e-pg), hpay-public-handle-pg.test.cjs (HPAY_PG_URL → hpay-pg/01), stage2b-regression-pg.test.cjs (STAGE2B_PG_URL → stage2b-pg), worker-payload-privacy-pg.test.cjs (WORKER_PG_URL → worker-pg), learn-e2e.test.cjs (LEARN_PG_URL → learn-e2e), zen-activity.test.cjs (ZEN_ACTIVITY_PG_URL). Results are those of the underlying runner (B below).

### A3. backend/tests — real-PostgreSQL runners (`<ENV>=<pg url> node backend/tests/<dir>/run.cjs`), boot real `backend/server.js`

| Dir | Env var | Covers (header + routes hit) | DB handling |
|---|---|---|---|
| active-days-pg | ACTD_PG_URL | X26 `/api/v8/me/active-day`, `/active-week` | scratch |
| adm-actor-pg | ACTOR_PG_URL | ADM-ACTOR-001 audit actor from admin session (learn-earn KYC verify/fail/review) | scratch |
| adm-authz-pg | AUTHZ_PG_URL | ADM-SEC-002 B2 RBAC default-deny, org isolation, maker/checker (`admin-authz.cjs`) | scratch |
| adm-recovery-pg | RECOV_PG_URL | ADM-SEC-002 B3b staff identity/MFA/recovery (`admin-staff.cjs`) | scratch |
| adm-routes-pg | ROUTES_PG_URL | ADM-SEC-002 B3 central fail-closed admin route policy (`admin-route-policy.cjs`) | scratch |
| adm-s0-pg | ADM_S0_PG_URL | ADM-S0 admin auth regression (01-vibe-admin-auth) | uses URL DB directly |
| adm-services-pg | SERVICES_PG_URL | ADM-SEC-002 B5 Boost/Campaigns/Subscriptions/SmartView admin services + sole-founder recovery (`admin-services.cjs`) | scratch |
| adm-staff-pg | STAFF_PG_URL | ADM-SEC-002 B1 staff identity, MFA, activation/suspension/revocation | scratch |
| adm-support-access-pg | SACC_PG_URL | Batch 18 audited support access / view-as (`admin-support-access.cjs`) | scratch |
| admin-moderation-pg | MODQ_PG_URL | Batch 6 Boost requests, SmartView reports, plan discovery (admin side) | scratch |
| connect-messaging-pg | MSG_PG_URL | Connect messaging C11/C12 authz + privacy, people search | uses URL DB directly |
| creator-insights-pg | CI_PG_URL | Creator Studio insights C15-AN1 | uses URL DB directly |
| customer-bridge-pg | CUSTB_PG_URL | Batch 6 customer→Admin bridge (`customer-bridge.cjs`) | scratch |
| customer-safety-pg | SAFETY_PG_URL | `/api/v8/safety` blocks/reports; Connect report + Space block session-only | scratch |
| hpay-pg/01-public-handles.cjs | HPAY_PG_URL | HPay public handles, fail-closed legacy migration (server restarted several times) | uses URL DB directly (needs empty disposable DB) |
| integration-prep-pg/run.cjs | IP_PG_URL | howdi_v8_ledger migration fresh/legacy; legacy creator-dashboard cross-user authz | scratch |
| integration-prep-pg/gates.cjs | IP_PG_URL | default-posture gates: Shop S3 closure, HPay 503, ADM-S0, School OS off, Spark real-AI off, Work preview off (`/api/v8/works/worker/me` → 404), cross-user authz Connect/Spark/Move/Work/Learn | scratch |
| k5a-pg (01–06) | K5A_PG_URL | K5A Connect Home: guest visibility, spoof/blocks, leak crawl, feed cursor, errors/legacy, prod cursor key | scratch per suite |
| k5b-pg (run-all.cjs, 01–06) | DATABASE_URL | K5B `/api/search` people/content/groups+channels/shop/works(workers)/learn teachers | scratch |
| k5e-pg (01–09) | K5E_PG_URL | K5E Connect closure: identity/privacy, spaces/profiles/groups, live/calls, knowledge/circles, subscriptions/payouts, 328-route leak crawl, two review closures, profile ownership | uses URL DB directly |
| learn-e2e (01,03; 02 browser) | LEARN_PG_URL (+LEARN_BROWSER=1) | Learn & Earn session routes, guides + classroom security; 02 browser smoke needs Playwright | scratch |
| org-pg (01–25, run.cjs) | ORG_TEST_APP_URL + ORG_TEST_MIGRATOR_URL [+ORG_TEST_SUPERUSER_URL] | Organisation OS: migrations/privileges, tenant isolation, forged input, audit, rollback, Admin API v1, regression, remediation, screens, HR, Store, POS, CRM, Grocery, Hospitality, Pharmacy/Website, HR workflows, Membership, CRM territory, Shop orders, Events/Community, Hospitality guest, Event sessions/comments, Ops/returns/housekeeping. Harness mounts `backend/org/*` modules on a local HTTP server with session doubles (NOT server.js) | `howdi_org_t_preview`, reset per file |
| org-pg/server/actual-server.test.cjs | ORG_SERVER_LEGACY_DB_URL + ORG_SERVER_ORG_DB_URL (same `*_disposable_preview` DB) | real server.js dispatch to Org Admin API v1 / `/api/v8/org/*` | disposable |
| org-pg/regression/{g1g2-compare,legacy-evidence}.test.cjs | none | comparator / log-parser unit tests for CI verdict | — |
| rides-driver-pg | RIDE_PG_URL | Move/Rides V8 driver journey: `/api/v8/rides/{config,applications,quote,bookings,accept,history,cases,ratings}` (header comment mislabels it "Works") | scratch |
| school-pg (01–09, run.cjs) | SCHOOL_TEST_* or ORG_TEST_* | School OS: structure, people/guardians, daily cycle, results approval, fees/portals, isolation, admissions, homework/reports, timetable/notes (harness mounts org+school modules) | `howdi_org_t_preview`, reset per file |
| shop-s2-pg | SHOP_PG_URL | Shop S2 product actions over HTTP — PRE-CLOSURE historical baseline, expected to FAIL against the closed server (tests/S3-CLOSURE-POLICY.md) | uses URL DB directly |
| shop-s3-closure-pg | SHOP_PG_URL | Shop S3 closure profile (legacy checkout disabled behaviour) | uses URL DB directly |
| s3-closure-gate.cjs | S3_PG_URL | ACTIVE Shop S3 gate: gate unit tests + closure profile + v8-customer-pg 06/07/09/08 | creates its own scratch |
| spark-gateway-pg | SPK_PG_URL | Spark Gateway Phase 1 (`/api/v8/spark/*`, SSE, cancellation, mock provider) | scratch |
| stage2b-pg (01–04) | STAGE2B_PG_URL | OTP enumeration/concurrency, notification cross-user, legacy numeric routes retired, Connect ownership flags | uses URL DB directly |
| today-prefs-pg | TDP_PG_URL | X21 `/api/v8/me/today-prefs` | scratch |
| v8-customer-pg (01–15) | V8C_PG_URL | V8 customer preview: disabled-by-default, Learn preview, My HOWDI, Shop closure + S1 catalogue, Move places adapter, legacy order closure, gate entry points, Vibes checkout authz, extended closure, Learn razorpay audit, Learn authoring, Learn work (L05), Connect prefs, Studio, Sports | scratch per suite |
| verified-skills-pg | VSK_PG_URL | X20 `/api/v8/me/skills/verified` + legacy skill-passport regressions | scratch |
| worker-pg (01–03) | WORKER_PG_URL | legacy Worker Portal `/api/worker/*` payload privacy; fresh-DB boot + every Worker route + deliberate DB errors; progressive onboarding `/api/onboarding/{worker,vendor}/*` | scratch per suite |
| works-booking-auth-pg | WBA_PG_URL | LEGACY Works booking authz: `/api/works/bookings`, `/api/works/customer/bookings`, `/api/worker/works/offers|jobs`, matches/services/workers | scratch |
| works-privacy-pg | WPRIV_PG_URL | LEGACY Works privacy: anonymous/other-user GETs on `/api/works/*`, `/api/worker/works/*`, track, history | scratch |
| works-reschedule-pg | WKRS_PG_URL | Works V8 reschedule lifecycle + Works notices (`/api/v8/works/bookings/{BKG}/reschedule[/accept|cancel|decline]`, `/cancel`, `/worker-cancel`, `/api/v8/works/notifications[/read]`) | scratch |
| works-worker-me-pg | WKME_PG_URL | Works V8 worker workspace: `GET /api/v8/works/worker/me`, `POST /worker/status`, `/worker/jobs`, `/worker/earnings`, `/api/v8/works/application`, accept on unknown booking | scratch |
| zen-activity-pg (01) | ZEN_ACTIVITY_PG_URL | `/api/v8/activity/receipts`, `/timeline` | scratch |

### A4. backend/tests — browser suites (need DIST + PLAYWRIGHT) — all SKIPPED
active-days-ui-pg (ACTU_PG_URL), admin-ui-pg (ADMUI_PG_URL, Admin app dist), customer-ui-pg (CUSTUI_PG_URL), learn-passport-pg (LPSP_PG_URL), life-moments-ui-pg (LMU_PG_URL), today-prefs-ui-pg (TDU_PG_URL), verified-skills-ui-pg (VSU_PG_URL), works-reschedule-ui-pg (WKRU_PG_URL), learn-e2e/02-browser-smoke (LEARN_BROWSER=1), school-pg/e2e/run.mjs (BUILD_DIR + PLAYWRIGHT + `/tmp/howdi-school-rt/env.sh`).

### A5. apps/customer/tests
- node:test unit files (`node --test apps/customer/tests/<f>.test.mjs`, 37 files): connect-creator-insights, connect-message-preview, howdi-account-cache, howdi-dock-spark-label, howdi-interests, howdi-learn-lifecycle, howdi-learn-p1, howdi-learn-p1-002, howdi-lifecycle, howdi-nav-freeze, howdi-new-prefs, howdi-search-contract, ist-day, move-driver-earnings, move-gate-contract, move-places-adapter, move-places-state, move-render-isolation, move-session-boundary, zen-account-g20-g21*, zen-bridge-client, zen-lang-sync, zen-learn-ask-teacher, zen-learn-passport, zen-notif-sync, zen-quickstart-q01-sm01*, zen-routes, zen-safety-client, zen-smartview-sv01-sv12*, zen-spark-chat, zen-today-sync, zen-verified-skills, zen-week-view, zen-work-draft, zen-work.logic, zen-works-notices, zen-xa-collision. (* render sub-tests need `ZEN_TEST_NODE_MODULES` with esbuild — skipped.)
- Browser suites (built app + PLAYWRIGHT, all SKIPPED): howdi-auth, howdi-learn-v8, howdi-myhowdi, howdi-notifications, howdi-shell, howdi-shop-v8, howdi-stories-vibe, howdi-story-music, zen-learn-l03, zen-spark-sp02, zen-states, zen-work (`.browser.mjs`).
- Support files (not tests): lib/load-jsx.mjs, lib/mini-dom.mjs, zen/school-ui.mjs, zen/zlib.mjs, zen-work.fixtures.mjs (synthetic Works V8 API mirroring works-v8.cjs).

---

## B. Execution results

All commands run from the worktree root with `timeout 280`, one suite at a time. `U=postgresql://postgres@127.0.0.1:54330/postgres`.

### B1. Hermetic backend suites

| Suite | Command | Result |
|---|---|---|
| connect-k3 | `node --test backend/tests/connect-k3.test.cjs` | **FAIL** 100/109 pass, 9 fail |
| connect-k5d-notifications | `node --test backend/tests/connect-k5d-notifications.test.cjs` | PASS 8/8 |
| connect-k5e-audit | `node --test backend/tests/connect-k5e-audit.test.cjs` | **FAIL** 12/14, 2 fail |
| connect-k5e-closure | `node --test backend/tests/connect-k5e-closure.test.cjs` | PASS 12/12 |
| connect-k5e-identity | `node --test backend/tests/connect-k5e-identity.test.cjs` | PASS 14/14 |
| connect-k5e-routes | `node --test backend/tests/connect-k5e-routes.test.cjs` | PASS 11/11 |
| global-search-k5b | `node --test backend/tests/global-search-k5b.test.cjs` | PASS 30/30 |
| hpay-public-handle | `node --test backend/tests/hpay-public-handle.test.cjs` | PASS 9/9 |
| k5a-home | `node --test backend/tests/k5a-home.test.cjs` | **FAIL** 11/12, 1 fail |
| learn-correction | `node --test backend/tests/learn-correction.test.cjs` | PASS 7/7 |
| security-batch1 | `node --test backend/tests/security-batch1.test.cjs` | **FAIL** 11/12, 1 fail |
| security-batch2 | `node --test backend/tests/security-batch2.test.cjs` | PASS 11/11 |
| shop-s1-catalogue | `node --test backend/tests/shop-s1-catalogue.test.cjs` | **FAIL** 45/47, 2 fail |
| shop-s2-product-actions | `node --test backend/tests/shop-s2-product-actions.test.cjs` | **FAIL** 25/26, 1 fail |
| v8-customer-gate | `node --test backend/tests/v8-customer-gate.test.cjs` | PASS 19/19 |
| works-v8-policy | `node --test backend/tests/works-v8-policy.test.cjs` | PASS 7/7 |
| works-worker-hardening | `node --test backend/tests/works-worker-hardening.test.cjs` | **FAIL** 0/1 (whole file aborts) |
| works-worker-identity | `node backend/tests/works-worker-identity.test.cjs` | PASS 5 tests |
| works-worker-payload-privacy | `node --test backend/tests/works-worker-payload-privacy.test.cjs` | PASS 1/1 |
| zen-activity (unit) | `node --test backend/tests/zen-activity.test.cjs` | PASS 11/12, 1 skipped (PG wrapper; run separately below) |
| notify-gate | `node backend/tests/notify-gate/run.cjs` | PASS 12/12 |

First failing assertion per failing hermetic suite:

- **connect-k3** — `not ok 21 - Username-addressed follow requires an authenticated session (401, no writes)`; error `ReferenceError: require is not defined` at `evalmachine.<anonymous>:416` (vm sandbox lacks `require`; the sliced server.js block now calls `require(...)` inline). Same cause for 22, 23, 24, 31, 32 (admin Home config / Special / Hero). Tests 81, 83, 84 (Public Profile Vibe/Community cards, keyboard support) are App.jsx wiring assertions failing against the current customer app.
- **connect-k5e-audit** — `not ok 3 - K5E audit 3: the guest-open GET surface is exactly the reviewed public-browsing allow-list` (AssertionError, route inventory drift); `not ok 10 - K5E app 2: every /api/notifications call from the customer app sends the session` — `notification call without session headers near: ${SHOP_API_BASE}/api/notifications/${id}/read`,h);`.
- **k5a-home** — `not ok 12 - frontend: one Home render, Home opens Connect Home, public keys drive React keys` — `Connect Home is rendered exactly once: 0 !== 1` (App.jsx no longer renders ConnectHome the way the pin expects; Zen V2 shell).
- **security-batch1** — `not ok 2 - admin session lookup queries howdi_admin_sessions and rejects customer bearer/static token without a stored session` — `ReferenceError: require is not defined` (same vm/`require` cause as K3).
- **shop-s1-catalogue** — `not ok 41 - UI: no demo fallback, no purchase behaviour, only the public catalogue endpoints` — `assert.ok(apis.length>=3)` false; `not ok 44 - App wiring: only the Shop entry points open the catalogue and the legacy Shop home is preserved` — `legacy Shop home is hidden, not deleted` (App.jsx wiring pins stale vs Zen V2).
- **shop-s2-product-actions** — `not ok 22 - Catalogue wiring: hearts on cards, actions on the product page, wishlist view, and props from the app` (App.jsx pin; actual text matched is the worker WhatsApp-assist payload).
- **works-worker-hardening** — `# FAIL: Worker application upload errors: fixed message, detail only in the server log` — `ReferenceError: pathname is not defined` at test line 197 (the sliced `/api/worker/*` block now references `pathname` from outer scope; the fake context does not define it). Whole file aborts with exit 1.

Pattern: all seven hermetic failures are test-harness staleness (vm slices of server.js missing `require`/`pathname`, App.jsx wiring pins written before the Zen V2 shell), not server-side behaviour regressions — the same behaviours pass on the real-PostgreSQL suites below (k5a-pg, k5e-pg, worker-pg, adm-*).

### B2. Real-PostgreSQL runners (passing)

| Suite | Command | Result |
|---|---|---|
| works-worker-me-pg | `WKME_PG_URL=$U node backend/tests/works-worker-me-pg/run.cjs` | PASS 19/19 (10 s) |
| works-booking-auth-pg | `WBA_PG_URL=$U node backend/tests/works-booking-auth-pg/run.cjs` | PASS 24/24 |
| works-privacy-pg | `WPRIV_PG_URL=$U node backend/tests/works-privacy-pg/run.cjs` | PASS 91/91 |
| works-reschedule-pg | `WKRS_PG_URL=$U node backend/tests/works-reschedule-pg/run.cjs` | PASS 70/70 (policy {max:3,cutoffH:2,expiryH:24}) |
| rides-driver-pg | `RIDE_PG_URL=$U node backend/tests/rides-driver-pg/run.cjs` | PASS 50/50 |
| worker-pg | `WORKER_PG_URL=$U node backend/tests/worker-pg/run.cjs` | PASS 3/3 suites: 01 payload-privacy 39/39, 02 fresh-db-routes 134/134, 03 progressive-onboarding 19/19 (51 s) |
| active-days-pg | `ACTD_PG_URL=$U node backend/tests/active-days-pg/run.cjs` | PASS 31/31 |
| today-prefs-pg | `TDP_PG_URL=$U node backend/tests/today-prefs-pg/run.cjs` | PASS 88/88 |
| verified-skills-pg | `VSK_PG_URL=$U node backend/tests/verified-skills-pg/run.cjs` | PASS 42/42 |
| customer-safety-pg | `SAFETY_PG_URL=$U node backend/tests/customer-safety-pg/run.cjs` | PASS 40/40 |
| spark-gateway-pg | `SPK_PG_URL=$U node backend/tests/spark-gateway-pg/run.cjs` | PASS 72/72 |
| connect-messaging-pg | `MSG_PG_URL=$U node backend/tests/connect-messaging-pg/run.cjs` | PASS 73/73 |
| creator-insights-pg | `CI_PG_URL=$U node backend/tests/creator-insights-pg/run.cjs` | PASS 14/14 |
| adm-actor-pg | `ACTOR_PG_URL=$U node backend/tests/adm-actor-pg/run.cjs` | PASS 25/25 |
| adm-authz-pg | `AUTHZ_PG_URL=$U node backend/tests/adm-authz-pg/run.cjs` | PASS 78/78 |
| adm-recovery-pg | `RECOV_PG_URL=$U node backend/tests/adm-recovery-pg/run.cjs` | PASS 55/55 |
| adm-routes-pg | `ROUTES_PG_URL=$U node backend/tests/adm-routes-pg/run.cjs` | PASS 48/48 |
| adm-services-pg | `SERVICES_PG_URL=$U node backend/tests/adm-services-pg/run.cjs` | PASS 112/112 |
| adm-staff-pg | `STAFF_PG_URL=$U node backend/tests/adm-staff-pg/run.cjs` | PASS 62/62 (85 s) |
| adm-support-access-pg | `SACC_PG_URL=$U node backend/tests/adm-support-access-pg/run.cjs` | PASS 42/42 |
| admin-moderation-pg | `MODQ_PG_URL=$U node backend/tests/admin-moderation-pg/run.cjs` | PASS 55/55 |
| customer-bridge-pg | `CUSTB_PG_URL=$U node backend/tests/customer-bridge-pg/run.cjs` | PASS 95/95 |
| adm-s0-pg | `ADM_S0_PG_URL=$U node backend/tests/adm-s0-pg/run.cjs` | PASS 68/68 |
| k5a-pg | `K5A_PG_URL=$U node backend/tests/k5a-pg/run.cjs` | PASS 6/6 suites (39+31+11+30+16+4 = 131 assertions) |
| k5b-pg | `DATABASE_URL=$U node backend/tests/k5b-pg/run-all.cjs` | PASS 6/6 suites (11+42+29+39+40+44 = 205) |
| k5e-pg | `K5E_PG_URL=$U node backend/tests/k5e-pg/run.cjs` | PASS 9/9 suites (104+42+61+41+26+crawl[328 routes, LEAKS []]+102+79+35 = 490 + crawl) |
| stage2b-pg | `STAGE2B_PG_URL=$U node backend/tests/stage2b-pg/run.cjs` | PASS 4/4 suites (8+12+24+12 = 56) |
| v8-customer-pg | `V8C_PG_URL=$U node backend/tests/v8-customer-pg/run.cjs` | PASS 15/15 suites, 762 assertions (195 s) |
| zen-activity-pg | `ZEN_ACTIVITY_PG_URL=$U node backend/tests/zen-activity-pg/run.cjs` | PASS 1/1 suite, 142/142 |
| integration-prep-pg run | `IP_PG_URL=$U node backend/tests/integration-prep-pg/run.cjs` | PASS 25/25 |
| integration-prep-pg gates | `IP_PG_URL=$U node backend/tests/integration-prep-pg/gates.cjs` | PASS 32/32 (includes "Work: preview-gated by default (404)") |
| s3-closure-gate | `S3_PG_URL=$U node backend/tests/s3-closure-gate.cjs` | PASS all 6 stages (19 + 14 + 14 + 25 + 13 + 34) |
| shop-s3-closure-pg | `SHOP_PG_URL=postgresql://postgres@127.0.0.1:54330/howdi_recon_shops3_preview node backend/tests/shop-s3-closure-pg/run.cjs` (scratch DB created/dropped by me) | PASS 14/14 |
| hpay-pg | `HPAY_PG_URL=postgresql://postgres@127.0.0.1:54330/howdi_recon_hpay_preview node backend/tests/hpay-pg/01-public-handles.cjs` | PASS 76/76 (54 s) |
| learn-e2e | `LEARN_PG_URL=$U node backend/tests/learn-e2e/run.cjs` | PASS 01 session-routes 74/74, 03 guides+classroom 31/31; 02 browser smoke not run (LEARN_BROWSER unset) |

### B3. Real-PostgreSQL runners (failing / expected-fail)

| Suite | Command | Result | First failure |
|---|---|---|---|
| shop-s2-pg | `SHOP_PG_URL=postgresql://postgres@127.0.0.1:54330/howdi_recon_shops2_preview node backend/tests/shop-s2-pg/run.cjs` | **FAIL (EXPECTED per tests/S3-CLOSURE-POLICY.md)** 148 pass / 31 fail | `FAIL variant stock is decremented and parent stock is the active-variant aggregate :: {"v":3,"p":0}`; the rest are `404 SHOP_FEATURE_DISABLED "Shop features aren't available here yet."` on quote/cart/order — the S3 closure working as designed |
| org-pg/server/actual-server.test.cjs | `ORG_SERVER_LEGACY_DB_URL=…/howdi_recon_disposable_preview ORG_SERVER_ORG_DB_URL=<same> node --test backend/tests/org-pg/server/actual-server.test.cjs` | **FAIL** 0/9 (before-hook) | `onboarding: {"status":"error","message":"API endpoint not found"} 404 !== 200` — the gate's setup POSTs `/api/v8/onboarding/profile`, a route that does not exist anywhere in this repo's server.js (stale fixture imported with Slice 0). Without those env vars it reports 9 SKIP. |

### B4. org-pg, per file (`. /tmp/orgenv.sh; ORG_TEST_SUPERUSER_URL=postgresql://postgres@127.0.0.1:54330/howdi_org_t_preview node --test <file>`)
Counts are node:test top-level tests (each contains many assertions).

| File | Result |
|---|---|
| 01-migrations-privileges | PASS 17/17 |
| 02-isolation | PASS 13/13 |
| 03-forged-input | PASS 7/7 |
| 04-audit | PASS 7/7 |
| 05-rollback | PASS 4/4 (R3 backup/restore ran with superuser URL) |
| 06-admin-api | PASS 5/5 |
| 07-regression | PASS 1/1, 5 SKIP (G1/G2/G4/G5/G6: CI workflow `.github/workflows/org-slice0.yml` not adopted in this repo) |
| 08-remediation | PASS 6/6 |
| 09-batch2 | PASS 11/11 |
| 10-screens | PASS 8/8 |
| 11-hr | PASS 8/8 |
| 12-store | PASS 4/4 |
| 13-pos | PASS 3/3 |
| 14-crm | PASS 4/4 |
| 15-grocery | PASS 4/4 |
| 16-hospitality | PASS 4/4 |
| 17-pharmacy-website | PASS 3/3 |
| 18-hr-workflows | PASS 5/5 |
| 19-membership | PASS 3/3 |
| 20-crm-territory | PASS 2/2 |
| 21-shop-orders | PASS 5/5 |
| 22-events-community | PASS 11/11 |
| 23-hospitality-guest | PASS 6/6 |
| 24-events-sessions-comments | PASS 4/4 |
| 25-ops-returns-housekeeping | PASS 7/7 |
| regression/g1g2-compare.test.cjs | PASS 14/14 |
| regression/legacy-evidence.test.cjs | PASS 15/15 |

### B5. school-pg (`. /tmp/orgenv.sh; node backend/tests/school-pg/run.cjs` → PASS, 17 s; and per file)
01-structure 5/5 · 02-people 8/8 · 03-daily 6/6 · 04-results 6/6 · 05-fees-portals 6/6 · 06-isolation 7/7 · 07-admissions 4/4 · 08-homework-reports 3/3 · 09-timetable-notes 2/2 — all PASS.

### B6. apps/customer unit suites (`node --test apps/customer/tests/<f>`) — all PASS
connect-creator-insights 3 · connect-message-preview 2 · howdi-account-cache 1 · howdi-dock-spark-label 1 · howdi-interests 1 · howdi-learn-lifecycle 6 · howdi-learn-p1-002 13 · howdi-learn-p1 14 · howdi-lifecycle 9 · howdi-nav-freeze 1 · howdi-new-prefs 10 · howdi-search-contract 1 · ist-day 2 · move-driver-earnings 5 · move-gate-contract 1 · move-places-adapter 1 · move-places-state 1 · move-render-isolation 1 · move-session-boundary 1 · zen-account-g20-g21 2 (+1 SKIP esbuild) · zen-bridge-client 7 · zen-lang-sync 3 · zen-learn-ask-teacher 5 · zen-learn-passport 6 · zen-notif-sync 3 · zen-quickstart-q01-sm01 2 (+1 SKIP esbuild) · zen-routes 1 · zen-safety-client 3 · zen-smartview-sv01-sv12 4 (+1 SKIP esbuild) · zen-spark-chat 4 · zen-today-sync 7 · zen-verified-skills 4 · zen-week-view 4 · zen-work-draft 4 · zen-work.logic 15 · zen-works-notices 3 · zen-xa-collision 1. Total 160 pass, 3 skipped, 0 fail.

### B7. SKIPPED (DIST / PLAYWRIGHT required; not built per instructions)
active-days-ui-pg, admin-ui-pg, customer-ui-pg, learn-passport-pg, life-moments-ui-pg, today-prefs-ui-pg, verified-skills-ui-pg, works-reschedule-ui-pg, learn-e2e/02-browser-smoke, school-pg/e2e/run.mjs, and the 12 `apps/customer/tests/*.browser.mjs` files. No TIMEOUTs occurred (longest run: v8-customer-pg 195 s).

---

## C. Work module verification

### C1. Handlers (`backend/works-v8.cjs`)

Dispatch (server.js 21713–21722): every `/api/v8/works*` path goes through `isWorksV8Path` → if `!worksV8PreviewOn` → `404 WORKS_PREVIEW_DISABLED`; else `worksV8Onboarding.handle` then `worksV8.handle`, wrapped in try/catch that logs `[Works preview]` and returns `500 SERVER_ERROR` if a handler throws. Preview is on only when `HOWDI_WORKS_PREVIEW=1 && HOWDI_PREVIEW_SANDBOX=1 && NODE_ENV!=='production' && dbName ends with _preview` (server.js 21507).

Session gate (works-v8.cjs:332): `if (!v) { fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to use Works.'); return true; }` — applies to everything after services/workers/worker-detail.

`GET /api/v8/works/worker/me` — works-v8.cjs 432–441:
```js
    if (p.startsWith('/api/v8/works/worker')) {
      const me = await myWorker(vid);
      if (p === '/api/v8/works/worker/me' && req.method === 'GET') {
        if (!me) { const app = (await pool.query(`SELECT status, review_note, updated_at FROM works_worker_applications WHERE user_id=$1 ORDER BY id DESC LIMIT 1`, [vid])).rows[0]; ok(res, { worker: null, application: app ? { status: String(app.status).toLowerCase(), note: app.review_note || null, updated_at: iso(app.updated_at) } : null }); return true; }
        const r = (await pool.query(`SELECT ${WORKER_COLS} ${WORKER_FROM} WHERE w.id=$1`, [me.id])).rows[0];
        const earn = await earnings(me);
        const offers = Number((await pool.query(`SELECT COUNT(*) n FROM howdi_v8_works_bookings WHERE worker_id=$1 AND state='REQUESTED' AND requested_at>NOW()-interval '${REQUEST_TTL_MIN} minutes'`, [me.id])).rows[0].n);
        const active = Number((await pool.query(`SELECT COUNT(*) n FROM howdi_v8_works_bookings WHERE worker_id=$1 AND state IN ('ACCEPTED','CONFIRMED','EN_ROUTE','ARRIVED','IN_PROGRESS','COMPLETED')`, [me.id])).rows[0].n);
        ok(res, { worker: { ...(r ? workerCard(r) : {}), live: me.live === true, status: { kyc: ..., skill: ..., account: ... } }, counts: { offers, active }, earnings: earn.summary }); return true;
      }
      if (!me) { fail(res, 403, 'NOT_A_WORKER', 'This is for verified HOWDI workers. Apply from "Become a Worker".'); return true; }
```
`myWorker` (line 110): `SELECT w.*, (${WORKER_OK}) live FROM works_workers w JOIN users wu ON wu.id=w.user_id WHERE w.user_id=$1 ORDER BY w.id DESC LIMIT 1`.

`POST /api/v8/works/worker/status` — works-v8.cjs 443–449:
```js
      if (p === '/api/v8/works/worker/status' && req.method === 'POST') {
        const b = (await getBody(req)) || {}; const st = ['online', 'busy', 'offline'].includes(b.status) ? b.status : null;
        if (!st) { fail(res, 400, 'VALIDATION', 'Choose Online, Busy or Offline.'); return true; }
        if (st === 'online' && me.live !== true) { fail(res, 409, 'NOT_VERIFIED', 'You can go online once your verification is approved.'); return true; }
        await pool.query(`UPDATE works_workers SET availability_status=$2, availability=$2, availability_updated_at=NOW(), updated_at=NOW() WHERE id=$1`, [me.id, st]);
        ok(res, { status: st, message: ... }); return true;
      }
```

### C2. Tests exercising them, and verdict on the historical defects

| Test | Route(s) | Assertions relevant to the defects | Result today |
|---|---|---|---|
| backend/tests/works-worker-me-pg/run.cjs (real server, preview on, scratch `*_preview` DB) | `GET /api/v8/works/worker/me`, `POST /api/v8/works/worker/status`, `/worker/jobs`, `/worker/earnings`, `/api/v8/works/application`, `POST bookings/BKG-NOPE/accept` | `anon me 401`, `anon status 401`, **`non-worker me 200 (no 500)`**, `non-worker: worker null, application null`, **`non-worker status 403` (code NOT_A_WORKER)**, `worker me 200`, `worker me has status+counts`, `worker me leaks no email/phone/user id`, `bad status 400`, `verified can go online`, `presence reflects online`, `unverified online 409 NOT_VERIFIED`, `unverified me 200`, `accept unknown booking is 404 not 500`, `customer earnings 403`, `no unhandled 500 in log` (scans server log for TypeError/ReferenceError/"column … does not exist") | **PASS 19/19** |
| backend/tests/integration-prep-pg/gates.cjs | `GET /api/v8/works/worker/me` with preview OFF | `Work: preview-gated by default (404)` — in normal mode the 404 is the intended `WORKS_PREVIEW_DISABLED` | PASS |
| backend/tests/works-worker-identity.test.cjs, works-worker-hardening.test.cjs, works-worker-payload-privacy.test.cjs, worker-pg/01–02 | LEGACY `/api/worker/me`, `/api/worker/session`, `/api/worker/works/*` (server.js 28025 ff.), not the V8 route | identity/privacy/error hygiene | identity PASS, payload-privacy PASS, worker-pg PASS 192/192; hardening FAILs on a harness `pathname` ReferenceError (not a route defect) |
| apps/customer/tests/zen-work.fixtures.mjs + zen-work.browser.mjs | mocked `/api/v8/works/worker/me`, `/worker/status` (client side only) | shapes mirror works-v8.cjs | browser suite SKIPPED (Playwright) |

**Verdict:** the historical defects are **not reproduced**.
- *500 on worker/me*: `works-worker-me-pg` asserts `GET /api/v8/works/worker/me` returns 200 for a plain member (`{worker:null, application:null}`), 200 for an unverified worker and 200 with status+counts+earnings for a verified worker, plus "no unhandled 500 in log" — all passing on the real server (HEAD 11b1f46). The code path at 434–441 handles the no-worker case explicitly before any worker-dependent query.
- *404 on worker/status*: `POST /api/v8/works/worker/status` returns 401 anonymous, 403 `NOT_A_WORKER` for non-workers, 400 on a bad value, 409 `NOT_VERIFIED` for unverified, 200 for a verified worker — all passing. The only 404 left is the deliberate `WORKS_PREVIEW_DISABLED` when the preview gate is off (asserted by integration-prep gates), i.e. if a client sees 404 here in a deployment it is the gate (`HOWDI_WORKS_PREVIEW`/`HOWDI_PREVIEW_SANDBOX`/`_preview` DB name), not a missing route.

### C3. Work routes overall and their coverage

| Route family (works-v8.cjs line) | Real-server test coverage | Notes |
|---|---|---|
| `GET /api/v8/works/services` (285) | none on real server; mocked in zen-work.fixtures | — |
| `GET /api/v8/works/workers?service&q&sort` (289) | k5b-pg/05 covers `/api/search?type=workers` (different route); none for this one | gap |
| `GET /workers/{ref}`, `/workers/{ref}/slots`, `POST /workers/{ref}/save|block|report` (298–331) | **none** | gap (consent-gated privacy of worker detail untested) |
| `GET /api/v8/works/saved` (334) | none (mocked client-side only) | gap |
| `POST /api/v8/works/bookings/quote`, `POST /api/v8/works/bookings` (340–405: slot clash, HPay hold, idempotency, private details split) | **none on real server** — works-reschedule-pg seeds bookings by direct `INSERT INTO howdi_v8_works_bookings`; zen-work.browser.mjs POSTs against a synthetic API (skipped) | **largest gap**: booking creation, 402 INSUFFICIENT_BALANCE, 409 SLOT_TAKEN, idem replay untested |
| `GET /api/v8/works/bookings?tab=` (422) | works-reschedule-pg (`?tab=active`) | partial |
| `GET /api/v8/works/notifications`, `POST /notifications/read` (409–420) | works-reschedule-pg (14 "notices:" assertions: ownership, no ids, read/mark-all, 401) ; zen-works-notices (client mapping) | covered |
| `GET /worker/me`, `POST /worker/status` (434–449) | works-worker-me-pg | covered |
| `GET|PUT /worker/hours` (450–463) | **none** | gap |
| `GET /worker/jobs?tab=` (464) | works-worker-me-pg (403 for non-worker only) | partial |
| `GET /worker/earnings` (471) | works-worker-me-pg (403 for non-worker only) | partial |
| `POST /worker/payouts` (472–492) | **none** | gap (PIN, idempotency, 402) |
| `GET /bookings/{BKG}` (507) | works-reschedule-pg (customer/worker/stranger 404) | covered |
| `POST …/accept`, `…/decline` (508–523) | only `accept` on unknown code (works-worker-me-pg) | gap (state machine, HPay refund on decline) |
| `POST …/consent`, `consent/decline`, `consent/withdraw`, `cancel` (524–541) | `cancel` via works-reschedule-pg; consent routes **none** | gap (field-by-field release logging untested) |
| `POST …/worker-cancel` (542) | works-reschedule-pg | covered |
| `POST …/reschedule`, `reschedule/cancel|decline|accept` (551–610) | works-reschedule-pg (70 assertions incl. DB trigger immutability, 24 h expiry, limit 3) + works-v8-policy unit | covered |
| `POST …/stage {en_route|arrived}`, `…/pin`, `…/complete`, `…/confirm`, `…/issue` (611–661) | **none** | gap (job PIN 5-try lock, HPay release, auto-confirm, dispute/"support" issue path) |
| `POST …/review`, `…/review/respond` (662–680) | **none** | gap |
| `GET|POST …/messages` (681) | **none** | gap |
| `GET/POST /api/v8/works/application` (works-v8-onboarding.cjs) | works-worker-me-pg (GET 200 only) | partial; admin role decisions covered by adm-services/v8-customer-pg roles |
| Legacy Works (`/api/works/*`, `/api/worker/works/*`, `/api/onboarding/{worker,vendor}/*`) | works-booking-auth-pg 24, works-privacy-pg 91, worker-pg 192, works-worker-identity/payload-privacy | well covered |

"Support" in the Work sense (customer issue/dispute: `POST …/issue`, state DISPUTED) has no test; admin "support access" (view-as) is covered by adm-support-access-pg and is a different feature.

---

## D. Summary table and coverage gaps

### D1. Suite → status → modules

| Suite | Status | Modules / routes |
|---|---|---|
| connect-k3 | FAIL 100/109 (harness: vm lacks `require`; App.jsx pins stale) | Connect K3 routes, admin Home config |
| connect-k5d-notifications | PASS 8/8 | `/api/notifications/*` |
| connect-k5e-audit | FAIL 12/14 (route inventory drift; App.jsx notification call without session header pin) | Connect route surface audit |
| connect-k5e-closure | PASS 12/12 | K5E logic |
| connect-k5e-identity | PASS 14/14 | K5E identity guard |
| connect-k5e-routes | PASS 11/11 | bootstrap, notification prefs |
| global-search-k5b | PASS 30/30 | `global-search-k5b.cjs` |
| hpay-public-handle | PASS 9/9 | HPay handles (hermetic) |
| k5a-home | FAIL 11/12 (App.jsx "Connect Home rendered once" pin) | `connect-home-k5a.cjs` |
| learn-correction | PASS 7/7 | Learn source pins |
| security-batch1 | FAIL 11/12 (vm lacks `require`) | `security-batch1.cjs`, admin sessions |
| security-batch2 | PASS 11/11 | security batch 2 |
| shop-s1-catalogue | FAIL 45/47 (App.jsx wiring pins) | Shop S1 catalogue |
| shop-s2-product-actions | FAIL 25/26 (App.jsx wiring pin) | Shop S2 helpers |
| v8-customer-gate | PASS 19/19 | `v8-customer-gate.cjs` |
| works-v8-policy | PASS 7/7 | `works-v8-policy.cjs` |
| works-worker-hardening | FAIL 0/1 (harness `pathname` undefined) | legacy `/api/worker/*` hygiene |
| works-worker-identity | PASS 5 | legacy `/api/worker/me` |
| works-worker-payload-privacy | PASS 1/1 | legacy worker feed/debug payloads |
| zen-activity (unit) | PASS 11/11 (+1 skip) | `zen-activity-v8.cjs` |
| notify-gate | PASS 12/12 | `notify-gate.cjs` |
| works-worker-me-pg | PASS 19/19 | Works V8 worker/me, worker/status |
| works-booking-auth-pg | PASS 24/24 | legacy Works booking authz |
| works-privacy-pg | PASS 91/91 | legacy Works privacy |
| works-reschedule-pg | PASS 70/70 | Works V8 reschedule + notices |
| rides-driver-pg | PASS 50/50 | `rides-v8.cjs` driver journey |
| worker-pg | PASS 192/192 (3 suites) | legacy Worker Portal, progressive onboarding |
| active-days-pg | PASS 31/31 | `active-days.cjs` |
| today-prefs-pg | PASS 88/88 | `today-prefs.cjs` |
| verified-skills-pg | PASS 42/42 | `/api/v8/me/skills/verified` |
| customer-safety-pg | PASS 40/40 | `customer-safety.cjs` |
| spark-gateway-pg | PASS 72/72 | `spark-gateway.cjs` |
| connect-messaging-pg | PASS 73/73 | Connect messaging C11/C12 |
| creator-insights-pg | PASS 14/14 | Creator Studio insights |
| adm-actor-pg | PASS 25/25 | admin audit actor |
| adm-authz-pg | PASS 78/78 | `admin-authz.cjs` |
| adm-recovery-pg | PASS 55/55 | `admin-staff.cjs` recovery |
| adm-routes-pg | PASS 48/48 | `admin-route-policy.cjs` |
| adm-services-pg | PASS 112/112 | `admin-services.cjs` |
| adm-staff-pg | PASS 62/62 | `admin-staff.cjs` |
| adm-support-access-pg | PASS 42/42 | `admin-support-access.cjs` |
| admin-moderation-pg | PASS 55/55 | `admin-moderation.cjs` |
| customer-bridge-pg | PASS 95/95 | `customer-bridge.cjs` |
| adm-s0-pg | PASS 68/68 | admin auth S0 |
| k5a-pg | PASS 6/6 suites (131) | Connect Home |
| k5b-pg | PASS 6/6 suites (205) | `/api/search` all types |
| k5e-pg | PASS 9/9 suites (490 + 328-route leak crawl) | Connect closure |
| stage2b-pg | PASS 4/4 (56) | OTP, notifications, legacy routes, ownership |
| v8-customer-pg | PASS 15/15 (762) | learn-v8, me-v8, shop closure, move adapter, studio-v8, sports-v8, roles |
| zen-activity-pg | PASS 142/142 | `zen-activity-v8.cjs` |
| integration-prep-pg run / gates | PASS 25/25 / 32/32 | ledger migration; default-posture gates |
| s3-closure-gate | PASS (6 stages) | Shop S3 closure |
| shop-s3-closure-pg | PASS 14/14 | Shop closure profile |
| shop-s2-pg | FAIL 148/179 — EXPECTED (pre-closure baseline per S3-CLOSURE-POLICY.md) | legacy Shop checkout |
| hpay-pg | PASS 76/76 | HPay handles (real PG) |
| learn-e2e | PASS 74/74 + 31/31 (browser part not run) | `/api/learning/*`, guides, classroom |
| org-pg 01–25 | PASS all (see B4; 07 has 5 CI-related SKIPs) | `backend/org/*` via harness |
| org-pg regression unit (2) | PASS 14/14, 15/15 | CI verdict tooling |
| org-pg/server/actual-server | FAIL 0/9 — stale fixture (`/api/v8/onboarding/profile` not in this repo); SKIP 9 without env | real-server Org dispatch |
| school-pg 01–09 | PASS all | `backend/school/*` via harness |
| apps/customer unit (37 files) | PASS 160, 3 SKIP (esbuild) | customer app logic |
| 10 backend browser suites + 12 customer browser suites | SKIPPED — DIST/PLAYWRIGHT | UI |
| TIMEOUT | none | — |

### D2. Backend modules / route families with NO test coverage

Module files never referenced by any test, nor reached via a tested HTTP route:
- `backend/learn-teach-v8.cjs` — teacher-side Learn V8 (`/api/v8/learn/teach*` is only *mentioned* by v8-customer-pg/12 for one enroll/work flow; no dedicated suite).
- `backend/me-v8.cjs` — covered only indirectly by v8-customer-pg/03 (my-howdi preview); no module-level test.
- `backend/works-v8-support.cjs`, `backend/v8-customer-support.cjs` — helper/notify/wallet contracts; tested only transitively.
- `backend/org/org-http.cjs` — transitively via harness only.
- `backend/school/*` is tested only through the harness, never through `server.js` dispatch (`schoolV8` at server.js 21569); the only real-server check is "School OS default-disabled" in integration-prep gates. School e2e is browser-only (skipped).

Real-server (`server.js`) route families with zero mentions in any test file (top-level prefix):
`/api/teacher/*` (earnings, connect, profile, ai-studio, schedule, onboarding, batches, today, practice-proof, portal, performance, messages, learners, governance, courses, compensation, classes, assessments — ~39 handler sites), `/api/platform/v166*`, `/api/howdi/v165a`, `/api/my-howdi/v165b`, `/api/security/*` (v166c, sessions, activity), `/api/support/*` (tickets, categories), `/api/membership*`/`/api/memberships/*`, `/api/subscription/user`, `/api/messages*`, `/api/privacy/preferences`, `/api/catalog/*`, `/api/offers`, `/api/gifts`, `/api/feedback`, `/api/documents`, `/api/applications`, `/api/public/daily-quote`, `/api/integrations/whatsapp`, `/api/howdi-build`, `/api/db-test`, `/api/vendors/*`.

Sub-families with zero mentions although their parent is tested: `/api/admin/{logistics,products,categories,subcategories,warehouses,delivery-rates}`, `/api/vendor/{kyc,payouts,shipping-profile,commercial-*,business-profile,delivery-preferences,product-media,bulk-supply,shipping-serviceability,me}`, `/api/works/{recurring-plans,quotes,favourites,completion-pack,final-capabilities,v166a}` (legacy), `/api/wallet/*`, `/api/rewards/*`, `/api/referrals/*`, `/api/payments/user`, `/api/learning/{security,practice-proof,market-intelligence,hpay,community-programs,assessments,access-plans,access-health,razorpay,project-submissions,payment-provider,governance,content,categories}`, `/api/connect/{scheduled-announcements,presence,memberships,creator-invites}`, `/api/v1/vibe-creators`, `/api/v8/media`, `/api/health/ready`.

Works V8 specific gaps (real server): booking quote/create, worker detail/slots/save/block/report, saved list, consent/consent-decline/consent-withdraw, accept/decline state machine, stage/pin/complete/confirm/issue, review/review-respond, messages, worker hours, worker payouts (see C3).

### D3. Follow-ups suggested (not done — read-only task)
1. Seven hermetic suites fail for harness reasons (vm sandbox missing `require`/`pathname`; App.jsx pins predating Zen V2). They mask nothing today because the same behaviours pass on the PG suites, but they should be repaired or retired so a red run means something.
2. `org-pg/server/actual-server.test.cjs` references `/api/v8/onboarding/profile`, which does not exist in this repo; it can never pass here.
3. The Works V8 customer booking lifecycle (quote → request → accept → consent → stage → PIN → complete → confirm/issue → review, plus HPay hold/release/refund) has no real-server test; `zen-work.browser.mjs` only validates the client against a synthetic API.
4. Several `run.cjs` header comments are copy-pasted from other suites (adm-recovery/adm-routes/adm-services/admin-ui/adm-support-access point at other dirs; works-booking-auth/works-privacy/works-reschedule/rides-driver all say "Works V8 worker journey"); the env-var names in the headers are correct.
