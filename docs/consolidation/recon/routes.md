# HOWDI backend — HTTP route inventory

*Worktree:* `/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int` — branch `integration/batch-c-candidate-20261021`, HEAD `11b1f46`.
*Scope:* every route reachable through `backend/server.js` (61,792 lines) and the handler modules it mounts. Read-only reconnaissance; nothing in the repo was changed. Line numbers are for this HEAD.
*Companion files (same folder):* `server-routes-raw.txt` (1,859 raw match sites extracted from server.js, one per line: `line kind method path`), `module-routes.json` (721 concrete routes of the modular handlers), `fe-paths.json` (786 distinct `/api/...` paths referenced by `apps/customer/src`, each with the backend match sites found).

## 1. Dispatch order in `backend/server.js`

The request handler (`http.createServer`, server.js:21586) tries the following in order; the first that returns `true` ends the request.

| # | Stage | server.js | Notes |
|---|---|---|---|
| 0 | CORS pre-flight | 21597 | `OPTIONS` → 204 for every path |
| 1 | Shop S3 closure: `v8CustomerGate.legacyOrderWrite` + `commerceWrite` | 21621–21636 | every non-read under `/api/orders/**`, `/api/vendor/{orders,returns,shipments}/**` and the Vibes checkout-state paths → 404 `SHOP_FEATURE_DISABLED` (`/api/orders/payment-provider-event` → 503 + `Retry-After: 3600`). Judged on raw and decoded path, method-override headers honoured. Policy: `v8-customer-gate.cjs:76–147` |
| 2 | `howdiDispatchAppRouteR2` (Express-style `app.get/post/...` table) | 21375–21424, registry 21289 | 185 registered app routes (V16.1D–V16.6J feature packs, lines 57771–61782). Admin paths need the persistent admin session + `adminStaffInst.routeGate`; `shopV162GuardR2` retires most `/api/shop/v162*` (403/410) |
| 3 | `k5eConnectGuard` | 9445 | all `/api/connect/**`: session-derived actor, guest rules (`K5E_PRIVATE_GET_RE` 9435, `K5E_GUEST_WRITE_RE` 9432), public-ref decoding of user ids in path/query |
| 4 | `k5eLegacyNotificationGuard` | 9588 | all `/api/notifications/**` except `/preferences`: session only, own-id enforced |
| 5 | `connectHomeK5A.handle` | 21648 | `/api/connect/home`, `/home/feed`, `posts|stories/by-code/:code` |
| 6 | `globalSearchK5B.handle` | 21649 | `GET /api/search` |
| 7 | Central admin guard | 21656–21667 | every `/api/admin/**` and `/api/v1/vibes/admin/**` (except `POST /api/admin/login` and the public staff login/MFA/activate routes) requires `getAdminSessionFromRequest` + `adminStaffInst.routeGate` (fail-closed policy `admin-route-policy.cjs`: MONEY families refuse every non-read with `MONEY_DISABLED`; unclassified paths are refused) |
| 8 | `adminStaffInst.handle` / `adminSupportAccessInst.handleStaff` / `adminModerationInst.handle` / `adminServicesInst.handle` | 21671–21674 | `/api/admin/staff*`, `/api/admin/authz/*`, `/api/admin/support-access*`, `/api/admin/moderation*`, `/api/admin/boosts*`, `/api/admin/subscriptions*`, `/api/admin/smartview*` |
| 9 | `adminSupportAccessInst.handleCustomer`, `sparkGateway`, `studioV8`, `sportsV8`, `customerBridgeInst`, `customerSafetyInst`, `activeDaysInst`, `todayPrefsInst` | 21682–21689 | `/api/v8/support-access*`, `/api/v8/spark*`, `/api/v8/studio/*`, `/api/v8/sports*`, `/api/v8/boost*`, `/api/v8/smartview/*`, `/api/v8/subscriptions/plans`, `/api/v8/safety/*`, `/api/v8/me/active-day|active-week`, `/api/v8/me/today-prefs` |
| 10 | `ridesV8.handle` | 21699 | `/api/v8/rides*`, `/api/admin/v8/rides*` — 404 `PREVIEW_DISABLED` unless `HOWDI_RIDES_PREVIEW=1` + `HOWDI_PREVIEW_SANDBOX=1` + `*_preview` DB + `NODE_ENV!=production` (rides-v8.cjs:37,109) |
| 11 | `orgV8`, `orgAdminV1`, `schoolV8` via `orgSafeHandle` | 21707–21709 | `/api/v8/org/*`, `/api/admin/v1/org/*`, `/api/v8/school/*`; all 503 `ORG_NOT_READY` until `HOWDI_ORG_DATABASE_URL` points at a migrated DB with the restricted role (org-db.cjs `createReadiness`) |
| 12 | Works V8 (`worksV8Onboarding`, `worksV8`) | 21713–21723 | `/api/v8/works*`, `/api/admin/v8/works*` — 404 `WORKS_PREVIEW_DISABLED` unless `HOWDI_WORKS_PREVIEW=1` + sandbox + `*_preview` DB + non-production (21507) |
| 13 | Admin role decisions | 21728–21734 | `/api/admin/v8/roles/**` → `learnV8.handle` only while the V8 customer preview is on, else 404 `V8_CUSTOMER_PREVIEW_DISABLED` |
| 14 | `v8CustomerGate.route` | 21737–21754 | `/api/v8/shop|vendor/**` → 404 `SHOP_FEATURE_DISABLED`; `/api/v8/hpay/**` → 503 `HPAY_UNAVAILABLE`; `/api/v8/learn|roles/**`, `/api/v8/me/skills/verified` → `learnV8`; `/api/v8/me/profile|family|size` → `meV8`; `/api/v8/me/deletion|export|rewards` → 404 `ME_FEATURE_DISABLED`. Learn/me only while `HOWDI_V8_CUSTOMER_PREVIEW=1` + sandbox + `*_preview` DB |
| 15 | `zen-activity-v8.cjs` | 21757–21765 | `/api/v8/activity/*`, `/api/v8/legal/*` (read-only) |
| 16 | Legacy inline if-chain | 21776–57770 | ~1,500 inline `pathname ===` / regex sites: Vibes V15, admin finance, Works V15/16, vendor, Shop S1, Learn & Earn V19, Connect V16, customer account centres, HPay legacy, orders. Falls through to a generic 404 |

The `app.*` registrations (stage 2) are physically at the end of the file (57771–61782) but are dispatched before the inline chain.

## 2. Summary by product module

Route counts for modular handlers are exact (from `module-routes.json`); legacy counts are raw match sites and include trailing-slash duplicates and regex/`===` double matches, so treat them as ±15 %.

| Module | Handler file(s) | Routes | Scope | Tests referencing the prefix (backend/tests) |
|---|---|---|---|---|
| Organisation OS (member) | `org/org-routes-v8.cjs` + `org/org-{hr,store,pos,crm,grocery,hospitality,pharmacy,website,hr2,crm2,membership,events,community,ops,shop,guest,tenants}.cjs` | 328 | tenant: `X-HOWDI-Space` + membership/capability re-resolved per request; dedicated restricted pool (RLS role) | `org-pg` |
| Organisation OS (admin API v1) | `org/org-admin-api-v1.cjs` | 5 | staff session + org_* role; tenant by code | `org-pg`, `school-pg`, `integration-prep-pg` |
| School OS | `school/school-routes-v8.cjs` + `school/school-{core,structure,people,academics,admissions,reports}.cjs` | 62 | tenant (`X-HOWDI-Space`, kind=school) | `school-pg`, `integration-prep-pg` |
| Spark | `spark-gateway.cjs` | 9 | user-scoped | `spark-gateway-pg`, `integration-prep-pg` |
| Studio | `studio-v8.cjs` | 23 | user-scoped | `v8-customer-pg` |
| Sports | `sports-v8.cjs` | 47 | user-scoped (+ team/venue codes) | `v8-customer-pg` |
| Boost / SmartView / Subscriptions (customer) | `customer-bridge.cjs` | 10 | user-scoped | `customer-bridge-pg` |
| Safety | `customer-safety.cjs` | 3 (+ `DELETE /blocks/:username`) | user-scoped | `customer-safety-pg`, `active-days-pg` |
| My HOWDI activity / today prefs | `active-days.cjs`, `today-prefs.cjs` | 4 | user-scoped | `active-days-pg`, `today-prefs-pg` |
| Support access | `admin-support-access.cjs` (customer + staff sides) | 6 + 5 | user-scoped / staff | `adm-support-access-pg` |
| Zen activity / legal | `zen-activity-v8.cjs` | 5 | user-scoped (legal public) | `zen-activity-pg`, `zen-activity.test.cjs` |
| Connect Home K5A / Search K5B | `connect-home-k5a.cjs`, `global-search-k5b.cjs` | 4 + 1 | session optional | `k5a-pg`, `k5a-home*.test.cjs`, `k5b-pg`, `global-search-k5b.test.cjs` |
| Move / Rides | `rides-v8.cjs` (+ `rides-v8.sql`) | 24 customer + 9 admin | user-scoped; preview-gated | `rides-driver-pg`, `integration-prep-pg`, `v8-customer-gate.test.cjs`; **admin rides: none** |
| Work (Works V8) | `works-v8.cjs`, `works-v8-onboarding.cjs`, `works-v8-support.cjs`, `works-v8-policy.cjs` | 45 customer/worker + 4 admin | user-scoped; preview-gated | `works-worker-me-pg`, `works-reschedule-pg`, `works-reschedule-ui-pg`, `v8-customer-pg`, `integration-prep-pg`, `v8-customer-gate.test.cjs`; **admin works V8: none** |
| Learn (V8) incl. roles, teach studio | `learn-v8.cjs`, `learn-teach-v8.cjs` | 56 + 3 admin | user-scoped; preview-gated | `v8-customer-pg`, `learn-passport-pg`, `verified-skills-pg`, `admin-ui-pg`, `v8-customer-gate.test.cjs` |
| My HOWDI (V8) | `me-v8.cjs` | 13 open + 6 closed + 2 not routed | user-scoped; preview-gated | `v8-customer-pg`, `v8-customer-gate.test.cjs` |
| Admin staff / authz | `admin-staff.cjs`, `admin-authz.cjs`, `admin-route-policy.cjs` | 29 | staff | `adm-staff-pg`, `adm-authz-pg`, `adm-routes-pg`, `adm-recovery-pg`, `adm-actor-pg` |
| Admin services / moderation | `admin-services.cjs`, `admin-moderation.cjs` | 16 + 8 | staff | `adm-services-pg`, `admin-moderation-pg`, `customer-bridge-pg` |
| Vibes (legacy V15) | server.js 21782–35028 | ≈236 (+5 creators) | user (`getVibeViewer`); admin subset | `adm-s0-pg`, `adm-routes-pg`, `creator-insights-pg`, `k5e-pg`, `v8-customer-pg` |
| Connect (legacy V16) | server.js 46001–50785 (+ app route 57772) | ≈366 | user (K5E guard) | `k5e-pg`, `connect-k5e-*.test.cjs`, `connect-k3.test.cjs`, `connect-messaging-pg`, `stage2b-pg` |
| Notifications (legacy) | server.js 51168–53423 | ≈36 | user (K5E notification guard) | `k5e-pg`, `connect-k5e-*.test.cjs`, `stage2b-pg` |
| Learn & Earn (legacy V19: `/api/learning`, `/api/teacher`) | server.js 35492–45590, 52178–52900 | ≈222 | user (learner/teacher profile) | `learn-e2e`, `learn-correction.test.cjs`, `verified-skills-pg`, `v8-customer-pg`; **`/api/teacher/*`: none** |
| Admin · Learn & Earn (legacy) | server.js 35499–44834 | ≈251 | admin session + routeGate `learn.*` (payout/compensation/settlement = MONEY) | `adm-routes-pg`, `adm-actor-pg`, `adm-staff-pg` |
| Admin · finance (legacy `/api/admin/hpay|payments|payout-batches|settlements`) | server.js 24676–27018, 55549–55624 | ≈96 | admin + MONEY policy (writes refused) | `adm-routes-pg` |
| Admin · commercial / logistics / catalogue / users / works / connect | server.js 25593–56357 | ≈141 | admin session + routeGate | `adm-routes-pg`, `adm-s0-pg`, `security-batch1.test.cjs` |
| Works (legacy `/api/works`, `/api/worker`) | server.js 27245–28240, 55863–56493 + app routes 57905–58487 | ≈62 inline + ≈25 app | user / session-derived worker | `worker-pg`, `works-booking-auth-pg`, `works-privacy-pg`, `works-worker-*.test.cjs` |
| Vendor (legacy) | server.js 25561–26595, 29135–32694, 56316 | ≈47 | user + vendor profile; order/return/shipment writes closed | `security-batch1/2.test.cjs`, `v8-customer-pg`, `integration-prep-pg` |
| Shop S1 catalogue (legacy) + V16.2 packs | server.js 29639–30414, 45995, 53551–55499; app 58489–59079 | ≈23 + 37 app | public reads; v162 packs mostly 403 retired | `shop-s1-catalogue.test.cjs`, `shop-s2-pg`, `shop-s3-closure-pg`, `shop-s2-product-actions.test.cjs`, `security-batch2.test.cjs` |
| Orders (legacy) | server.js 32387–35259 | ≈25 (reads only reachable) | user + ownership; all writes closed at stage 1 | `shop-s3-closure-pg`, `shop-s2-pg`, `integration-prep-pg` |
| HPay / wallet / payments / rewards (legacy) | server.js 51262–53534, 55686–55749; app 59644–60035 | ≈32 inline + 21 app | user (`k5eRequireSelf`); internal ledger only | `hpay-pg`, `hpay-public-handle*.test.cjs`, `stage2b-pg`, `security-batch1/2.test.cjs` |
| Customer account centres (legacy: auth, profile, addresses, preferences, privacy, security, referrals, subscription/membership, support, feedback, messages, gifts) | server.js 28635, 32740–34354, 45593–45994, 50801–53430 | ≈98 | user (`k5eRequireSelf`) | `stage2b-pg`, `customer-ui-pg`, `v8-customer-pg`, `org-pg`, `school-pg` |
| V16.5A/V16.6 cross-pillar / platform packs (`/api/howdi/v165a`, `/api/my-howdi/*`, `/api/platform/v166*`, `/api/security/v166c`, `/api/learn/v163*`) | app routes 59093–61782 | ≈75 | user (`howdiRequireAppSessionR2`); 1 admin | `v8-customer-gate.test.cjs` (my-howdi), otherwise **none** |
| Diagnostics | server.js 27245, 27254, 28679, 28698, 61709 | 5 | none / admin | — |

Total: 721 modular routes + ≈1,500 legacy inline sites + 185 app-route registrations.

## 3. Modular handlers — full route tables

Each table lists every route the module dispatches. "Auth" and "Gate" are given once per group; a row's *Notes* column records deviations. Tenant-scoped (RLS) groups are the Organisation OS and School OS tables (identity from the customer session, Space from `X-HOWDI-Space`, membership/capability re-resolved by `resolveSpace` on every request; ids never leave the server).

Capabilities for the Organisation OS member routes (from the file headers and `org-hr.cjs`): `members.view`, `members.manage`, `structure.view/manage`, `hr.view/manage`, `self.work`, `audit.view`; the MODS/store/POS modules check their own capability inside each function (`org-*.cjs`), so the table shows only the route-level requirement. No organisation or school route moves money: POS bills, grocery orders, hospitality bills and school fees are tenant ledgers with no payment provider (hospitality `bills/*` and grocery `orders/*` are records only).

