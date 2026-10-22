# 1. Verified implementation inventory

Reconciliation checkpoint 22 Oct 2026 (IST). Branch `integration/batch-c-candidate-20261021`, HEAD `11b1f46`. Read-only inspection; no code changed. "VERIFIED" below means a real-PostgreSQL or real-server suite exercising the feature passed on HEAD today (see `07-test-evidence.md`, source `recon/tests.md`). "REPORTED" means it exists in code and was reported in a batch but has no passing test that exercises it against the server.

## 1.1 Branch state

| Check | Result |
|---|---|
| Branch / HEAD | `integration/batch-c-candidate-20261021` @ `11b1f46` |
| Origin | `bhaskarriazz/howdi-superapp` (= HOWDI-SuperApp). `origin/main` = `5f3af8c` "Import verified 2026 frozen HOWDI baseline"; integration is 108 commits ahead, 0 behind |
| Batch 1–26 commits | all 29 SHAs in the handoff table exist and are ancestors of HEAD |
| Migrations | `backend/migrations/0001…0027` + `bootstrap` (0027 = housekeeper role + `hot_orders.billed_at`) |
| Tracked files | 746; `backend/private_uploads/` ignored and untracked. **The test uploads removed in `615157e` are still present in history (`fc6ca43`, `f764262`).** Purging needs a history rewrite = force-push → BLOCKED — APPROVAL (founder) |
| Local branches merged into integration | `claude/school-os`, `claude/visual-b2-responsive-20261021`, `feat/batch-a-visual-fixes-20261021`, `fix/adm-s0-on-visual-b2-20261021`, `claude/zen-v2-completion`, `claude/shop-s3-*` |
| **Unmerged local work** | `claude/learn-payments-integrity` (3 commits: fail-closed Razorpay config module, idempotent order/verify, local webhook, PG tests) and `fix/adm-s0-vibe-admin-auth-20261021` (same + ADM-S0; ADM-S0 itself is already in integration via `fix/adm-s0-on-visual-b2`). Status: UNVERIFIED HISTORICAL IMPLEMENTATION, financial → BLOCKED — APPROVAL |
| **Unmerged remote branches (same root)** | `origin/claude/notif-foundation` (1 commit, shared Zen notification logic, based on `5e14cbb`), `origin/claude/sec-h2-vendor-register-phone-binding` (1 commit on `5f3af8c`: public vendor registration no longer creates accounts — a security fix NOT in integration; needs rebase onto HEAD), `origin/claude/sec-c1-vibe-admin-auth` (superseded by ADM-S0) |
| **Unrelated-history remote branches** | `origin/codex/phase2-postgres-ci-verification` (119 commits, 16–19 Oct, no common ancestor): `backend/auth/*` (provider-neutral email auth, Google verifier, link/recovery/corporate-credential lifecycle), `backend/identity/*` (subject/authority scopes, relationship approval), assisted-sales slices 1–3, learn-commercial, their SQL migrations, and a 113-file customer app. `origin/codex/work-runtime-fixes` (2 commits, same root) — its "add authenticated worker status endpoint" is already superseded by `works-v8.cjs`. None of this is in integration. Status: UNVERIFIED HISTORICAL IMPLEMENTATION → explicit founder decision needed (see register DEP-001) |
| Other repos | `HOWDISHOP` clone at `/home/claude/howdishop` (branches `org/slice-0`, `ci/b1-reliability`, several `codex/*`); `Howdi`, `HOWDI-Verification-CI` listed but not inspected (not needed for this branch; reconcile only if a feature is claimed there) |

## 1.2 Surface totals

| Surface | Count | Source |
|---|---|---|
| Modular backend routes (new-generation handlers) | 721 | `recon/routes.md` §2–3 |
| Legacy inline route sites in `server.js` | ≈1,500 (≈311 prefix families) + 185 `app.*` registrations | `recon/routes.md` §4 |
| Customer screen IDs registered (Zen maps + Connect) | 519 — LIVE 83 · PARTIAL 62 · PROPOSAL-LIVE 180 · PREVIEW 74 · UNAVAILABLE 120 | `recon/screens.csv` |
| Test suites | 74 backend entries + 51 customer files; every real-PG suite passed on HEAD; 7 hermetic suites fail for harness-staleness reasons; 22 browser suites skipped (need DIST + Playwright) | `recon/tests.md` |
| Admin API paths classified by the fail-closed route policy | 270 / 0 unclassified (static check, Batch 26) | `docs/BATCH26_EVIDENCE.md` |

## 1.3 Module inventory

Classification uses the handoff's exact labels. "Screens" = IDs in the registry; status per screen is in `04-visual-acceptance-ledger.csv`.