#### Organisation OS — 6 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side); members.view  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/spaces` | 213 | auth: bearer session |
| GET | `/api/v8/org/members` | 219 |  |
| POST | `/api/v8/org/members` | 207 | auth: bearer session + X-HOWDI-Space (membership/capability re-checked server side); members.manage; audited |
| POST | `/api/v8/org/members/status` | 209 | auth: bearer session + X-HOWDI-Space (membership/capability re-checked server side); members.manage; audited |
| GET | `/api/v8/org/roles` | 238 |  |
| GET | `/api/v8/org/audit` | 243 | auth: bearer session + X-HOWDI-Space (membership/capability re-checked server side); audit.view |

#### Organisation OS · HR (org-hr.cjs) — 16 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/branches` | 68 | hrGet |
| GET | `/api/v8/org/departments` | 68 | hrGet |
| GET | `/api/v8/org/employees` | 68 | hrGet |
| GET | `/api/v8/org/employment` | 68 | hrGet |
| GET | `/api/v8/org/leave` | 68 | hrGet |
| GET | `/api/v8/org/leave/review` | 68 | hrGet |
| GET | `/api/v8/org/attendance` | 68 | hrGet |
| GET | `/api/v8/org/attendance/day` | 68 | hrGet |
| POST | `/api/v8/org/branches` | 69 | hrPost |
| POST | `/api/v8/org/branches/close` | 69 | hrPost |
| POST | `/api/v8/org/departments` | 69 | hrPost |
| POST | `/api/v8/org/employees` | 69 | hrPost |
| POST | `/api/v8/org/leave` | 69 | hrPost |
| POST | `/api/v8/org/leave/cancel` | 69 | hrPost |
| POST | `/api/v8/org/leave/decide` | 69 | hrPost |
| POST | `/api/v8/org/attendance/punch` | 69 | hrPost |

#### Organisation OS · Store (org-store.cjs) — 13 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/store/items` | 70 | stGet → ST.listItems |
| GET | `/api/v8/org/store/suppliers` | 70 | stGet → ST.listSuppliers |
| GET | `/api/v8/org/store/stock` | 70 | stGet → ST.stockByBranch |
| GET | `/api/v8/org/store/low` | 70 | stGet → ST.lowStock |
| GET | `/api/v8/org/store/ledger` | 70 | stGet → ST.ledger |
| GET | `/api/v8/org/store/batches` | 70 | stGet → ST.batches |
| POST | `/api/v8/org/store/items` | 71 | stPost → ST.createItem |
| POST | `/api/v8/org/store/items/archive` | 71 | stPost → ST.archiveItem |
| POST | `/api/v8/org/store/suppliers` | 71 | stPost → ST.createSupplier |
| POST | `/api/v8/org/store/reorder` | 71 | stPost → ST.setReorderLevel |
| POST | `/api/v8/org/store/inward` | 71 | stPost → ST.stockInward |
| POST | `/api/v8/org/store/transfer` | 71 | stPost → ST.stockTransfer |
| POST | `/api/v8/org/store/adjust` | 71 | stPost → ST.stockAdjust |

#### Organisation OS · POS (org-pos.cjs) — 25 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/pos/counters` | 72 | psGet → PS.listCounters |
| GET | `/api/v8/org/pos/assignments` | 72 | psGet → PS.listAssignments |
| GET | `/api/v8/org/pos/my-counters` | 72 | psGet → PS.myCounters |
| GET | `/api/v8/org/pos/shift` | 72 | psGet → PS.currentShift |
| GET | `/api/v8/org/pos/shifts` | 72 | psGet → PS.listShifts |
| GET | `/api/v8/org/pos/lookup` | 72 | psGet → PS.lookup |
| GET | `/api/v8/org/pos/bill` | 72 | psGet → PS.getBill |
| GET | `/api/v8/org/pos/bills` | 72 | psGet → PS.listBills |
| GET | `/api/v8/org/pos/discounts` | 72 | psGet → PS.pendingDiscounts |
| GET | `/api/v8/org/pos/summary` | 72 | psGet → PS.dailySummary |
| GET | `/api/v8/org/pos/batches` | 72 | psGet → PS.batches |
| POST | `/api/v8/org/pos/counters` | 73 | psPost → PS.createCounter |
| POST | `/api/v8/org/pos/assignments` | 73 | psPost → PS.assignCashier |
| POST | `/api/v8/org/pos/shift/open` | 73 | psPost → PS.openShift |
| POST | `/api/v8/org/pos/shift/close` | 73 | psPost → PS.closeShift |
| POST | `/api/v8/org/pos/bill/new` | 73 | psPost → PS.newBill |
| POST | `/api/v8/org/pos/bill/line` | 73 | psPost → PS.addLine |
| POST | `/api/v8/org/pos/bill/line/remove` | 73 | psPost → PS.removeLine |
| POST | `/api/v8/org/pos/bill/hold` | 73 | psPost → PS.holdBill |
| POST | `/api/v8/org/pos/bill/discount` | 73 | psPost → PS.requestDiscount |
| POST | `/api/v8/org/pos/bill/discount/decide` | 73 | psPost → PS.decideDiscount |
| POST | `/api/v8/org/pos/bill/finalise` | 73 | psPost → PS.finalise |
| POST | `/api/v8/org/pos/bill/abandon` | 73 | psPost → PS.abandon |
| POST | `/api/v8/org/pos/bill/void` | 73 | psPost → PS.voidBill |
| POST | `/api/v8/org/pos/bill/return` | 73 | psPost → PS.recordReturn |

#### Organisation OS · Shop-as-customer (org-shop.cjs) — 10 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session (no Space header; store chosen in query/body)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/shop/store` | 80 | SHOPFN → SHOP.storeInfo |
| GET | `/api/v8/org/shop/catalogue` | 80 | SHOPFN → SHOP.catalogue |
| GET | `/api/v8/org/shop/slots` | 80 | SHOPFN → SHOP.slots |
| GET | `/api/v8/org/shop/orders` | 80 | SHOPFN → SHOP.myOrders |
| GET | `/api/v8/org/shop/order` | 80 | SHOPFN → SHOP.myOrder |
| POST | `/api/v8/org/shop/orders` | 80 | SHOPFN → SHOP.placeOrder |
| POST | `/api/v8/org/shop/orders/cancel` | 80 | SHOPFN → SHOP.cancelMine |
| GET | `/api/v8/org/shop/returns` | 80 | SHOPFN → SHOP.returnsMine |
| POST | `/api/v8/org/shop/returns` | 80 | SHOPFN → SHOP.requestReturn |
| POST | `/api/v8/org/shop/returns/cancel` | 80 | SHOPFN → SHOP.cancelReturnMine |

#### Organisation OS · Guest (org-guest.cjs) — 8 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session (no Space header)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/guest/property` | 82 | GUESTFN → GUEST.property |
| GET | `/api/v8/org/guest/rooms` | 82 | GUESTFN → GUEST.rooms |
| GET | `/api/v8/org/guest/table-slots` | 82 | GUESTFN → GUEST.tableSlots |
| GET | `/api/v8/org/guest/bookings` | 82 | GUESTFN → GUEST.mine |
| POST | `/api/v8/org/guest/rooms/book` | 82 | GUESTFN → GUEST.bookRoom |
| POST | `/api/v8/org/guest/tables/book` | 82 | GUESTFN → GUEST.bookTable |
| POST | `/api/v8/org/guest/rooms/cancel` | 82 | GUESTFN → GUEST.cancelRoom |
| POST | `/api/v8/org/guest/tables/cancel` | 82 | GUESTFN → GUEST.cancelTable |

#### Organisation OS · Events-as-attendee (org-events.cjs) — 5 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session (no Space header)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/events/mine` | 85 | EVTFN → EVT.mine |
| GET | `/api/v8/org/events/lookup` | 85 | EVTFN → EVT.lookup |
| POST | `/api/v8/org/events/join` | 85 | EVTFN → EVT.registerByCode |
| POST | `/api/v8/org/events/leave` | 85 | EVTFN → EVT.cancelByCode |
| POST | `/api/v8/org/events/respond` | 85 | EVTFN → EVT.respondInvite |

#### Organisation OS · Membership-as-user (org-membership.cjs) — 6 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session (no Space header)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/invitations` | 87 | USERFN → MB.myInvitations |
| GET | `/api/v8/org/join/mine` | 87 | USERFN → MB.myJoinRequests |
| POST | `/api/v8/org/invitations/accept` | 87 | USERFN → MB.accept |
| POST | `/api/v8/org/invitations/decline` | 87 | USERFN → MB.decline |
| POST | `/api/v8/org/join` | 87 | USERFN → MB.requestJoin |
| POST | `/api/v8/org/join/withdraw` | 87 | USERFN → MB.withdrawJoin |

#### Organisation OS · MODS /crm/ (org/org-crm.cjs) — 21 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/crm/leads` | 40 | MODS → listLeads |
| GET | `/api/v8/org/crm/lead` | 40 | MODS → leadDetail |
| GET | `/api/v8/org/crm/followups` | 40 | MODS → listFollowups |
| GET | `/api/v8/org/crm/customers` | 40 | MODS → listCustomers |
| GET | `/api/v8/org/crm/quotes` | 40 | MODS → listQuotes |
| GET | `/api/v8/org/crm/quote` | 40 | MODS → quoteDetail |
| GET | `/api/v8/org/crm/orders` | 40 | MODS → listOrders |
| GET | `/api/v8/org/crm/report` | 40 | MODS → report |
| POST | `/api/v8/org/crm/leads` | 40 | MODS → createLead |
| POST | `/api/v8/org/crm/leads/import` | 40 | MODS → importLeads |
| POST | `/api/v8/org/crm/leads/assign` | 40 | MODS → assignLead |
| POST | `/api/v8/org/crm/leads/stage` | 40 | MODS → moveStage |
| POST | `/api/v8/org/crm/leads/activity` | 40 | MODS → logActivity |
| POST | `/api/v8/org/crm/leads/convert` | 40 | MODS → convertLead |
| POST | `/api/v8/org/crm/followups` | 40 | MODS → scheduleFollowup |
| POST | `/api/v8/org/crm/followups/close` | 40 | MODS → closeFollowup |
| POST | `/api/v8/org/crm/customers` | 40 | MODS → createCustomer |
| POST | `/api/v8/org/crm/quotes` | 40 | MODS → createQuote |
| POST | `/api/v8/org/crm/quotes/status` | 40 | MODS → setQuoteStatus |
| POST | `/api/v8/org/crm/orders` | 40 | MODS → confirmOrder |
| POST | `/api/v8/org/crm/orders/cancel` | 40 | MODS → cancelOrder |

#### Organisation OS · MODS /grocery/ (org/org-grocery.cjs) — 28 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/grocery/config` | 40 | MODS → listConfig |
| GET | `/api/v8/org/grocery/categories` | 40 | MODS → listCategories |
| GET | `/api/v8/org/grocery/catalog` | 40 | MODS → catalog |
| GET | `/api/v8/org/grocery/slots` | 40 | MODS → listSlots |
| GET | `/api/v8/org/grocery/baskets` | 40 | MODS → listBaskets |
| GET | `/api/v8/org/grocery/orders` | 40 | MODS → listOrders |
| GET | `/api/v8/org/grocery/order` | 40 | MODS → orderDetail |
| GET | `/api/v8/org/grocery/returns` | 40 | MODS → listReturns |
| GET | `/api/v8/org/grocery/returns/detail` | 40 | MODS → returnDetail |
| POST | `/api/v8/org/grocery/config` | 40 | MODS → setConfig |
| POST | `/api/v8/org/grocery/categories` | 40 | MODS → createCategory |
| POST | `/api/v8/org/grocery/detail` | 40 | MODS → setDetail |
| POST | `/api/v8/org/grocery/slots` | 40 | MODS → createSlot |
| POST | `/api/v8/org/grocery/slots/close` | 40 | MODS → closeSlot |
| POST | `/api/v8/org/grocery/baskets` | 40 | MODS → saveBasketLine |
| POST | `/api/v8/org/grocery/orders` | 40 | MODS → placeOrder |
| POST | `/api/v8/org/grocery/orders/pick-start` | 40 | MODS → startPicking |
| POST | `/api/v8/org/grocery/orders/pick` | 40 | MODS → pickLine |
| POST | `/api/v8/org/grocery/orders/substitute` | 40 | MODS → substituteLine |
| POST | `/api/v8/org/grocery/orders/pack` | 40 | MODS → pack |
| POST | `/api/v8/org/grocery/orders/ready` | 40 | MODS → markReady |
| POST | `/api/v8/org/grocery/orders/collected` | 40 | MODS → collected |
| POST | `/api/v8/org/grocery/orders/dispatch` | 40 | MODS → dispatch |
| POST | `/api/v8/org/grocery/orders/delivered` | 40 | MODS → delivered |
| POST | `/api/v8/org/grocery/orders/cancel` | 40 | MODS → cancelOrder |
| POST | `/api/v8/org/grocery/returns/decide` | 40 | MODS → decideReturn |
| POST | `/api/v8/org/grocery/returns/receive` | 40 | MODS → receiveReturn |
| POST | `/api/v8/org/grocery/returns/restock` | 40 | MODS → restockReturn |

#### Organisation OS · MODS /hospitality/ (org/org-hospitality.cjs) — 50 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/hospitality/hours` | 40 | MODS → listHours |
| GET | `/api/v8/org/hospitality/settings` | 40 | MODS → listSettings |
| GET | `/api/v8/org/hospitality/room-types` | 40 | MODS → listRoomTypes |
| GET | `/api/v8/org/hospitality/rooms` | 40 | MODS → listRooms |
| GET | `/api/v8/org/hospitality/availability` | 40 | MODS → availability |
| GET | `/api/v8/org/hospitality/reservations` | 40 | MODS → listReservations |
| GET | `/api/v8/org/hospitality/guest-history` | 40 | MODS → guestHistory |
| GET | `/api/v8/org/hospitality/menu` | 40 | MODS → listMenu |
| GET | `/api/v8/org/hospitality/tables` | 40 | MODS → listTables |
| GET | `/api/v8/org/hospitality/table-bookings` | 40 | MODS → listTableBookings |
| GET | `/api/v8/org/hospitality/orders` | 40 | MODS → listOrders |
| GET | `/api/v8/org/hospitality/order` | 40 | MODS → orderDetail |
| GET | `/api/v8/org/hospitality/bills` | 40 | MODS → listBills |
| GET | `/api/v8/org/hospitality/bill` | 40 | MODS → getBill |
| GET | `/api/v8/org/hospitality/dashboard` | 40 | MODS → dashboard |
| GET | `/api/v8/org/hospitality/housekeeping` | 40 | MODS → listHk |
| POST | `/api/v8/org/hospitality/hours` | 40 | MODS → setHours |
| POST | `/api/v8/org/hospitality/settings` | 40 | MODS → setSettings |
| POST | `/api/v8/org/hospitality/room-types` | 40 | MODS → createRoomType |
| POST | `/api/v8/org/hospitality/rooms` | 40 | MODS → createRoom |
| POST | `/api/v8/org/hospitality/rooms/status` | 40 | MODS → setRoomStatus |
| POST | `/api/v8/org/hospitality/reservations` | 40 | MODS → reserve |
| POST | `/api/v8/org/hospitality/reservations/cancel` | 40 | MODS → cancelReservation |
| POST | `/api/v8/org/hospitality/reservations/no-show` | 40 | MODS → markNoShow |
| POST | `/api/v8/org/hospitality/reservations/check-in` | 40 | MODS → checkIn |
| POST | `/api/v8/org/hospitality/reservations/check-out` | 40 | MODS → checkOut |
| POST | `/api/v8/org/hospitality/menu` | 40 | MODS → createMenuItem |
| POST | `/api/v8/org/hospitality/menu/availability` | 40 | MODS → setMenuAvailability |
| POST | `/api/v8/org/hospitality/tables` | 40 | MODS → createTable |
| POST | `/api/v8/org/hospitality/table-bookings` | 40 | MODS → bookTable |
| POST | `/api/v8/org/hospitality/table-bookings/seat` | 40 | MODS → seatBooking |
| POST | `/api/v8/org/hospitality/table-bookings/complete` | 40 | MODS → completeBooking |
| POST | `/api/v8/org/hospitality/table-bookings/cancel` | 40 | MODS → cancelBooking |
| POST | `/api/v8/org/hospitality/table-bookings/no-show` | 40 | MODS → noShowBooking |
| POST | `/api/v8/org/hospitality/orders` | 40 | MODS → placeOrder |
| POST | `/api/v8/org/hospitality/orders/start` | 40 | MODS → startOrder |
| POST | `/api/v8/org/hospitality/orders/ready` | 40 | MODS → readyOrder |
| POST | `/api/v8/org/hospitality/orders/serve` | 40 | MODS → serveOrder |
| POST | `/api/v8/org/hospitality/orders/collect` | 40 | MODS → collectOrder |
| POST | `/api/v8/org/hospitality/orders/cancel` | 40 | MODS → cancelOrder |
| POST | `/api/v8/org/hospitality/housekeeping` | 40 | MODS → createHk |
| POST | `/api/v8/org/hospitality/housekeeping/assign` | 40 | MODS → assignHk |
| POST | `/api/v8/org/hospitality/housekeeping/start` | 40 | MODS → startHk |
| POST | `/api/v8/org/hospitality/housekeeping/done` | 40 | MODS → doneHk |
| POST | `/api/v8/org/hospitality/housekeeping/cancel` | 40 | MODS → cancelHk |
| POST | `/api/v8/org/hospitality/bills/room` | 40 | MODS → createRoomBill |
| POST | `/api/v8/org/hospitality/bills/order` | 40 | MODS → createOrderBill |
| POST | `/api/v8/org/hospitality/bills/charge` | 40 | MODS → addCharge |
| POST | `/api/v8/org/hospitality/bills/finalise` | 40 | MODS → finaliseBill |
| POST | `/api/v8/org/hospitality/bills/void` | 40 | MODS → voidBill |

#### Organisation OS · MODS /pharmacy/ (org/org-pharmacy.cjs) — 6 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/pharmacy/settings` | 40 | MODS → listSettings |
| GET | `/api/v8/org/pharmacy/products` | 40 | MODS → listProducts |
| GET | `/api/v8/org/pharmacy/product` | 40 | MODS → productDetail |
| GET | `/api/v8/org/pharmacy/expiry` | 40 | MODS → expiry |
| POST | `/api/v8/org/pharmacy/settings` | 40 | MODS → setSettings |
| POST | `/api/v8/org/pharmacy/products` | 40 | MODS → upsertProduct |

#### Organisation OS · MODS /web/ (org/org-website.cjs) — 15 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/web/catalogue` | 40 | MODS → catalogue |
| GET | `/api/v8/org/web/sites` | 40 | MODS → listSites |
| GET | `/api/v8/org/web/preview` | 40 | MODS → preview |
| GET | `/api/v8/org/web/versions` | 40 | MODS → listVersions |
| POST | `/api/v8/org/web/sites` | 40 | MODS → createSite |
| POST | `/api/v8/org/web/look` | 40 | MODS → setLook |
| POST | `/api/v8/org/web/seo` | 40 | MODS → setSeo |
| POST | `/api/v8/org/web/pages` | 40 | MODS → addPage |
| POST | `/api/v8/org/web/pages/update` | 40 | MODS → updatePage |
| POST | `/api/v8/org/web/pages/remove` | 40 | MODS → removePage |
| POST | `/api/v8/org/web/sections` | 40 | MODS → addSection |
| POST | `/api/v8/org/web/sections/update` | 40 | MODS → updateSection |
| POST | `/api/v8/org/web/sections/remove` | 40 | MODS → removeSection |
| POST | `/api/v8/org/web/versions` | 40 | MODS → saveVersion |
| POST | `/api/v8/org/web/versions/restore` | 40 | MODS → restoreVersion |

#### Organisation OS · MODS /hr2/ (org/org-hr2.cjs) — 44 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/hr2/requisitions` | 40 | MODS → listRequisitions |
| GET | `/api/v8/org/hr2/candidates` | 40 | MODS → listCandidates |
| GET | `/api/v8/org/hr2/interviews` | 40 | MODS → listInterviews |
| GET | `/api/v8/org/hr2/offers` | 40 | MODS → listOffers |
| GET | `/api/v8/org/hr2/onboarding` | 40 | MODS → listOnboarding |
| GET | `/api/v8/org/hr2/roster` | 40 | MODS → listRoster |
| GET | `/api/v8/org/hr2/my-shifts` | 40 | MODS → myShifts |
| GET | `/api/v8/org/hr2/tasks` | 40 | MODS → listTasks |
| GET | `/api/v8/org/hr2/my-tasks` | 40 | MODS → myTasks |
| GET | `/api/v8/org/hr2/policies` | 40 | MODS → listPolicies |
| GET | `/api/v8/org/hr2/policy-acks` | 40 | MODS → policyAcks |
| GET | `/api/v8/org/hr2/documents` | 40 | MODS → listDocuments |
| GET | `/api/v8/org/hr2/document` | 40 | MODS → viewDocument |
| GET | `/api/v8/org/hr2/reviews` | 40 | MODS → listReviews |
| GET | `/api/v8/org/hr2/exits` | 40 | MODS → listExits |
| POST | `/api/v8/org/hr2/requisitions` | 40 | MODS → createRequisition |
| POST | `/api/v8/org/hr2/requisitions/status` | 40 | MODS → setRequisitionStatus |
| POST | `/api/v8/org/hr2/candidates` | 40 | MODS → addCandidate |
| POST | `/api/v8/org/hr2/candidates/stage` | 40 | MODS → moveCandidate |
| POST | `/api/v8/org/hr2/interviews` | 40 | MODS → scheduleInterview |
| POST | `/api/v8/org/hr2/interviews/record` | 40 | MODS → recordInterview |
| POST | `/api/v8/org/hr2/interviews/cancel` | 40 | MODS → cancelInterview |
| POST | `/api/v8/org/hr2/offers` | 40 | MODS → createOffer |
| POST | `/api/v8/org/hr2/offers/status` | 40 | MODS → setOfferStatus |
| POST | `/api/v8/org/hr2/onboarding` | 40 | MODS → startOnboarding |
| POST | `/api/v8/org/hr2/onboarding/item` | 40 | MODS → addOnboardingItem |
| POST | `/api/v8/org/hr2/onboarding/done` | 40 | MODS → completeOnboardingItem |
| POST | `/api/v8/org/hr2/shifts` | 40 | MODS → createShift |
| POST | `/api/v8/org/hr2/shifts/cancel` | 40 | MODS → cancelShift |
| POST | `/api/v8/org/hr2/tasks` | 40 | MODS → assignTask |
| POST | `/api/v8/org/hr2/tasks/finish` | 40 | MODS → finishTask |
| POST | `/api/v8/org/hr2/policies` | 40 | MODS → publishPolicy |
| POST | `/api/v8/org/hr2/policies/revise` | 40 | MODS → revisePolicy |
| POST | `/api/v8/org/hr2/policies/retire` | 40 | MODS → retirePolicy |
| POST | `/api/v8/org/hr2/policies/ack` | 40 | MODS → acknowledgePolicy |
| POST | `/api/v8/org/hr2/documents` | 40 | MODS → createDocument |
| POST | `/api/v8/org/hr2/reviews` | 40 | MODS → createReview |
| POST | `/api/v8/org/hr2/reviews/update` | 40 | MODS → updateReview |
| POST | `/api/v8/org/hr2/reviews/submit` | 40 | MODS → submitReview |
| POST | `/api/v8/org/hr2/reviews/ack` | 40 | MODS → acknowledgeReview |
| POST | `/api/v8/org/hr2/exits` | 40 | MODS → requestExit |
| POST | `/api/v8/org/hr2/exits/approve` | 40 | MODS → approveExit |
| POST | `/api/v8/org/hr2/exits/complete` | 40 | MODS → completeExit |
| POST | `/api/v8/org/hr2/exits/cancel` | 40 | MODS → cancelExit |

#### Organisation OS · MODS /crm2/ (org/org-crm2.cjs) — 10 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/crm2/territories` | 40 | MODS → listTerritories |
| GET | `/api/v8/org/crm2/targets` | 40 | MODS → targetProgress |
| GET | `/api/v8/org/crm2/territory-report` | 40 | MODS → territoryReport |
| GET | `/api/v8/org/crm2/report` | 40 | MODS → salesReport |
| POST | `/api/v8/org/crm2/territories` | 40 | MODS → createTerritory |
| POST | `/api/v8/org/crm2/territories/close` | 40 | MODS → closeTerritory |
| POST | `/api/v8/org/crm2/territories/seller` | 40 | MODS → setSeller |
| POST | `/api/v8/org/crm2/territories/route` | 40 | MODS → routeLead |
| POST | `/api/v8/org/crm2/targets` | 40 | MODS → setTarget |
| POST | `/api/v8/org/crm2/targets/cancel` | 40 | MODS → cancelTarget |

#### Organisation OS · MODS /membership/ (org/org-membership.cjs) — 3 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/membership/requests` | 40 | MODS → listJoinRequests |
| POST | `/api/v8/org/membership/role` | 40 | MODS → changeRole |
| POST | `/api/v8/org/membership/requests/decide` | 40 | MODS → decideJoin |

#### Organisation OS · MODS /events/ (org/org-events.cjs) — 16 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/events/list` | 40 | MODS → listEvents |
| GET | `/api/v8/org/events/detail` | 40 | MODS → eventDetail |
| GET | `/api/v8/org/events/registrations` | 40 | MODS → registrations |
| GET | `/api/v8/org/events/report` | 40 | MODS → eventsReport |
| GET | `/api/v8/org/events/sessions` | 40 | MODS → listSessions |
| GET | `/api/v8/org/events/attendance` | 40 | MODS → attendance |
| POST | `/api/v8/org/events/create` | 40 | MODS → createEvent |
| POST | `/api/v8/org/events/update` | 40 | MODS → updateEvent |
| POST | `/api/v8/org/events/status` | 40 | MODS → setStatus |
| POST | `/api/v8/org/events/organisers` | 40 | MODS → addOrganiser |
| POST | `/api/v8/org/events/invite` | 40 | MODS → invite |
| POST | `/api/v8/org/events/checkin` | 40 | MODS → checkIn |
| POST | `/api/v8/org/events/register` | 40 | MODS → registerMember |
| POST | `/api/v8/org/events/cancel` | 40 | MODS → cancelMember |
| POST | `/api/v8/org/events/sessions/add` | 40 | MODS → addSession |
| POST | `/api/v8/org/events/sessions/remove` | 40 | MODS → removeSession |

#### Organisation OS · MODS /community/ (org/org-community.cjs) — 22 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/community/posts` | 40 | MODS → listPosts |
| GET | `/api/v8/org/community/reports` | 40 | MODS → reports |
| GET | `/api/v8/org/community/volunteer` | 40 | MODS → listOpportunities |
| GET | `/api/v8/org/community/volunteer/signups` | 40 | MODS → signups |
| GET | `/api/v8/org/community/comments` | 40 | MODS → listComments |
| GET | `/api/v8/org/community/comments/reports` | 40 | MODS → commentReports |
| GET | `/api/v8/org/community/history` | 40 | MODS → history |
| POST | `/api/v8/org/community/posts` | 40 | MODS → createPost |
| POST | `/api/v8/org/community/posts/remove` | 40 | MODS → removeMine |
| POST | `/api/v8/org/community/posts/vote` | 40 | MODS → vote |
| POST | `/api/v8/org/community/posts/report` | 40 | MODS → report |
| POST | `/api/v8/org/community/reports/decide` | 40 | MODS → decide |
| POST | `/api/v8/org/community/posts/restore` | 40 | MODS → restore |
| POST | `/api/v8/org/community/volunteer` | 40 | MODS → createOpportunity |
| POST | `/api/v8/org/community/volunteer/status` | 40 | MODS → setOppStatus |
| POST | `/api/v8/org/community/volunteer/signup` | 40 | MODS → signUp |
| POST | `/api/v8/org/community/volunteer/withdraw` | 40 | MODS → withdraw |
| POST | `/api/v8/org/community/volunteer/attendance` | 40 | MODS → markAttendance |
| POST | `/api/v8/org/community/comments` | 40 | MODS → comment |
| POST | `/api/v8/org/community/comments/remove` | 40 | MODS → removeComment |
| POST | `/api/v8/org/community/comments/report` | 40 | MODS → reportComment |
| POST | `/api/v8/org/community/comments/decide` | 40 | MODS → decideComment |

#### Organisation OS · MODS /ops/ (org/org-ops.cjs) — 19 routes

*File(s):* org/org-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (membership/capability re-checked server side)  
*Gate:* 503 ORG_NOT_READY until HOWDI_ORG_DATABASE_URL migrated (restricted role)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/org/ops/settings` | 40 | MODS → getSettings |
| GET | `/api/v8/org/ops/services` | 40 | MODS → listServices |
| GET | `/api/v8/org/ops/hours` | 40 | MODS → listHours |
| GET | `/api/v8/org/ops/expenses/mine` | 40 | MODS → myExpenses |
| GET | `/api/v8/org/ops/expenses` | 40 | MODS → listExpenses |
| GET | `/api/v8/org/ops/po` | 40 | MODS → listPOs |
| GET | `/api/v8/org/ops/po/detail` | 40 | MODS → poDetail |
| GET | `/api/v8/org/ops/labels` | 40 | MODS → labels |
| POST | `/api/v8/org/ops/settings` | 40 | MODS → saveSettings |
| POST | `/api/v8/org/ops/services` | 40 | MODS → createService |
| POST | `/api/v8/org/ops/services/update` | 40 | MODS → updateService |
| POST | `/api/v8/org/ops/hours` | 40 | MODS → setHours |
| POST | `/api/v8/org/ops/expenses` | 40 | MODS → submitExpense |
| POST | `/api/v8/org/ops/expenses/withdraw` | 40 | MODS → withdrawExpense |
| POST | `/api/v8/org/ops/expenses/decide` | 40 | MODS → decideExpense |
| POST | `/api/v8/org/ops/po` | 40 | MODS → createPO |
| POST | `/api/v8/org/ops/po/place` | 40 | MODS → placePO |
| POST | `/api/v8/org/ops/po/cancel` | 40 | MODS → cancelPO |
| POST | `/api/v8/org/ops/po/receive` | 40 | MODS → receivePO |

#### Organisation OS · Admin API v1 — 5 routes

*File(s):* org/org-admin-api-v1.cjs  
*Auth:* named admin staff session (shared token refused) + org_reviewer/org_supervisor/org_auditor; routeGate org.admin  
*Gate:* 503 ORG_NOT_READY until org DB migrated

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/v1/org/health/contract` | 131 |  |
| GET | `/api/admin/v1/org/applications` | 133 |  |
| GET | `/api/admin/v1/org/tenants/:code` | 156 |  |
| POST | `/api/admin/v1/org/tenants/:code/transitions` | 187 | auth: named admin staff session (shared token refused) + org_reviewer/org_supervisor/org_auditor; routeGate org.admin; Idempotency-Key |
| GET | `/api/admin/v1/org/tenants/:code/audit` | 196 |  |