### Identity, authentication, global account
| Item | Status | Evidence / notes |
|---|---|---|
| Password + phone-OTP sign-in, sessions, logout, logout-all, admin revoke (`/api/auth/*`, server.js 32740–33721) | FUNCTIONAL — VERIFIED | stage2b-pg 56/56 (OTP, ownership) |
| `getSessionUserFromRequest` (server.js:9279) | PARTIAL | checks token/active/expiry, **not `account_status`**; each module re-checks differently; `orgViewer` (server.js:21563) checks nothing → DEP-010 (P0 candidate, verify) |
| Google account linking / OAuth | MISSING on this branch | exists only on `origin/codex/phase2-…` (`backend/auth/google-verifier.cjs`, `link-service.cjs`) — unverified, unrelated history |
| Email OTP / recovery / corporate credential lifecycle | MISSING on this branch | same parallel branch |
| Passkeys, PIN, device security | MISSING | no code anywhere inspected |
| My HOWDI profile/family/size (`me-v8.cjs`) | FUNCTIONAL — VERIFIED | v8-customer-pg/03 |
| Deletion request (30-day, cancel) | PARTIAL / route closed | handler exists (me-v8:117–142) but `v8-customer-gate` answers `ME_FEATURE_DISABLED`; no executor anywhere → BLOCKED — APPROVAL for execution |
| Data export | BACKEND ONLY, route closed | me-v8:143; gate-closed |
| Rewards / wallet | BACKEND ONLY, closed | me-v8 rewards closed; legacy `/api/wallet/credit` lets any user credit own internal wallet (DEP-012) |
| Public @handle | FUNCTIONAL — VERIFIED (multiple copies) | `howdi_connect_profiles.public_username`; resolution duplicated 9+ times (DEP-040) |

### Organisation OS (`backend/org/*`, migrations 0001–0027)
| Item | Status | Evidence |
|---|---|---|
| Tenancy, RLS, spaces, memberships, roles, capabilities (50 codes), invitations, join requests, audit chain | FUNCTIONAL — VERIFIED | org-pg 01–06, 08–10, 19–20 |
| Branches, departments, employee records, leave, attendance | FUNCTIONAL — VERIFIED | org-pg 11, 18 |
| HR2: recruitment, onboarding, rosters, tasks, policies/docs, performance, exit | FUNCTIONAL — VERIFIED | org-pg 18 |
| Expense claims (records only) | FUNCTIONAL — VERIFIED | org-pg 25 X2 |
| Settings, service catalogue, branch hours | FUNCTIONAL — VERIFIED | org-pg 25 X1 |
| Store ledger, items, suppliers, transfers, adjustments, batches, reorder | FUNCTIONAL — VERIFIED | org-pg 12 |
| Purchase orders + goods receipt, labels data | FUNCTIONAL — VERIFIED | org-pg 25 X3 |
| POS counters/shifts/bills/discount/return/void/summary; batch selection | FUNCTIONAL — VERIFIED | org-pg 13, 25 X4 |
| CRM leads/pipeline/quotes/orders/territories/targets | FUNCTIONAL — VERIFIED | org-pg 14, 20 |
| Grocery config/slots/baskets/orders/pick/pack/dispatch; customer ordering by code; returns | FUNCTIONAL — VERIFIED | org-pg 15, 21, 25 X5 |
| Hospitality rooms/reservations/check-in-out/menus/tables/orders/kitchen/bills; guest booking; housekeeping; room service → room bill; housekeeper role | FUNCTIONAL — VERIFIED | org-pg 16, 23, 25 X6–X7 |
| Pharmacy staff catalogue/stock/batches | FUNCTIONAL — VERIFIED | org-pg 17 |
| Website drafts/pages/themes/versions/SEO (no publish) | FUNCTIONAL — VERIFIED | org-pg 17 |
| Events, sessions, attendance, volunteers; community posts/polls/comments/reports/history | FUNCTIONAL — VERIFIED | org-pg 22, 24 |
| Org Admin API v1 (staff) | FUNCTIONAL — VERIFIED (dev role map only) | org-pg 06; production role mapping missing (DEP-033) |
| Org dispatch through real `server.js` | PARTIAL evidence | `org-pg/server/actual-server.test.cjs` is a stale fixture (0/9, references `/api/v8/onboarding/profile` which does not exist) → DEP-052 |
| Configuration Studio CFG001–010 | SCREEN ONLY (UNAVAILABLE states) | no storage, no routes |
| Org discovery / public directory, closure/offboarding, subscription & billing | SCREEN ONLY | ORG013 lists own orgs only; ORG016/ORG018 Pend |

### School OS (`backend/school/*`)
| Item | Status | Evidence |
|---|---|---|
| Tenants, years, classes, sections, subjects, students, guardians, homework, submissions, review, attendance, marks, report cards, fee records, timetable, notes, reports | FUNCTIONAL — VERIFIED (harness) | school-pg run + 01–09 |
| Dispatch via `server.js` (`schoolV8` at 21569) | FUNCTIONAL — REPORTED | only "School OS default-disabled" gate asserted in integration-prep; school e2e is browser-only (skipped) |
| College-specific structures (semesters, credits, programmes, transcripts) | MISSING | CA01–CA03 reuse the School model |

### Learn (V8) and legacy Learn & Earn (V19)
| Item | Status | Evidence |
|---|---|---|
| V8 learner: courses, lessons, quizzes, batches, doubts, practice, work submission, approval, Skill Passport, certificates (owner-only) | FUNCTIONAL — VERIFIED | v8-customer-pg (762 checks), learn-passport-pg (browser part skipped), verified-skills-pg 42 |
| V8 teacher authoring (`learn-teach-v8.cjs`) | FUNCTIONAL — REPORTED | only one enrol/work flow touched by v8-customer-pg/12; no dedicated suite (DEP-050) |
| Paid enrolment | BLOCKED — APPROVAL | `503 PAYMENT_PROVIDER_REQUIRED` by design |
| Legacy `/api/learning/*` | FUNCTIONAL — VERIFIED (subset) | learn-e2e 74+31 |
| Legacy `/api/teacher/*` (~100 routes) | FUNCTIONAL — REPORTED, untested | zero test mentions (DEP-051) |
| **Legacy Razorpay purchase path** `POST /api/learning/course-purchases/:id/razorpay-order|verify` (server.js 39886–39940) | BLOCKED — APPROVAL but **not closed by code** | env-gated only (`RAZORPAY_KEY_ID/SECRET`); not under S3 gate; no test asserts closure → DEP-011 (P0) |

### Connect, Creator, Events, Community, Sports, Agriculture
| Item | Status | Evidence |
|---|---|---|
| Connect Home K5A, Search K5B, K5E closure, messaging, follow mgmt, collections, preferences, safety blocks/reports | FUNCTIONAL — VERIFIED | k5a-pg, k5b-pg, k5e-pg (490 + 328-route leak crawl), connect-messaging-pg, customer-safety-pg |
| Connect legacy capabilities (14 checked) | 10 BACKEND ONLY, 4 CONNECTED, 0 MISSING | `recon/routes.md` §6: ask-feed, city-knowledge, learning-paths, social-graph, legacy profile-safety, shared-collections, time-capsules, institution-community, unread-count, creator-revenue-history have handlers and no UI caller |
| `/api/connect/prompts` (C04/JV02–05 trending prompts) | MISSING on backend | UI calls it; no handler (DEP-023) |
| Vibes discovery/search/related/recently-viewed/commerce communities/creator-inbox (legacy App.jsx) | MISSING on backend | `recon/routes.md` §7; legacy UI paths (DEP-024) |
| Studio: creator requests, media (private), rights metadata, farms, crops, schemes read | FUNCTIONAL — VERIFIED | v8-customer-pg/14 |
| Sports (adult-only, teams, venues, tournaments, academies) | FUNCTIONAL — VERIFIED | v8-customer-pg/15 |
| Events/community (org-scoped) | FUNCTIONAL — VERIFIED | org-pg 22, 24 |
| Public discovery, ticketing, live scores, fan clubs, film screens | SCREEN ONLY / UNAVAILABLE | SPT002/013/016/017, SPD005/006, FIL005/007 confirmed unavailable |

### Spark
| Item | Status | Evidence |
|---|---|---|
| Mock gateway: conversations, SSE streaming, cancel, quotas, assistants, routing, soft-delete | FUNCTIONAL — VERIFIED | spark-gateway-pg 72/72 |
| Real provider, search/citations, voice, snap/vision, SmartView, actions | BLOCKED — APPROVAL + BLOCKED — TECHNICAL DEPENDENCY | provider ≠ mock → 503 by design; SP03/SP04 preview-only |

### Move
| Item | Status | Evidence |
|---|---|---|
| Preview rides: quote, booking, offers, accept/decline, consent, PIN, complete, history, ratings, cases (own view), admin assign/zone/cases | FUNCTIONAL — VERIFIED (customer+driver) | rides-driver-pg 50/50 |
| Admin `/api/admin/v8/rides/*` (9 routes) | FUNCTIONAL — REPORTED | zero tests (DEP-053) |
| SOS, live location, calls, tips, payouts | BLOCKED — APPROVAL | preview ledger only on `*_preview` DBs |