#### School OS — 62 routes

*File(s):* school/school-routes-v8.cjs  
*Auth:* bearer session + X-HOWDI-Space (school kind) + capability (school-core needSchool)  
*Gate:* 503 ORG_NOT_READY until org DB migrated

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/school/overview` | 32 |  |
| GET | `/api/v8/school/years` | 34 |  |
| POST | `/api/v8/school/years` | 35 |  |
| POST | `/api/v8/school/years/:name/activate` | 36 |  |
| GET | `/api/v8/school/classes` | 38 |  |
| POST | `/api/v8/school/classes` | 39 |  |
| POST | `/api/v8/school/sections` | 40 |  |
| POST | `/api/v8/school/sections/class-teacher` | 41 |  |
| GET | `/api/v8/school/subjects` | 42 |  |
| POST | `/api/v8/school/subjects` | 43 |  |
| POST | `/api/v8/school/subjects/teacher` | 44 |  |
| POST | `/api/v8/school/imports` | 46 |  |
| GET | `/api/v8/school/imports/:code` | 47 |  |
| POST | `/api/v8/school/imports/:code/rows/:row` | 48 |  |
| POST | `/api/v8/school/imports/:code/apply` | 49 |  |
| POST | `/api/v8/school/imports/:code/purge` | 50 |  |
| GET | `/api/v8/school/students` | 52 |  |
| GET | `/api/v8/school/students/:no` | 55 |  |
| POST | `/api/v8/school/students/:no/invite` | 56 |  |
| POST | `/api/v8/school/students/:no/guardians` | 57 |  |
| POST | `/api/v8/school/guardian-links/:code/revoke` | 58 |  |
| POST | `/api/v8/school/guardian-links/:code/consent` | 59 |  |
| POST | `/api/v8/school/attendance` | 61 |  |
| GET | `/api/v8/school/attendance` | 62 |  |
| POST | `/api/v8/school/homework` | 66 |  |
| GET | `/api/v8/school/homework` | 67 |  |
| POST | `/api/v8/school/timetable` | 71 |  |
| GET | `/api/v8/school/timetable` | 72 |  |
| POST | `/api/v8/school/notes` | 73 |  |
| GET | `/api/v8/school/notes` | 74 |  |
| POST | `/api/v8/school/notes/:code/withdraw` | 75 |  |
| POST | `/api/v8/school/homework/:code/submit` | 76 |  |
| GET | `/api/v8/school/homework/:code/submissions` | 77 |  |
| POST | `/api/v8/school/homework/:code/review` | 78 |  |
| GET | `/api/v8/school/report-card` | 79 |  |
| GET | `/api/v8/school/me/report-card` | 80 |  |
| GET | `/api/v8/school/me/children/:code/report-card` | 81 |  |
| GET | `/api/v8/school/reports/attendance` | 82 |  |
| GET | `/api/v8/school/reports/marks` | 83 |  |
| GET | `/api/v8/school/reports/fees` | 84 |  |
| POST | `/api/v8/school/notices` | 85 |  |
| GET | `/api/v8/school/notices` | 86 |  |
| POST | `/api/v8/school/assessments` | 88 |  |
| GET | `/api/v8/school/assessments` | 89 |  |
| GET | `/api/v8/school/assessments/:code/marks` | 90 |  |
| POST | `/api/v8/school/assessments/:code/marks` | 91 |  |
| POST | `/api/v8/school/assessments/:code/submit` | 92 |  |
| POST | `/api/v8/school/assessments/:code/review` | 93 |  |
| POST | `/api/v8/school/assessments/:code/approve` | 94 |  |
| POST | `/api/v8/school/assessments/:code/publish` | 95 |  |
| POST | `/api/v8/school/fees` | 97 |  |
| GET | `/api/v8/school/fees` | 98 |  |
| POST | `/api/v8/school/fees/:code/record` | 99 |  |
| POST | `/api/v8/school/admissions` | 101 |  |
| GET | `/api/v8/school/admissions` | 102 |  |
| POST | `/api/v8/school/admissions/:code/decide` | 103 |  |
| GET | `/api/v8/school/me/classes` | 105 |  |
| GET | `/api/v8/school/me/today` | 106 |  |
| GET | `/api/v8/school/me/children` | 107 |  |
| GET | `/api/v8/school/me/children/:code` | 108 |  |
| GET | `/api/v8/school/invites/preview` | 111 | auth: bearer session only (one-time invite code) |
| POST | `/api/v8/school/invites/claim` | 112 | auth: bearer session only (one-time invite code) |

#### Spark — 9 routes

*File(s):* spark-gateway.cjs  
*Auth:* bearer session (ACTIVE account)  
*Gate:* always on; mock provider only, no paid calls

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/spark/status` | 87 |  |
| GET | `/api/v8/spark/assistants` | 88 |  |
| POST | `/api/v8/spark/route` | 92 |  |
| GET | `/api/v8/spark/conversations` | 96 |  |
| POST | `/api/v8/spark/conversations` | 101 |  |
| GET | `/api/v8/spark/conversations/:code` | 114 |  |
| DELETE | `/api/v8/spark/conversations/:code` | 118 |  |
| POST | `/api/v8/spark/conversations/:code/cancel` | 119 |  |
| POST | `/api/v8/spark/conversations/:code/messages` | 120 | SSE stream |

#### Studio — 23 routes

*File(s):* studio-v8.cjs  
*Auth:* bearer session  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/studio/artist` | 107 |  |
| PUT | `/api/v8/studio/artist` | 108 |  |
| GET | `/api/v8/studio/portfolio` | 116 |  |
| POST | `/api/v8/studio/portfolio` | 118 |  |
| POST | `/api/v8/studio/portfolio/:code/remove` | 126 |  |
| POST | `/api/v8/studio/requests` | 131 |  |
| GET | `/api/v8/studio/requests` | 145 |  |
| POST | `/api/v8/studio/requests/:code/respond` | 151 |  |
| POST | `/api/v8/studio/requests/:code/withdraw` | 151 |  |
| GET | `/api/v8/studio/media` | 163 |  |
| POST | `/api/v8/studio/media` | 164 |  |
| GET | `/api/v8/studio/media/:code/file` | 175 |  |
| POST | `/api/v8/studio/media/:code/rights` | 177 |  |
| POST | `/api/v8/studio/media/:code/remove` | 180 |  |
| GET | `/api/v8/studio/farms` | 185 |  |
| POST | `/api/v8/studio/farms` | 186 |  |
| POST | `/api/v8/studio/farms/:code/edit` | 193 |  |
| POST | `/api/v8/studio/farms/:code/remove` | 196 |  |
| GET | `/api/v8/studio/farms/:code/crops` | 198 |  |
| POST | `/api/v8/studio/farms/:code/crops` | 199 |  |
| POST | `/api/v8/studio/crops/:code/edit` | 205 |  |
| POST | `/api/v8/studio/crops/:code/remove` | 205 |  |
| GET | `/api/v8/studio/schemes` | 213 |  |

#### Sports — 47 routes

*File(s):* sports-v8.cjs  
*Auth:* bearer session (+ adult confirmation for creation)  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/sports/profile` | 81 |  |
| PUT | `/api/v8/sports/profile` | 83 |  |
| GET | `/api/v8/sports/find` | 94 |  |
| GET | `/api/v8/sports/teams` | 106 |  |
| POST | `/api/v8/sports/teams` | 110 |  |
| GET | `/api/v8/sports/teams/:code` | 116 |  |
| POST | `/api/v8/sports/teams/:code/edit` | 117 |  |
| POST | `/api/v8/sports/teams/:code/invite` | 117 |  |
| POST | `/api/v8/sports/teams/:code/respond` | 117 |  |
| POST | `/api/v8/sports/teams/:code/request` | 117 |  |
| POST | `/api/v8/sports/teams/:code/decide` | 117 |  |
| POST | `/api/v8/sports/teams/:code/leave` | 117 |  |
| POST | `/api/v8/sports/teams/:code/remove` | 117 |  |
| GET | `/api/v8/sports/venues` | 157 |  |
| POST | `/api/v8/sports/venues` | 158 |  |
| GET | `/api/v8/sports/bookings` | 164 |  |
| GET | `/api/v8/sports/venues/:code` | 165 |  |
| GET | `/api/v8/sports/venues/:code/availability` | 166 |  |
| POST | `/api/v8/sports/venues/:code/edit` | 172 |  |
| POST | `/api/v8/sports/venues/:code/book` | 172 |  |
| GET | `/api/v8/sports/venues/:code/bookings` | 172 |  |
| POST | `/api/v8/sports/bookings/:code/decide` | 189 |  |
| POST | `/api/v8/sports/bookings/:code/cancel` | 189 |  |
| GET | `/api/v8/sports/tournaments` | 215 |  |
| POST | `/api/v8/sports/tournaments` | 216 |  |
| GET | `/api/v8/sports/tournaments/:code` | 223 |  |
| POST | `/api/v8/sports/tournaments/:code/status` | 230 |  |
| POST | `/api/v8/sports/tournaments/:code/register` | 230 |  |
| POST | `/api/v8/sports/tournaments/:code/decide` | 230 |  |
| POST | `/api/v8/sports/tournaments/:code/withdraw` | 230 |  |
| POST | `/api/v8/sports/tournaments/:code/fixtures` | 230 |  |
| GET | `/api/v8/sports/matches` | 267 |  |
| POST | `/api/v8/sports/matches` | 268 |  |
| GET | `/api/v8/sports/matches/:code` | 277 |  |
| POST | `/api/v8/sports/matches/:code/result` | 277 |  |
| POST | `/api/v8/sports/matches/:code/confirm` | 277 |  |
| POST | `/api/v8/sports/matches/:code/dispute` | 277 |  |
| POST | `/api/v8/sports/matches/:code/cancel` | 277 |  |
| GET | `/api/v8/sports/academies` | 308 |  |
| POST | `/api/v8/sports/academies` | 309 |  |
| GET | `/api/v8/sports/academies/:code/sessions` | 313 |  |
| POST | `/api/v8/sports/academies/:code/sessions` | 313 |  |
| GET | `/api/v8/sports/sessions/mine` | 321 |  |
| POST | `/api/v8/sports/sessions/:code/join` | 322 |  |
| POST | `/api/v8/sports/sessions/:code/leave` | 322 |  |
| POST | `/api/v8/sports/sessions/:code/cancel` | 322 |  |
| POST | `/api/v8/sports/sessions/:code/attendance` | 322 |  |

#### Boost / SmartView / Subscriptions (customer-bridge.cjs) — 10 routes

*File(s):* customer-bridge.cjs  
*Auth:* bearer session  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/subscriptions/plans` | 149 | payments.available=false |
| GET | `/api/v8/boost/eligibility` | 163 |  |
| GET | `/api/v8/boost/requests` | 164 |  |
| POST | `/api/v8/boost/requests` | 168 | no payment; review request only |
| GET | `/api/v8/boost/requests/:code` | 196 |  |
| POST | `/api/v8/boost/requests/:code/resubmit` | 197 |  |
| POST | `/api/v8/boost/requests/:code/withdraw` | 207 |  |
| GET | `/api/v8/smartview/reports` | 218 |  |
| POST | `/api/v8/smartview/reports` | 222 |  |
| GET | `/api/v8/smartview/reports/:code` | 242 |  |

#### Safety (customer-safety.cjs) — 3 routes

*File(s):* customer-safety.cjs  
*Auth:* bearer session  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/safety/blocks` | 36 |  |
| POST | `/api/v8/safety/blocks` | 40 |  |
| POST | `/api/v8/safety/reports` | 54 |  |

#### My HOWDI · activity (active-days.cjs) — 2 routes

*File(s):* active-days.cjs  
*Auth:* bearer session  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| POST | `/api/v8/me/active-day` | 32 |  |
| GET | `/api/v8/me/active-week` | 32 |  |

#### My HOWDI · today prefs (today-prefs.cjs) — 2 routes

*File(s):* today-prefs.cjs  
*Auth:* bearer session  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/me/today-prefs` | 74 |  |
| PUT | `/api/v8/me/today-prefs` | 66 |  |

#### Support access (customer side) — 6 routes

*File(s):* admin-support-access.cjs  
*Auth:* bearer session  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/support-access` | 96 |  |
| GET | `/api/v8/support-access/:code` | 101 |  |
| GET | `/api/v8/support-access/:code/activity` | 102 |  |
| POST | `/api/v8/support-access/:code/approve` | 97 |  |
| POST | `/api/v8/support-access/:code/decline` | 97 |  |
| POST | `/api/v8/support-access/:code/revoke` | 97 |  |

#### Zen activity / legal — 5 routes

*File(s):* zen-activity-v8.cjs  
*Auth:* bearer session  
*Gate:* always on; read-only

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/legal/documents` | 591 | auth: none (public) |
| GET | `/api/v8/legal/documents/:slug` | 591 | auth: none (public) |
| GET | `/api/v8/activity/receipts` | 594 |  |
| GET | `/api/v8/activity/receipts/:ref` | 588 |  |
| GET | `/api/v8/activity/timeline` | 595 |  |

#### Connect · Home K5A — 4 routes

*File(s):* connect-home-k5a.cjs  
*Auth:* session optional  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/connect/home` | 580 | auth: session optional (guest-safe) |
| GET | `/api/connect/home/feed` | 581 | auth: session optional (guest-safe); encrypted cursor |
| GET | `/api/connect/posts/by-code/:code` | 582 |  |
| GET | `/api/connect/stories/by-code/:code` | 582 |  |

#### Global search K5B — 1 routes

*File(s):* global-search-k5b.cjs  
*Auth:* session optional  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/search` | 172 |  |

#### Move / Rides — 24 routes

*File(s):* rides-v8.cjs  
*Auth:* bearer session + public @handle  
*Gate:* 404 PREVIEW_DISABLED unless HOWDI_RIDES_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/rides/config` | 122 |  |
| POST | `/api/v8/rides/quote` | 126 |  |
| POST | `/api/v8/rides/bookings` | 132 |  |
| PUT | `/api/v8/rides/application` | 147 |  |
| POST | `/api/v8/rides/applications/:code/document` | 157 |  |
| POST | `/api/v8/rides/applications/:code/submit` | 157 |  |
| POST | `/api/v8/rides/applications/:code/availability` | 157 |  |
| GET | `/api/v8/rides/history` | 177 |  |
| GET | `/api/v8/rides/cases` | 186 |  |
| GET | `/api/v8/rides/ratings` | 191 |  |
| GET | `/api/v8/rides` | 199 |  |
| GET | `/api/v8/rides/:code` | 210 |  |
| POST | `/api/v8/rides/:code/accept` | 210 |  |
| POST | `/api/v8/rides/:code/decline` | 210 |  |
| POST | `/api/v8/rides/:code/consent` | 210 |  |
| POST | `/api/v8/rides/:code/start` | 210 |  |
| POST | `/api/v8/rides/:code/complete` | 210 |  |
| POST | `/api/v8/rides/:code/cash` | 210 |  |
| POST | `/api/v8/rides/:code/pay` | 210 | hpay_test sandbox ledger only; client cannot declare success |
| POST | `/api/v8/rides/:code/cancel` | 210 |  |
| POST | `/api/v8/rides/:code/late` | 210 |  |
| POST | `/api/v8/rides/:code/no-show` | 210 |  |
| POST | `/api/v8/rides/:code/support` | 210 |  |
| POST | `/api/v8/rides/:code/rating` | 210 |  |

#### Move / Rides · admin — 9 routes

*File(s):* rides-v8.cjs  
*Auth:* staff admin session (shared token refused) + routeGate rides.*  
*Gate:* 404 PREVIEW_DISABLED unless HOWDI_RIDES_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production

| Method | Path | Line | Notes |
|---|---|---|---|
| POST | `/api/admin/v8/rides/:code/assign` | 273 |  |
| GET | `/api/admin/v8/rides` | 293 |  |
| GET | `/api/admin/v8/rides/applications/:code` | 303 |  |
| GET | `/api/admin/v8/rides/applications/:code/documents` | 305 |  |
| POST | `/api/admin/v8/rides/applications/:code/restrict` | 306 |  |
| POST | `/api/admin/v8/rides/applications/:code/decide` | 311 |  |
| POST | `/api/admin/v8/rides/zone` | 320 |  |
| POST | `/api/admin/v8/rides/:code/payout` | 327 | sandbox ledger |
| POST | `/api/admin/v8/rides/cases/:code` | 333 |  |

#### Work (Works V8) — 13 routes

*File(s):* works-v8.cjs  
*Auth:* bearer session (viewer; some reads work for guests with vid=0)  
*Gate:* 404 WORKS_PREVIEW_DISABLED unless HOWDI_WORKS_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production (server.js:21713)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/works/services` | 285 |  |
| GET | `/api/v8/works/workers` | 289 |  |
| GET | `/api/v8/works/workers/:ref` | 301 |  |
| GET | `/api/v8/works/workers/:ref/slots` | 311 |  |
| POST | `/api/v8/works/workers/:ref/save` | 314 |  |
| POST | `/api/v8/works/workers/:ref/block` | 314 |  |
| POST | `/api/v8/works/workers/:ref/report` | 314 |  |
| GET | `/api/v8/works/saved` | 334 |  |
| POST | `/api/v8/works/bookings/quote` | 340 |  |
| POST | `/api/v8/works/bookings` | 340 | idempotency_key; sandbox wallet only |
| GET | `/api/v8/works/notifications` | 409 |  |
| POST | `/api/v8/works/notifications/read` | 414 |  |
| GET | `/api/v8/works/bookings` | 422 |  |

#### Work (Works V8) · worker — 7 routes

*File(s):* works-v8.cjs  
*Auth:* worker  
*Gate:* 404 WORKS_PREVIEW_DISABLED unless HOWDI_WORKS_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production (server.js:21713)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/works/worker/me` | 434 | auth: bearer session (200 with worker:null for non-workers) |
| POST | `/api/v8/works/worker/status` | 443 | auth: bearer session + verified worker (403 NOT_A_WORKER) |
| GET | `/api/v8/works/worker/hours` | 451 |  |
| PUT | `/api/v8/works/worker/hours` | 452 |  |
| GET | `/api/v8/works/worker/jobs` | 464 |  |
| GET | `/api/v8/works/worker/earnings` | 471 |  |
| POST | `/api/v8/works/worker/payouts` | 472 | sandbox wallet only |

#### Work (Works V8) · booking — 21 routes

*File(s):* works-v8.cjs  
*Auth:* customer or worker of the booking (role checked)  
*Gate:* 404 WORKS_PREVIEW_DISABLED unless HOWDI_WORKS_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production (server.js:21713)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/works/bookings/:code` | 507 | auth: customer or worker of the booking |
| POST | `/api/v8/works/bookings/:code/accept` | 508 |  |
| POST | `/api/v8/works/bookings/:code/decline` | 508 |  |
| POST | `/api/v8/works/bookings/:code/consent` | 508 |  |
| POST | `/api/v8/works/bookings/:code/consent/decline` | 508 |  |
| POST | `/api/v8/works/bookings/:code/cancel` | 508 |  |
| POST | `/api/v8/works/bookings/:code/consent/withdraw` | 508 |  |
| POST | `/api/v8/works/bookings/:code/worker-cancel` | 508 |  |
| POST | `/api/v8/works/bookings/:code/reschedule` | 508 |  |
| POST | `/api/v8/works/bookings/:code/reschedule/cancel` | 508 |  |
| POST | `/api/v8/works/bookings/:code/reschedule/accept` | 508 |  |
| POST | `/api/v8/works/bookings/:code/reschedule/decline` | 508 |  |
| POST | `/api/v8/works/bookings/:code/stage` | 508 |  |
| POST | `/api/v8/works/bookings/:code/pin` | 508 |  |
| POST | `/api/v8/works/bookings/:code/complete` | 508 |  |
| POST | `/api/v8/works/bookings/:code/confirm` | 508 |  |
| POST | `/api/v8/works/bookings/:code/issue` | 508 |  |
| POST | `/api/v8/works/bookings/:code/review` | 508 |  |
| POST | `/api/v8/works/bookings/:code/review/respond` | 508 |  |
| GET | `/api/v8/works/bookings/:code/messages` | 683 | auth: party to booking; chat opens after consent |
| POST | `/api/v8/works/bookings/:code/messages` | 687 | auth: party to booking |

#### Work (Works V8) · onboarding — 4 routes

*File(s):* works-v8-onboarding.cjs  
*Auth:* bearer session  
*Gate:* 404 WORKS_PREVIEW_DISABLED unless HOWDI_WORKS_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production (server.js:21713)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/works/application` | 82 |  |
| PUT | `/api/v8/works/application` | 102 |  |
| POST | `/api/v8/works/application/document` | 126 |  |
| POST | `/api/v8/works/application/submit` | 139 |  |

#### Work (Works V8) · admin — 4 routes

*File(s):* works-v8-onboarding.cjs  
*Auth:* admin session + routeGate works.*  
*Gate:* 404 WORKS_PREVIEW_DISABLED unless HOWDI_WORKS_PREVIEW=1 + HOWDI_PREVIEW_SANDBOX=1 + *_preview DB + NODE_ENV!=production (server.js:21713)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/v8/works/applications` | 158 |  |
| GET | `/api/admin/v8/works/applications/:code` | 170 |  |
| GET | `/api/admin/v8/works/applications/:code/documents/:kind` | 171 | auth: admin session + routeGate works.*; audited |
| POST | `/api/admin/v8/works/applications/:code/decide` | 178 |  |

#### Learn (V8) — 9 routes

*File(s):* learn-v8.cjs  
*Auth:* bearer session  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/learn/certificates/:code` | 97 | auth: bearer session (owner only) |
| GET | `/api/v8/learn/courses` | 108 |  |
| GET | `/api/v8/learn/courses/:code` | 118 |  |
| POST | `/api/v8/learn/courses/:code/enroll` | 129 | paid → 503 PAYMENT_PROVIDER_REQUIRED (wallet null) |
| GET | `/api/v8/learn/lessons/:code` | 175 |  |
| POST | `/api/v8/learn/lessons/:code/complete` | 181 |  |
| GET | `/api/v8/me/skills/verified` | 205 | auth: bearer session (owner only) |
| GET | `/api/v8/learn/certificates` | 216 |  |
| GET | `/api/v8/learn/me` | 221 |  |

#### Learn (V8) · teach — 5 routes

*File(s):* learn-v8.cjs  
*Auth:* bearer session  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/learn/teach` | 230 |  |
| POST | `/api/v8/learn/teach/courses` | 237 | auth: bearer session (approved teacher) |
| GET | `/api/v8/learn/teach/courses/:code` | 259 |  |
| POST | `/api/v8/learn/teach/courses/:code/publish` | 258 |  |
| POST | `/api/v8/learn/teach/courses/:code/unpublish` | 258 |  |

#### Learn (V8) · role applications — 9 routes

*File(s):* learn-v8.cjs  
*Auth:* bearer session  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/roles/teacher/application` | 272 |  |
| PUT | `/api/v8/roles/teacher/application` | 273 |  |
| POST | `/api/v8/roles/teacher/application/submit` | 282 |  |
| GET | `/api/v8/roles/institute/application` | 272 |  |
| PUT | `/api/v8/roles/institute/application` | 273 |  |
| POST | `/api/v8/roles/institute/application/submit` | 282 |  |
| GET | `/api/v8/roles/startup/application` | 272 |  |
| PUT | `/api/v8/roles/startup/application` | 273 |  |
| POST | `/api/v8/roles/startup/application/submit` | 282 |  |

#### Learn (V8) · admin roles — 3 routes

*File(s):* learn-v8.cjs  
*Auth:* admin session + routeGate roles.review (server.js:21728)  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/v8/roles/applications` | 323 |  |
| GET | `/api/admin/v8/roles/applications/:code` | 333 |  |
| POST | `/api/admin/v8/roles/applications/:code/decide` | 334 |  |

#### Learn (V8) · teach studio (learn-teach-v8.cjs) — 24 routes

*File(s):* learn-teach-v8.cjs  
*Auth:* bearer session + TEACHER_ROLE_REQUIRED  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/learn/teach/courses/:code/outline` | 114 |  |
| POST | `/api/v8/learn/teach/courses/:code/edit` | 115 |  |
| POST | `/api/v8/learn/teach/courses/:code/lessons` | 115 |  |
| POST | `/api/v8/learn/teach/courses/:code/lessons/order` | 115 |  |
| POST | `/api/v8/learn/teach/courses/:code/quizzes` | 115 |  |
| GET | `/api/v8/learn/teach/courses/:code/quizzes` | 141 |  |
| POST | `/api/v8/learn/teach/lessons/:code/edit` | 152 |  |
| POST | `/api/v8/learn/teach/lessons/:code/remove` | 152 |  |
| GET | `/api/v8/learn/teach/quizzes/:code` | 166 |  |
| POST | `/api/v8/learn/teach/quizzes/:code/questions` | 164 |  |
| POST | `/api/v8/learn/teach/quizzes/:code/questions/remove` | 164 |  |
| POST | `/api/v8/learn/teach/quizzes/:code/ready` | 164 |  |
| POST | `/api/v8/learn/teach/quizzes/:code/draft` | 164 |  |
| GET | `/api/v8/learn/teach/batches` | 192 |  |
| POST | `/api/v8/learn/teach/batches` | 198 |  |
| GET | `/api/v8/learn/teach/batches/:code` | 208 |  |
| POST | `/api/v8/learn/teach/batches/:code/status` | 212 |  |
| GET | `/api/v8/learn/teach/courses/:code/work` | 221 |  |
| GET | `/api/v8/learn/teach/work/file` | 229 |  |
| POST | `/api/v8/learn/teach/work/review` | 235 |  |
| GET | `/api/v8/learn/teach/doubts` | 259 |  |
| GET | `/api/v8/learn/teach/doubts/:code` | 271 |  |
| POST | `/api/v8/learn/teach/doubts/:code/reply` | 275 |  |
| POST | `/api/v8/learn/teach/doubts/:code/close` | 275 |  |

#### Learn (V8) · learner extras (learn-teach-v8.cjs) — 9 routes

*File(s):* learn-teach-v8.cjs  
*Auth:* bearer session  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/learn/courses/:code/work` | 292 |  |
| POST | `/api/v8/learn/courses/:code/work` | 300 |  |
| POST | `/api/v8/learn/courses/:code/doubts` | 320 |  |
| GET | `/api/v8/learn/courses/:code/quizzes` | 329 |  |
| GET | `/api/v8/learn/courses/:code/batches` | 335 |  |
| POST | `/api/v8/learn/quizzes/:code/attempt` | 341 |  |
| POST | `/api/v8/learn/batches/:code/join` | 350 |  |
| POST | `/api/v8/learn/batches/:code/leave` | 350 |  |
| GET | `/api/v8/learn/doubts` | 367 |  |

#### My HOWDI (me-v8.cjs) — 12 routes

*File(s):* me-v8.cjs  
*Auth:* bearer session  
*Gate:* 404 V8_CUSTOMER_PREVIEW_DISABLED unless HOWDI_V8_CUSTOMER_PREVIEW=1 + sandbox + *_preview DB (v8-customer-gate.cjs)

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/v8/me/profile` | 106 |  |
| PATCH | `/api/v8/me/profile` | 107 |  |
| GET | `/api/v8/me/family` | 159 |  |
| POST | `/api/v8/me/family` | 161 |  |
| DELETE | `/api/v8/me/family` | 169 |  |
| POST | `/api/v8/me/family/invite` | 176 |  |
| POST | `/api/v8/me/family/respond` | 176 |  |
| POST | `/api/v8/me/family/remove` | 176 |  |
| POST | `/api/v8/me/family/leave` | 176 |  |
| GET | `/api/v8/me/size` | 218 |  |
| PUT | `/api/v8/me/size` | 219 |  |
| DELETE | `/api/v8/me/size` | 230 |  |

#### My HOWDI (me-v8.cjs) · CLOSED — 5 routes

*File(s):* me-v8.cjs  
*Auth:* bearer session  
*Gate:* always 404 ME_FEATURE_DISABLED (v8-customer-gate.cjs:35) — handler code present but unreachable

| Method | Path | Line | Notes |
|---|---|---|---|
| GET|POST|DELETE | `/api/v8/me/deletion` | 117 |  |
| GET | `/api/v8/me/export` | 143 |  |
| GET | `/api/v8/me/rewards` | 236 |  |
| POST | `/api/v8/me/rewards/redeem` | 241 |  |
| GET|PUT | `/api/v8/me/rewards/seller-setting` | 261 |  |

#### My HOWDI (me-v8.cjs) · NOT ROUTED — 2 routes

*File(s):* me-v8.cjs  
*Auth:* n/a  
*Gate:* not dispatched by server.js (v8-customer-gate.cjs:28); admin guard + routeGate content.moderate would run but no handler is reached → falls to legacy 404

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/v8/reviews/reports` | 273 |  |
| POST | `/api/admin/v8/reviews/reports/:code/decide` | 281 | gate: not dispatched by server.js |

#### Admin · staff identity — 17 routes

*File(s):* admin-staff.cjs  
*Auth:* verified admin session (routeGate self)  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| POST | `/api/admin/staff/login` | 14 | auth: none (public by design) |
| POST | `/api/admin/staff/activate` | 14 | auth: none (public by design) |
| POST | `/api/admin/staff/mfa/enroll` | 14 | auth: none (public by design) |
| POST | `/api/admin/staff/mfa/confirm` | 14 | auth: none (public by design) |
| POST | `/api/admin/staff/mfa/verify` | 14 | auth: none (public by design) |
| GET | `/api/admin/staff/me` | 165 |  |
| POST | `/api/admin/staff/logout` | 166 |  |
| GET|POST | `/api/admin/staff/:id/grants` | 197 | auth: verified admin session (routeGate self) (staff admin) |
| POST | `/api/admin/staff/:id/grants/:grantId/revoke` | 197 |  |
| GET | `/api/admin/staff/recovery-requests` | 224 |  |
| POST | `/api/admin/staff/recovery-requests/:id/cancel` | 229 |  |
| POST | `/api/admin/staff/:id/mfa/reset` | 237 |  |
| GET | `/api/admin/staff` | 256 |  |
| POST | `/api/admin/staff` | 262 |  |
| POST | `/api/admin/staff/:id/suspend` | 279 |  |
| POST | `/api/admin/staff/:id/reactivate` | 279 |  |
| POST | `/api/admin/staff/:id/revoke` | 279 |  |

#### Admin · authz — 7 routes

*File(s):* admin-staff.cjs  
*Auth:* verified admin session (routeGate self)  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/authz/whoami` | 167 |  |
| POST | `/api/admin/authz/check` | 172 |  |
| POST | `/api/admin/authz/approvals` | 174 |  |
| GET | `/api/admin/authz/approvals` | 181 |  |
| POST | `/api/admin/authz/approvals/:id/approve` | 187 | auth: verified admin session (routeGate self) (dual control) |
| POST | `/api/admin/authz/approvals/:id/reject` | 187 | auth: verified admin session (routeGate self) (dual control) |
| POST | `/api/admin/authz/approvals/:id/cancel` | 187 | auth: verified admin session (routeGate self) (dual control) |