### Work (Works V8 + two legacy generations)
| Item | Status | Evidence |
|---|---|---|
| `GET /api/v8/works/worker/me`, `POST /api/v8/works/worker/status` | FUNCTIONAL — VERIFIED | works-worker-me-pg 19/19: non-worker → 200 `{worker:null}`, status 401/403/400/409/200, "no unhandled 500 in log". **Historical 500/404 not reproduced.** The only 404 is the intentional preview gate (`WORKS_PREVIEW_DISABLED`, asserted by integration-prep gates). There is no `GET /worker/status` — the spec, not the code, is wrong if it lists one |
| Worker onboarding/applications, reschedule, notices, bookings tab/detail/cancel | FUNCTIONAL — VERIFIED | works-reschedule-pg 70, worker-pg 192, works-booking-auth 24, works-privacy 91 |
| Booking quote/create, accept/decline state machine, consent, stage/PIN/complete/confirm/issue, review, messages, worker hours, payouts (V8) | FUNCTIONAL — REPORTED | handlers exist (`works-v8.cjs`), **no real-server test** (DEP-054) |
| Three coexisting generations (`/api/worker/*`, `/api/works/worker/*` app routes, `/api/v8/works/*`) | RETIRED / DUPLICATE candidates | only V8 reachable from Zen UI (DEP-041) |
| Legacy UI `quote-response` / `reschedule-response` | MISSING on backend | `recon/routes.md` §7 |
| Wages, payouts | BLOCKED — APPROVAL | sandbox ledger only |

### Shop and Grocery (customer)
| Item | Status | Evidence |
|---|---|---|
| S1 catalogue (public reads), wishlist, G14 Saved | FUNCTIONAL — VERIFIED | shop-s1 (45/47, 2 stale pins), v8-customer-pg, HomeSettings |
| Checkout, orders, vendor order/return/shipment writes | BLOCKED — APPROVAL (S3 closure) | s3-closure-gate 6 stages, shop-s3-closure-pg 14/14; shop-s2-pg 148/179 is the expected pre-closure baseline |
| S2 account cart mirror (`/api/shop/cart*`) | MISSING on backend (UI degrades to device cart) | `recon/routes.md` §7 |
| Grocery-by-code ordering + returns (SH11/SH12) | FUNCTIONAL — VERIFIED | org-pg 21, 25 |

### Admin and platform governance
| Item | Status | Evidence |
|---|---|---|
| Staff sessions, MFA, recovery, grants, maker/checker, route policy, support access (consented, time-limited), moderation queue, services (boost/subscriptions/smartview) | FUNCTIONAL — VERIFIED | adm-staff 62, adm-authz 78, adm-routes 48, adm-recovery 55, adm-actor 25, adm-services 112, adm-support-access 42, admin-moderation 55, adm-s0 68 |
| Admin v8 works/rides, `/api/teacher/*`, V16.5/16.6 platform packs | FUNCTIONAL — REPORTED, untested | `recon/tests.md` D2 |
| Legacy finance admin writes | BLOCKED — APPROVAL (MONEY_DISABLED) | adm-routes-pg |

### Payments / HPay
| Item | Status | Evidence |
|---|---|---|
| HPay handles, internal ledgers, bill/tender records | FUNCTIONAL — VERIFIED (records only) | hpay-pg 76 |
| Live capture, wallet transfer, refunds, payouts, settlement | BLOCKED — APPROVAL | 5 separate off-switches (S3, MONEY_DISABLED, PAYMENTS_OFF, HPAY 503, sandbox flags) + the env-gated Razorpay path (DEP-011) |

### Website, Pharmacy, Family, Life
| Item | Status |
|---|---|
| Website publishing, domains, analytics | BLOCKED — APPROVAL (SCREEN ONLY beyond drafts) |
| Pharmacy prescriptions, dispensing, patient records | BLOCKED — APPROVAL; MED004–010/012 UNAVAILABLE |
| Family (7 screens), Life (16 screens) | SCREEN ONLY (UNAVAILABLE); backend: family group in me-v8 only |

## 1.4 Things the handoff lists that need correcting
1. §4.14 historical Work defects: not reproducible on HEAD (tests above). Keep the item as "verify in deployed environment: preview gate env/DB name", not as an open code defect.
2. §4.2 "Settings" and §4.3 "Expense claims" are FUNCTIONAL — VERIFIED (org-pg 25), not merely reported.
3. §4.5 "Customer wishlist" — the legacy `/api/shop/wishlist` is live; the account cart mirror is not.
4. §4.12 "Saved chat history and deletion" → soft-delete (`deleted_at`), as V1.1 already corrects.
5. The "270 admin paths / 0 unclassified" figure is a static policy check; it is now additionally backed by adm-routes-pg 48/48 and adm-s0-pg 68/68 on HEAD, but still not end-to-end authorisation proof for the ~1,500 legacy inline sites.