#### Admin · services (Boost) — 5 routes

*File(s):* admin-services.cjs  
*Auth:* staff session only + routeGate action  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/boosts` | 63 | auth: staff session only + routeGate action boost.read |
| GET | `/api/admin/boosts/:code` | 75 |  |
| GET | `/api/admin/boosts/:code/events` | 76 |  |
| POST | `/api/admin/boosts/:code/decide` | 71 | auth: staff session only + routeGate action boost.review |
| POST | `/api/admin/boosts/:code/state` | 71 | auth: staff session only + routeGate action boost.manage |

#### Admin · services (Subscriptions) — 3 routes

*File(s):* admin-services.cjs  
*Auth:* staff session only + routeGate action  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/subscriptions` | 107 |  |
| POST | `/api/admin/subscriptions/changes` | 117 | auth: staff session only + routeGate action subscriptions.change.initiate |
| POST | `/api/admin/subscriptions/changes/:id/apply` | 131 | auth: staff session only + routeGate action (dual control) |

#### Admin · services (SmartView) — 8 routes

*File(s):* admin-services.cjs  
*Auth:* staff session only + routeGate action  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/smartview` | 170 |  |
| POST | `/api/admin/smartview/test` | 178 |  |
| POST | `/api/admin/smartview/blocklist` | 182 |  |
| POST | `/api/admin/smartview/blocklist/:host/unblock` | 190 |  |
| PUT | `/api/admin/smartview/rules/:kind` | 196 |  |
| PUT | `/api/admin/smartview/settings/downloads` | 200 |  |
| POST | `/api/admin/smartview/reports/:code/resolve` | 205 |  |
| POST | `/api/admin/smartview/prompts/:code/review` | 212 |  |

#### Admin · moderation — 8 routes

*File(s):* admin-moderation.cjs  
*Auth:* staff session only + routeGate action moderation.manage  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/moderation/summary` | 98 | auth: staff session only + routeGate action moderation.read |
| GET | `/api/admin/moderation/reports` | 104 | auth: staff session only + routeGate action |
| GET | `/api/admin/moderation/reports/:code` | 118 | auth: staff session only + routeGate action |
| POST | `/api/admin/moderation/reports/:code/claim` | 112 |  |
| POST | `/api/admin/moderation/reports/:code/assign` | 112 | auth: staff session only + routeGate action moderation.assign |
| POST | `/api/admin/moderation/reports/:code/release` | 112 |  |
| POST | `/api/admin/moderation/reports/:code/escalate` | 112 |  |
| POST | `/api/admin/moderation/reports/:code/decide` | 112 |  |

#### Admin · support access (staff side) — 5 routes

*File(s):* admin-support-access.cjs  
*Auth:* staff session only + routeGate action  
*Gate:* always on

| Method | Path | Line | Notes |
|---|---|---|---|
| GET | `/api/admin/support-access` | 54 | auth: staff session only + routeGate action support.access.read |
| POST | `/api/admin/support-access` | 55 | auth: staff session only + routeGate action support.access.request |
| GET | `/api/admin/support-access/:code` | 76 |  |
| GET | `/api/admin/support-access/:code/view` | 77 | auth: staff session only + routeGate action; customer-approved scope |
| POST | `/api/admin/support-access/:code/end` | 82 |  |

#### Policy refusals — 6 routes

*File(s):* v8-customer-gate.cjs  
*Auth:* n/a  
*Gate:* always 404 SHOP_FEATURE_DISABLED

| Method | Path | Line | Notes |
|---|---|---|---|
| ANY | `/api/v8/shop/**` | 30 |  |
| ANY | `/api/v8/vendor/**` | 30 |  |
| ANY | `/api/v8/hpay/**` | 31 | gate: always 503 HPAY_UNAVAILABLE |
| POST|PUT|PATCH|DELETE | `/api/orders/**` | 76 | gate: always 404 SHOP_FEATURE_DISABLED (payment-provider-event → 503 + Retry-After) — server.js:21629 |
| POST|PUT|PATCH|DELETE | `/api/vendor/{orders,returns,shipments}/**` | 138 | gate: always 404 SHOP_FEATURE_DISABLED — server.js:21630 |
| POST | `/api/v1/vibes/commerce/{checkout-journey/*,cart-checkout-start,direct-checkout/*,selection/*,live/:room/checkout-start}` | 132 |  |

## 4. Legacy inline routes in `server.js` — by family

Each row is a path family (first two or three segments). Counts are raw match sites from `server-routes-raw.txt` (a route that accepts both `/x` and `/x/` or is matched twice by `.test()` + `.match()` counts twice). Full per-line detail is in `server-routes-raw.txt`.

Reachability caveats that apply across the table:

* Every `/api/admin/**` route (and `/api/v1/vibes/admin/**`) passes the central admin guard (server.js:21656) and `admin-route-policy.cjs`. MONEY families (`/api/admin/hpay|payments|payout-batches|settlements`, commercial billing/reconciliation, learn-earn payouts/compensation/settlements, `/api/admin/v165c/finance`, any admin path containing `refunds|payouts|settlements|escrow|chargebacks|wallet|ledger`) refuse every non-read request with `MONEY_DISABLED`; unclassified admin paths are refused outright.
* Every non-read request under `/api/orders/**` and `/api/vendor/{orders,returns,shipments}/**`, and the Vibes checkout-state writes, are refused before dispatch (stage 1). The write handlers that remain in the file for those paths (e.g. `POST /api/orders`, `/api/orders/:id/cancel`, `/api/orders/payment-provider-event`, `/api/vendor/orders/:id/status`) are therefore dead code.
* `/api/shop/v162*` app routes: only `GET .../capabilities`, `GET v162d/merchandising/:x`, `GET v162a/products/:id/questions` are public; `v162a/discover|home` answer 410; `v162c/.../moderation` and `v162d/admin/queues` need an admin session; everything else answers 403 "retired" (`shopV162GuardR2`, server.js:21340).
* Four separate `/api/notifications` centres exist (51168, 51845, 52711, 53393–53423). The if-chain is first-match, so the later `GET /api/notifications/:id`, `POST /api/notifications`, `.../read`, `.../unread` handlers (51848–51953, 52714–52750) are shadowed by the first centre (51171–51252) and never run.
* `if(false && …)` guards make these four sites unreachable by design: `PUT /api/preferences/:id` (52111), `GET /api/wallet/:id` (52429), `GET /api/referrals/profile/:id` (53151), the second `POST /api/works/bookings` (55863). The preceding lines return 410 `ENDPOINT_RETIRED` for the first three.

| Family | Routes (approx, incl. slash variants) | server.js lines | Product module | Auth model |
|---|---|---|---|---|
| `/api/addresses` | 8 | 34280–34354 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/admin/bulk-supply` | 2 | 31842–31849 | Admin · catalogue/vendors (legacy) | admin session + routeGate catalog.* / vendors.review |
| `/api/admin/categories` | 2 | 53994–54028 | Admin · catalogue/vendors (legacy) | admin session + routeGate catalog.* / vendors.review |
| `/api/admin/commercial` | 33 | 25593–26526 | Admin · vendor commercial (legacy) | admin session + routeGate (platform-charges/billing/reconciliation = MONEY; else catalog.*) |
| `/api/admin/connect` | 5 | 46672–46729 | Admin · Connect moderation (legacy) | admin session + routeGate content.moderate |
| `/api/admin/delivery-rates` | 2 | 31811–31815 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/delivery-resolution` | 5 | 35074–35140 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/hpay` | 57 | 24756–55624 | Admin · finance (legacy) | admin session + routeGate MONEY: non-read refused MONEY_DISABLED, reads need finance.read |
| `/api/admin/learn-earn` | 251 | 35499–44834 | Admin · Learn & Earn (legacy) | admin session + routeGate learn.* (teacher payout/compensation/settlement families = MONEY) |
| `/api/admin/login` | 1 | 28738 | Admin · login | none (public login) |
| `/api/admin/logistics` | 28 | 27074–31797 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/offers` | 3 | 45772–45801 | Admin · catalogue/vendors (legacy) | admin session + routeGate catalog.* / vendors.review |
| `/api/admin/orders` | 3 | 31936–35103 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/payments` | 7 | 24676–24797 | Admin · finance (legacy) | admin session + routeGate MONEY: non-read refused MONEY_DISABLED, reads need finance.read |
| `/api/admin/payout-batches` | 12 | 25292–25459 | Admin · finance (legacy) | admin session + routeGate MONEY: non-read refused MONEY_DISABLED, reads need finance.read |
| `/api/admin/products` | 2 | 54781–54814 | Admin · catalogue/vendors (legacy) | admin session + routeGate catalog.* / vendors.review |
| `/api/admin/replacement-orders` | 2 | 35126–35132 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/returns` | 2 | 31872–31881 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/settlements` | 20 | 26706–27018 | Admin · finance (legacy) | admin session + routeGate MONEY: non-read refused MONEY_DISABLED, reads need finance.read |
| `/api/admin/shipments` | 2 | 31896–31903 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/subcategories` | 2 | 54356–54390 | Admin · catalogue/vendors (legacy) | admin session + routeGate catalog.* / vendors.review |
| `/api/admin/users` | 8 | 28799–28972 | Admin · users (legacy) | admin session + routeGate users.* |
| `/api/admin/v165c` | 10 | 60537–60649 | Admin · V16.5C control centre (app routes) | admin session + routeGate (finance=MONEY; moderation/support/verification/audit/config actions) |
| `/api/admin/vendors` | 6 | 56343–56357 | Admin · catalogue/vendors (legacy) | admin session + routeGate catalog.* / vendors.review |
| `/api/admin/warehouses` | 2 | 31828–31832 | Admin · orders/logistics (legacy) | admin session + routeGate orders.* |
| `/api/admin/works` | 32 | 27948–56304 | Admin · Works (legacy) | admin session + routeGate works.* |
| `/api/applications` | 1 | 56359 | Onboarding (legacy) | bearer session |
| `/api/auth` | 9 | 32740–33721 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/catalog` | 5 | 55142–55499 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/communications` | 1 | 51098 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/connect/answers` | 1 | 49222 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/articles` | 8 | 50559–50611 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/ask` | 3 | 48918–48936 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/ask-feed` | 1 | 48947 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/badges` | 1 | 49257 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/bootstrap` | 1 | 46453 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/calls` | 7 | 50619–50742 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/circle-challenges` | 1 | 49366 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/city-knowledge` | 1 | 49234 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/comments` | 1 | 48772 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/communities` | 3 | 46945–46971 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/community-intelligence` | 1 | 49019 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/connect-suggestions` | 1 | 46770 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/connections` | 1 | 46752 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/conversations` | 7 | 46789–50183 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/corrections` | 2 | 49312–49321 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-announcements` | 1 | 47646 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-challenges` | 2 | 47695–47702 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-dashboard` | 1 | 47301 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-goals` | 1 | 47580 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-invites` | 2 | 47789–47796 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-members` | 2 | 47677–47688 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-membership-analytics` | 1 | 47415 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-memberships` | 1 | 47557 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-missions` | 3 | 49035–49375 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-payouts` | 3 | 47437–47592 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-perks` | 2 | 47463–47471 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-plans` | 3 | 47250–47264 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-polls` | 2 | 47714–47722 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-resources` | 2 | 47806–47813 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-revenue-history` | 1 | 47430 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-subscriptions` | 5 | 47289–47663 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/creator-tiers` | 1 | 47586 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/discovery` | 1 | 48862 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/feed` | 1 | 46002 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/follow-requests` | 2 | 48325–48333 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/gratitude` | 1 | 49123 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/groups-channels` | 4 | 47942–48036 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/growth-loop-dashboard` | 1 | 49437 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/highlights` | 1 | 50409 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/home-capabilities` | 1 | 57772 | Connect · home capabilities (app route) | none |
| `/api/connect/institution-community` | 1 | 49390 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/institution-verification-request` | 1 | 49178 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/invite` | 1 | 48047 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/invite-loop` | 2 | 49076–49397 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/knowledge` | 4 | 48782–48804 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/knowledge-dna` | 1 | 48844 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/knowledge-economy` | 1 | 49242 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/knowledge-hub` | 1 | 48731 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/knowledge-pulse` | 1 | 48892 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/learning-circles` | 5 | 49001–49153 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/learning-partner` | 2 | 49162–49171 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/learning-paths` | 3 | 48827–49357 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/learning-referral` | 1 | 49409 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/live` | 18 | 48454–48633 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/live-discovery` | 1 | 48525 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/live-replays` | 1 | 48627 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/membership-coupons` | 2 | 47548–47670 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/memberships` | 2 | 47532–47538 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/mentor-match` | 1 | 48990 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/mentor-profile` | 1 | 48982 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/mentor-request` | 2 | 49095–49105 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/mentor-session` | 2 | 49112–49283 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/messages` | 6 | 50218–50237 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/multilingual-bridge` | 1 | 49381 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/network-graph` | 1 | 49185 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/notifications` | 5 | 50250–50274 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/office-hours` | 4 | 49539–49572 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/opportunities` | 1 | 48907 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/partner-goals` | 2 | 49265–49274 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/post-collections` | 1 | 48687 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/posts` | 47 | 46142–50785 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/presence` | 2 | 47921–47930 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile` | 7 | 46742–48390 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-categories` | 1 | 48221 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-content` | 1 | 50393 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-education` | 1 | 48300 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-experience` | 1 | 48293 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-featured` | 2 | 48265–48272 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-projects` | 2 | 48285–48437 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-recommendations` | 1 | 48399 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-safety` | 1 | 48446 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-skills` | 2 | 48307–48314 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-studio` | 1 | 48225 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profile-verification` | 1 | 48278 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/profiles` | 5 | 48369–49303 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/public-profile` | 2 | 46800–48213 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/realtime` | 47 | 47058–50104 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/relationship` | 1 | 49476 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/relationship-intelligence` | 1 | 49495 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/reminders` | 1 | 49609 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/reputation` | 2 | 49448–49465 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/reputation-os` | 1 | 49599 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/scheduled-announcements` | 2 | 47734–47742 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/search` | 1 | 46819 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/series-automation` | 1 | 47625 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/series-calendar` | 1 | 47773 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/shared-collection-invites` | 1 | 49349 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/shared-collections` | 2 | 49068–49340 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/skill-endorsement-request` | 2 | 49518–49528 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/skill-passport` | 3 | 48965–49291 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/social-graph` | 1 | 48065 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/social-profile` | 1 | 48095 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/social-summary` | 1 | 48081 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/space-series` | 6 | 47375–47616 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/spaces` | 36 | 46988–49658 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/stories` | 6 | 50284–50380 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/subscription-plans` | 3 | 50527–50540 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/subscriptions` | 4 | 50506–50552 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/time-capsules` | 1 | 49051 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/topics` | 1 | 48722 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/trust-moderation` | 1 | 49416 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/users` | 2 | 46857–46858 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/connect/weekly-contribution` | 1 | 49581 | Connect (legacy V16) | K5E guard: session-derived actor; guests may GET public surfaces; private GETs and all writes 401 without session |
| `/api/db-test` | 1 | 28698 | Diagnostics | none |
| `/api/documents` | 2 | 35192–35205 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/feedback` | 4 | 51538–51589 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/gifts` | 3 | 53047–53112 | Wallet / payments / rewards (legacy) | k5eRequireSelf session; internal ledger, no provider; add-money dev-only |
| `/api/health` | 3 | 28679–61709 | Diagnostics | none |
| `/api/howdi-build` | 1 | 27245 | Diagnostics | none |
| `/api/howdi/v165a` | 10 | 9747–60214 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/hpay` | 1 | 56514 | HPay (legacy) | bearer session (ensureSessionHpayAccount); internal ledger only |
| `/api/hpay/*` | 1 | 56514 | HPay (legacy) | bearer session (ensureSessionHpayAccount); internal ledger only |
| `/api/hpay/accounts` | 3 | 55732–55742 | HPay (legacy) | bearer session (ensureSessionHpayAccount); internal ledger only |
| `/api/hpay/me` | 2 | 55686 | HPay (legacy) | bearer session (ensureSessionHpayAccount); internal ledger only |
| `/api/hpay/requests` | 1 | 55749 | HPay (legacy) | bearer session (ensureSessionHpayAccount); internal ledger only |
| `/api/hpay/v164a` | 11 | 9743–59802 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/hpay/v164b` | 10 | 59900–60035 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/integrations` | 1 | 56290 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/learn/v163a` | 9 | 59141–59229 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/learn/v163b` | 10 | 59300–59423 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/learn/v163c` | 10 | 59525–59631 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/learning/access-health` | 2 | 43513 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/access-plans` | 3 | 44290–44318 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/assessments` | 3 | 40170–40190 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/batch-sessions` | 7 | 38982–39221 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/batches` | 5 | 38647–38846 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/catalog` | 1 | 39737 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/categories` | 1 | 52181 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/certificate` | 2 | 45582–45583 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/certificates` | 1 | 40283 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/community-programs` | 3 | 43791–43823 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/complete` | 1 | 52896 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/content` | 1 | 52829 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/course` | 12 | 39782–45563 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/course-purchases` | 5 | 39819–40084 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/enroll` | 1 | 40127 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/governance` | 1 | 39554 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/guides` | 8 | 52191–52270 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/hpay` | 2 | 43536 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/learner-home` | 2 | 39564–39568 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/live` | 15 | 38240–39488 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/market-intelligence` | 2 | 44112 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/me` | 6 | 38327–52844 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/my-learning` | 2 | 40104 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/opportunities` | 4 | 44508–44611 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/opportunity-pipeline` | 1 | 44082 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/payment-provider` | 1 | 39946 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/practice-proof` | 4 | 44854–44858 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/practice-submissions` | 1 | 44905 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/progress` | 3 | 52844–52863 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/project-submissions` | 1 | 44948 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/razorpay` | 1 | 39886 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/security` | 2 | 43327 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/skill-passport` | 5 | 44732–44828 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/learning/user` | 2 | 39718–39721 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/membership` | 6 | 52299–52402 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/memberships` | 5 | 52923–53014 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/messages` | 10 | 51109–52815 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/my-howdi/roles` | 2 | 60295–60309 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/my-howdi/v165b` | 8 | 60372–60457 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/notifications` | 36 | 51171–53423 | Notifications (legacy centres) | K5E notification guard: session only, own-id enforced |
| `/api/offers` | 3 | 45691–45740 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/onboarding` | 6 | 56177–56493 | Onboarding (legacy) | bearer session |
| `/api/orders` | 25 | 32387–35259 | Orders (legacy) | reads: session + ownership; every write refused 404 SHOP_FEATURE_DISABLED at server.js:21629 |
| `/api/payments` | 7 | 40011–53534 | Wallet / payments / rewards (legacy) | k5eRequireSelf session; internal ledger, no provider; add-money dev-only |
| `/api/platform/v166a` | 4 | 60735–60802 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166b` | 6 | 60915–60988 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166d` | 4 | 61249–61285 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166e` | 2 | 61322–61338 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166f` | 4 | 61399–61446 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166g` | 3 | 61558–61587 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166h` | 1 | 61722 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166i` | 2 | 61737–61744 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/platform/v166j` | 3 | 61759–61782 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/preferences` | 4 | 51412–52111 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/privacy` | 2 | 53212–53222 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/products` | 1 | 45995 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/profile` | 4 | 33826–50859 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/public` | 1 | 58197 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/referrals` | 9 | 45857–53181 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/rewards` | 5 | 52565–53471 | Wallet / payments / rewards (legacy) | k5eRequireSelf session; internal ledger, no provider; add-money dev-only |
| `/api/security/activity` | 2 | 51724–51757 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/security/sessions` | 4 | 51741–51820 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/security/v166c` | 6 | 61095–61148 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/shop/cart` | 1 | 30255 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/shop/catalogue` | 3 | 30087–30414 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/shop/product` | 1 | 30398 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/shop/products` | 2 | 30349–30384 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/shop/v162a` | 9 | 58524–58612 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/shop/v162b` | 9 | 58677–58762 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/shop/v162c` | 7 | 58827–58910 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/shop/v162d` | 12 | 9744–59079 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/shop/wishlist` | 2 | 30315–30327 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/subscription` | 2 | 45596–45634 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/support` | 20 | 51018–53304 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/teacher/ai-studio` | 10 | 40304–40488 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/ai-vision` | 1 | 43746 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/assessments` | 3 | 40209–40242 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/batch-sessions` | 5 | 38930–39096 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/batches` | 6 | 38561–38875 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/classes` | 2 | 36442 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/compensation` | 3 | 37260–37277 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/connect` | 15 | 37318–37569 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/courses` | 3 | 36536–36585 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/earnings` | 24 | 37037–37876 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/governance` | 2 | 39555–39556 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/learners` | 4 | 36254–36408 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/messages` | 4 | 36686–36792 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/onboarding` | 4 | 35697–35710 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/performance` | 2 | 36832 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/portal` | 2 | 35645 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/practice-proof` | 5 | 43656–45110 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/profile` | 8 | 35658–38083 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/schedule` | 6 | 38168–38355 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/teacher/today` | 2 | 36188 | Learn & Earn (legacy V19) | bearer session + teacher/learner profile lookups |
| `/api/users` | 4 | 28635–28638 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/v1/vibe-creators` | 5 | 23551–23884 | Vibes · creators/admin (legacy) | getVibeViewer session; /admin/* = admin session + routeGate vibes.admin.* |
| `/api/v1/vibes` | 236 | 21786–35028 | Vibes (legacy V15) | getVibeViewer (bearer session) for personal/creator routes; public reads for discovery; checkout writes closed by commerceWrite |
| `/api/vendor/applications` | 1 | 56316 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/auth` | 2 | 29138–29210 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/bulk-supply` | 1 | 32182 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/business-profile` | 2 | 29237–29245 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/commercial-billing` | 3 | 26084–26115 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/commercial-statement` | 2 | 25745 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/commercial-terms` | 3 | 26542–26595 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/delivery-preferences` | 2 | 32053–32063 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/kyc` | 2 | 29276–29285 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/me` | 1 | 29225 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/orders` | 4 | 32046–32618 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/payout-setup` | 2 | 29314–29324 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/payouts` | 2 | 25561 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/product-media` | 1 | 30431 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/products` | 3 | 29468–32694 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/returns` | 1 | 32529 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/shipments` | 10 | 32079–32505 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/shipping-profile` | 2 | 32120–32137 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendor/shipping-serviceability` | 1 | 32100 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/vendors` | 2 | 56316 | Vendor (legacy) | bearer session + vendor_profiles row; orders/returns/shipments writes closed by commerceWrite |
| `/api/wallet` | 9 | 51265–53463 | Wallet / payments / rewards (legacy) | k5eRequireSelf session; internal ledger, no provider; add-money dev-only |
| `/api/webhooks` | 1 | 31608 | Customer account centres (legacy) | session (k5eRequireSelf) for own-account routes; /api/auth public |
| `/api/wishlist` | 5 | 53551–53584 | Shop S1 catalogue (legacy) | public catalogue reads; wishlist/cart-validate session; v162 packs mostly retired 403 |
| `/api/worker` | 1 | 56484 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/*` | 1 | 56484 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/applications` | 1 | 56198 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/connect` | 5 | 28197–28240 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/hpay` | 2 | 25152 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/me` | 1 | 28025 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/profile` | 2 | 28170–28183 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/session` | 1 | 28025 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/worker/works` | 12 | 28031–56137 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/applications` | 1 | 56198 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/bookings` | 13 | 27283–58470 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/completion-pack` | 1 | 58123 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/customer` | 17 | 27513–58206 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/db-health` | 1 | 27254 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/favourites` | 2 | 58178–58187 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/final-capabilities` | 1 | 58479 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/home` | 2 | 56365–58307 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/matches` | 1 | 56376 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/notifications` | 2 | 58290–58298 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/quotes` | 2 | 58406–58417 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/recurring-plans` | 2 | 58435–58445 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/services` | 1 | 56404 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/track` | 1 | 56157 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/v166a` | 1 | 60764 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/whatsapp-assist` | 1 | 56268 | Works (legacy V15/V16) | k5eRequireSelf / requireActiveSessionWorker (session-derived worker) |
| `/api/works/worker` | 9 | 57949–58454 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/worker-applications` | 1 | 56198 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |
| `/api/works/workers` | 3 | 56393–56432 | V16.x feature-pack app routes | howdiRequireAppSessionR2 (bearer session) / howdiRequireAppRoleR2; a few admin-gated (requiresAdminSessionForAppRouteR2); shop/v162* mostly 403 retired |


## 5. Work module — verification

### Routes

`GET /api/v8/works/worker/me` and `POST /api/v8/works/worker/status` exist in `backend/works-v8.cjs`; there is **no `GET /api/v8/works/worker/status`** anywhere (the status endpoint is write-only; presence is read back through `/worker/me`).

```js
// backend/works-v8.cjs:432-449
if (p.startsWith('/api/v8/works/worker')) {
  const me = await myWorker(vid);
  if (p === '/api/v8/works/worker/me' && req.method === 'GET') {
    if (!me) { const app = (await pool.query(`SELECT status, review_note, updated_at FROM works_worker_applications WHERE user_id=$1 ORDER BY id DESC LIMIT 1`, [vid])).rows[0]; ok(res, { worker: null, application: app ? {…} : null }); return true; }
    …
    ok(res, { worker: { ...(r ? workerCard(r) : {}), live: me.live === true, status: { kyc: …, skill: …, account: … } }, counts: { offers, active }, earnings: earn.summary, … }); return true;
  }
  if (!me) { fail(res, 403, 'NOT_A_WORKER', 'This is for verified HOWDI workers. Apply from “Become a Worker”.'); return true; }
  if (p === '/api/v8/works/worker/status' && req.method === 'POST') {
    const b = (await getBody(req)) || {}; const st = ['online', 'busy', 'offline'].includes(b.status) ? b.status : null;
    if (!st) { fail(res, 400, 'VALIDATION', 'Choose Online, Busy or Offline.'); return true; }
    if (st === 'online' && me.live !== true) { fail(res, 409, 'NOT_VERIFIED', 'You can go online once your verification is approved.'); return true; }
    await pool.query(`UPDATE works_workers SET availability_status=$2, availability=$2, availability_updated_at=NOW(), updated_at=NOW() WHERE id=$1`, [me.id, st]);
    ok(res, { status: st, message: … }); return true;
  }
```

The file header documents the same contract (`works-v8.cjs:20-21`). Both routes are only reachable when the Works preview is on (server.js:21713–21714); otherwise the whole `/api/v8/works*` surface answers 404 `WORKS_PREVIEW_DISABLED`.

Legacy counterparts still present in server.js: `GET|POST /api/worker/me` and `/api/worker/session` (28025, `requireActiveSessionWorker`), `GET /api/worker/works/availability` (28031), and the V16.1D app routes `/api/works/worker/*` (57949–58454, e.g. `GET /api/works/worker/availability`, `PATCH /api/works/worker/availability`). So three generations of "worker me / availability" coexist.

### Tests covering them (grep `worker/me` and `worker/status` in `backend/tests`)

| Test | What it checks |
|---|---|
| `tests/works-worker-me-pg/run.cjs:22-45` | anon `GET /api/v8/works/worker/me` → 401; anon `POST /worker/status` → 401; non-worker `me` → 200 with `worker:null`; non-worker `status` → 403 `NOT_A_WORKER`; verified worker `me` → 200; bad status → 400; verified `online` → 200; `me` reflects `online`; unverified `online` → 409 `NOT_VERIFIED` |
| `tests/integration-prep-pg/gates.cjs:42` | `GET /api/v8/works/worker/me` → 404 when the preview is off (default) |
| `tests/worker-pg/02-fresh-db-routes.cjs:105,167`, `tests/works-worker-identity.test.cjs:36,61`, `tests/works-worker-hardening.test.cjs:59` | legacy `/api/worker/me` and `/api/worker/works/*` only (not the V8 routes) |

Frontend callers: `apps/customer/src/v8/zen/work/ZenWorkWorker.jsx:111,122`, `v8/zen/work/ZenWorkBook.jsx:16`, `v8/works/V8Works.jsx:49,67,68`, `v8/works/WorkerDesk.jsx:28` — all use `GET …/worker/me` and `POST …/worker/status`, matching the backend.

## 6. Connect legacy capabilities — backend route vs. customer UI

Frontend check = `grep -rl` of the path under `apps/customer/src` (tests excluded). All backend routes below live in `backend/server.js` and sit behind the K5E guard (session required for writes; the GETs listed in `K5E_PRIVATE_GET_RE` at 9435–9444 also require a session).

| Capability | Backend route(s) | server.js line | UI reference | Classification |
|---|---|---|---|---|
| Ask feed | `GET /api/connect/ask-feed`; `POST /api/connect/ask`; `POST /api/connect/ask/:id/best-answer`, `POST /api/connect/answers/:id/helpful` | 48947; 48918; 48936; 49222 | `POST /api/connect/ask` only — `App.jsx:6034`; no caller of `ask-feed` | ask: CONNECTED; ask-feed: **BACKEND ONLY** |
| City knowledge | `GET /api/connect/city-knowledge` | 49234 | none | **BACKEND ONLY** |
| Learning paths | `POST /api/connect/learning-paths`; `POST /api/connect/learning-paths/:id/member` | 48827; 49357 | none | **BACKEND ONLY** |
| Referrals | Connect: `POST /api/connect/learning-referral` (49409), `POST /api/connect/invite-loop` (49076), `POST /api/connect/invite-loop/accept` (49397); account centres: `GET /api/referrals/user/me` (45857), `POST /api/referrals/user/me/share` (45943), `GET /api/referrals/profile/me` (51611), `POST /api/referrals/invite` (51647), `POST /api/referrals/:id/complete` (51687) | as listed | `/api/referrals/user/me`, `/user/me/share`, `/profile/me`, `/invite` — `App.jsx:3897,3935,11963,11985,12689,12716`; `/api/connect/invite-loop` — `App.jsx:6042` | account referrals + invite-loop: CONNECTED; `learning-referral`, `invite-loop/accept`: BACKEND ONLY. Two parallel referral centres on the backend (45815 "Referrals + Invite & Earn" and 51608/53137 "Referral & Invite Friends Center") |
| Social graph | `GET /api/connect/social-graph` (48065); `GET /api/connect/social-summary` (48081); `PATCH /api/connect/social-profile` (48095); `GET /api/connect/network-graph` (49185) | as listed | `/api/connect/social-summary` — `App.jsx:4255`; no caller of `social-graph`/`network-graph`/`social-profile` | social-summary: CONNECTED; social-graph: **BACKEND ONLY** |
| Profile safety | `GET /api/connect/profile-safety` (48446); newer `GET|POST /api/v8/safety/blocks`, `DELETE /api/v8/safety/blocks/:username`, `POST /api/v8/safety/reports` (`customer-safety.cjs`) | 48446; customer-safety.cjs:36–56 | `/api/v8/safety/*` — `v8/zen/home/safetyClient.mjs`; no caller of `/api/connect/profile-safety` | legacy profile-safety: **BACKEND ONLY** (superseded by V8 safety, which is CONNECTED) |
| Reputation | `GET /api/connect/reputation` (49465); `POST /api/connect/reputation/rebuild` (49448); `GET /api/connect/reputation-os` (49599) | as listed | `reputation/rebuild`, `reputation-os` — `App.jsx:6003-6004`; no caller of plain `/reputation` | CONNECTED (rebuild + reputation-os); plain `GET /reputation` BACKEND ONLY |
| Profile categories | `GET /api/connect/profile-categories` | 48221 | `v8/zen/home/extra/connectPrefs.jsx:3` | CONNECTED |
| Shared collections | `POST /api/connect/shared-collections` (49068); `POST /api/connect/shared-collections/:id/invite` (49340); `PATCH /api/connect/shared-collection-invites/:id/respond` (49349); `GET /api/connect/post-collections` (48687) | as listed | `post-collections` — `connectPrefs.jsx:2`; no caller of `shared-collections*` | post-collections: CONNECTED; shared-collections: **BACKEND ONLY** |
| Time capsules | `POST /api/connect/time-capsules` | 49051 | none | **BACKEND ONLY** |
| Institution community | `GET /api/connect/institution-community` (49390); `POST /api/connect/institution-verification-request` (49178) | as listed | `institution-verification-request` — `App.jsx:6031`; no caller of `institution-community` | institution-community: **BACKEND ONLY**; verification request: CONNECTED |
| Invite flows | `POST /api/connect/creator-invites` (47789), `POST /api/connect/creator-invites/redeem` (47796), `POST /api/connect/invite-loop` (49076), `.../accept` (49397), `GET|POST /api/connect/invite/:code[/join]` (48047) | as listed | `creator-invites`, `creator-invites/redeem`, `invite-loop` — `App.jsx:5068,5073,6042` | CONNECTED (except `invite-loop/accept`, BACKEND ONLY) |
| Unread counts | `GET /api/connect/notifications/unread-count` (50260); legacy `GET /api/notifications/summary/:id` (53393) | as listed | none for `unread-count` or `summary`; UI derives unread from `GET /api/connect/notifications?limit=` and `GET /api/notifications/me` (`components/howdiNotifications.js`, `HowdiNotificationCenter.jsx`, `v8/connect/MessagesV2.jsx`) | **BACKEND ONLY** |
| Creator revenue history | `GET /api/connect/creator-revenue-history` (47430); related `GET /api/connect/creator-dashboard` (47301), `GET|POST /api/connect/creator-payouts` (47437/47457), `GET /api/connect/creator-membership-analytics` (47415) | as listed | `creator-dashboard`, `creator-payouts`, `creator-membership-analytics` — `App.jsx:5205` and two more sites; no caller of `creator-revenue-history` | revenue-history: **BACKEND ONLY**; dashboard/payouts/analytics: CONNECTED (payouts are Connect-internal ledger rows; no provider) |

Nothing in this list is MISSING on the backend. The MISSING cases found are in §7 (Vibes discovery/search/communities, S2 cart mirror, two legacy Works actions).

## 7. UI paths with no backend route

Method: all `/api/...` string literals and resolved template literals in `apps/customer/src` (786 distinct normalised paths, `fe-paths.json`) were matched against every route pattern collected (exact paths, `startsWith` prefixes, regex literals and `app.*` patterns from server.js, plus the 721 modular routes). Path-only matching; method not checked. After manual review of the 29 raw misses (several were matcher false negatives such as `onboarding/{worker|vendor}/draft` and `learn/teach/courses/:code/{publish|unpublish}`, which do exist), the following are genuinely unmatched:

| UI path | UI site | Backend status |
|---|---|---|
| `GET /api/v1/vibes/search?q=` | `App.jsx:1068,1082` | no handler (only `/api/connect/search` and `/api/search` exist) |
| `GET /api/v1/vibes/discovery/{trending,learn-topics,interests,preferences}`, `PUT …/discovery/interests`, `GET …/discovery/category/:slug`, `GET …/discovery/hashtag/:tag` | `App.jsx:1046,1047,1097,1103,1123,1124` | no `/api/v1/vibes/discovery/*` handler at all |
| `GET /api/v1/vibes/recently-viewed` | `App.jsx:1108` | only `GET /api/shop/v162a/recently-viewed` exists (different product) |
| `GET /api/v1/vibes/:id/related` | `App.jsx:1114` | only `/api/connect/posts/:id/related` (48737) exists |
| `GET /api/v1/vibes/commerce/communities`, `GET …/commerce/discover/communities`, `POST …/commerce/community/:id/join`, `GET …/commerce/community/:id/leaderboard` | `App.jsx:1354,1361,1364,1371,1375` | no handler |
| `GET /api/v1/vibes/commerce/creator-inbox`, `PATCH …/creator-inbox/:id/read` | `App.jsx:1381,1385` | no handler |
| `GET/PUT/DELETE /api/shop/cart`, `/api/shop/cart/items`, `/api/shop/cart/items/:productId` (S2 account cart mirror) | `App.jsx:8099,8116`, `shopCartSync.js:54,58` | only `POST /api/shop/cart/validate` (30255) exists; S1 comment at 30150 says the cart stays client-side. The UI treats 404 as "device-only cart", so this is a silent no-op rather than an error |
| `POST /api/works/customer/bookings/:code/quote-response` and `/reschedule-response` (falls back to `/api/works/bookings/:code/...`) | `App.jsx:2394-2395` via `worksCustomerPost` | backend has `cancel|case|completion|lifecycle|pay|review|tip` for `HOWDI-WORK-*` bookings (27716–27942) but no `quote-response` / `reschedule-response` on either URL |

Everything else referenced by the customer app has at least one matching backend site (including every `/api/v8/*` module path, all `/api/connect/*` calls, `/api/learning/*`, `/api/addresses/*`, `/api/referrals/*`, `/api/notifications/*`).

## 8. Money / payment paths

The modular handlers never reach a payment provider: Works V8 and Rides use a sandbox wallet / test ledger (`howdi_v8_ledger`, `howdi_ride_ledger`) that only exists on a `*_preview` database; Learn V8 enrolments on paid courses answer 503 `PAYMENT_PROVIDER_REQUIRED` (wallet is `null` in `v8-customer-support.cjs`); Boost/Subscriptions report `payments.available:false`; Organisation/School bills and fees are tenant records only; `/api/v8/hpay/**` is always 503.

Live or provider-shaped paths that remain in the legacy chain (flagged — not closed by the S3 gate because they are not under `/api/orders` or the Vibes checkout paths):

| Path | server.js | Gate | Assessment |
|---|---|---|---|
| `POST /api/learning/course-purchases/:id/razorpay-order`, `POST …/razorpay-verify`, `GET /api/learning/razorpay/status` | 39886–39940 | `howdiRazorpayConfigured()` = `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` both set (14093); learner session + ownership | **Live external payment path exists.** It is inert only because the env keys are unset; nothing else closes it. Calls `howdiRazorpayRequest` to api.razorpay.com and activates the purchase on a captured payment |
| `POST /api/learning/course-purchases/:id/provider-session`, `POST /api/payments/adapter/events`, `POST …/dev-confirm` | 39956–40100 | `howdiPaymentAdapterEnabled()` (env); `live_gateway_connected:false` | provider-adapter foundation; env-gated |
| `POST /api/learning/course-purchases` | 39819 | learner session | creates a purchase row (no money moves until a provider path above runs) |
| `POST /api/wallet/credit`, `/debit`, `/transactions`, `POST /api/payments` (saved methods) | 51296, 52461, 52510, 53491 | `k5eRequireSelf` | internal `user_wallets` ledger, no provider; any signed-in user can credit their own wallet (`/wallet/credit` and `/wallet/transactions` take an arbitrary amount) |
| `POST /api/wallet/add-money` | 53452 | `securityBatch1.devPaymentSimulationEnabled` (NODE_ENV dev/test + `HOWDI_DEV_PAYMENT_SIMULATION=true`) | simulation only |
| `POST /api/works/customer/bookings/HOWDI-WORK-:n/pay` | 27830 | `k5eRequireSelf`, ownership | legacy works pay (HPAY wallet / LATER), internal ledger |
| `POST /api/hpay/requests`, `POST /api/hpay/accounts` | 55732–55749 | session | HPay request/account rows, internal |
| `POST /api/hpay/v164a/payment-intents`, `POST /api/works/bookings/:id/payment-intent` | 59748, 58470 | session | always 409 `SERVER_PRICING_REQUIRED` (deliberately inert) |
| `POST /api/hpay/v164b/webhooks/:provider` | 60011 | `HPAY_WEBHOOK_SECRET` env; 503 when unset | provider webhook receiver, env-gated |
| `POST /api/hpay/v164b/{payouts,chargebacks}`, `PATCH /api/hpay/v164a/escrow/:id/status`, `GET …/admin/review-queue` | 59778–59996 | admin session + MONEY policy → writes refused | inert |
| `/api/v1/vibes/commerce/{payout-request,payout-profile,settlement-dispute}` | 22592–22623 | `getVibeViewer` | creator payout *requests* (rows), admin side is MONEY-refused |
| `/api/connect/creator-payouts` | 47437–47592 | K5E session | Connect-internal payout request rows |

## 9. Findings

1. **Live payment code path is env-gated only.** `POST /api/learning/course-purchases/:id/razorpay-order|razorpay-verify` (server.js:39890–39940) will create real Razorpay orders and activate purchases as soon as `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are set. It is not covered by `v8-customer-gate.cjs` (`legacyOrderWrite` only closes `/api/orders/**`) and no test asserts it is closed (`shop-s1-catalogue.test.cjs:476,511` only check the S1 catalogue block is free of the word "razorpay").
2. **Three generations of Works, two of Learn, two of Rides-adjacent "me" endpoints.** `/api/works/*` + `/api/worker/*` (V15/16 inline), `/api/works/worker/*` (V16.1D app routes, 57949–58454) and `/api/v8/works/*` (works-v8.cjs) all implement worker profile/availability/notifications; `/api/learning/*` + `/api/teacher/*` (V19), `/api/learn/v163*` (V16.3 packs) and `/api/v8/learn/*` implement courses/enrolment/certificates. Only the V8 generation is reachable through the new Zen UI; the older ones are still live for the legacy `App.jsx`.
3. **Four overlapping `/api/notifications` centres** (51168, 51845, 52711, 53393). First-match dispatch means the handlers at 51848–51953 and 52714–52761 for `GET /:id`, `POST /`, `.../read`, `.../unread` are dead code; `DELETE /api/notifications/:id` (51952) and `PUT .../read` (53409) are the only live variants of their verbs.
4. **Explicitly dead code left in place:** `if(false && …)` at 52111, 52429, 53151, 55863; every write handler under `/api/orders/**` (32387–35259, incl. `POST /api/orders/payment-provider-event` at 35242) and under `/api/vendor/orders|returns|shipments` is unreachable because stage 1 refuses the request first; `me-v8.cjs` deletion/export/rewards handlers (117–270) are unreachable (`ME_FEATURE_DISABLED`); `me-v8.cjs` admin review routes (273–290) are never dispatched by server.js.
5. **Admin surfaces with zero tests:** `/api/admin/v8/rides/*` (9 routes), `/api/admin/v8/works/*` (4 routes), all `/api/teacher/*` (≈100 routes), and the V16.5A/V16.6 platform packs (`/api/howdi/v165a`, `/api/platform/v166*`, `/api/security/v166c`, `/api/learn/v163*`).
6. **Routes with no authentication (by design):** `GET /api/v8/legal/documents[/:slug]`, `GET /api/shop/catalogue/*`, `/api/shop/products*`, `/api/products/most-purchased`, `GET /api/health`, `GET /api/db-test` (28698, runs `SELECT NOW()`), `GET /api/howdi-build`, `POST /api/admin/login`, the five public staff login/MFA/activation routes, `POST /api/vendor/auth/register|login`, `/api/auth/*`, guest-callable `POST /api/connect/posts/:id/view` and `/profile-projects/:id/view`, `GET /api/connect/home*` and `GET /api/search` (guest-safe), `GET /api/connect/home-capabilities` (app route 57772), and the remaining `GET /api/shop/v162*` public reads. `/api/v1/vibes/*` discovery-style GETs call `getVibeViewer` but mostly tolerate a null viewer.
7. **UI calls with no backend** (§7): Vibes `search`, `discovery/*`, `recently-viewed`, `:id/related`, `commerce/communities*`, `commerce/creator-inbox*`; the S2 cart mirror (`/api/shop/cart*`, UI degrades to device cart); legacy Works `quote-response` / `reschedule-response`.
8. **Connect legacy breadth vs. UI:** of the 14 capabilities checked, ask-feed, city knowledge, learning paths, social-graph, profile-safety (legacy), shared collections, time capsules, institution community, unread-count and creator-revenue-history have handlers but no UI caller (BACKEND ONLY); none is MISSING.
9. **Org/School tenant isolation is consistent:** every tenant route takes identity only from the customer session and the Space only from `X-HOWDI-Space`, re-resolving membership per request through `resolveSpace`; organisation ids never appear in paths, bodies or responses. The Admin API v1 refuses the shared admin token (`org-admin-api-v1.cjs:123`).
10. **Rides `pay` action and Works `payouts`** write to sandbox ledgers that only exist on `*_preview` databases; the client cannot declare a successful outcome (`rides-v8.cjs:249`).
11. `GET /api/v8/works/worker/status` does not exist; the UI and tests both use `POST`. If a product spec lists it as GET, the spec is wrong, not the code.
12. The `/api/connect/*` legacy block is ≈366 sites in one if-chain between 46001 and 50785; everything a guest may read is enumerated negatively (anything not in `K5E_PRIVATE_GET_RE` is public), so adding a new private GET there without updating 9435–9444 makes it guest-readable.
