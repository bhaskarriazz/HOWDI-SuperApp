# HOWDI API and Database Register (handover, evidence-based)

Worktree: `/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int`, HEAD `824764f`. Read-only evidence pass. No product code was changed. Companion machine-readable file: `docs/handover/HOWDI-API-ROUTES.csv` (one row per route group, 260 rows, columns `route_group,method_path_sample,file,auth_seen,tested_by`).

Architecture and entry points are in `docs/handover/HOWDI-ARCHITECTURE.md`.

## 1. How the counts were produced

**Route surface.** The backend is a raw Node `http` server, not Express. `backend/server.js:21416-21421` says so explicitly, and `backend/package.json` lists only `dotenv` and `pg`. Routes are therefore found in four shapes:

| Shape | Where | How counted |
|---|---|---|
| `app.get/post/put/patch/delete("...")` on a compatibility adapter | `backend/server.js` (adapter object `const app = {` at ~L21440; dispatcher `howdiDispatchAppRouteR2` at `server.js:21521`, called at `server.js:21813`) | `grep -rEn "app\.(get|post|put|delete|patch)\(" backend` = **186** calls, all in `server.js` |
| `pathname === "/api/..."` / `pathname.startsWith(...)` if-chains | `backend/server.js` (about 1,100 literal lines) | Python scan of every `"/api/..."` and `'/api/...'` literal in `backend/*.cjs`, `backend/org`, `backend/school`, `backend/scripts`, `server.js`. Lines that are comments were dropped. A literal was kept when its line had a route-context token (`pathname`, `p ===`, `startsWith`, `match(`, `route`, `ROUTES`, `=>`, or a method array). Method taken from the same line, else from up to 6 lines above (`method === "X"`). |
| Table-driven routers with a `BASE` prefix | `backend/school/school-routes-v8.cjs` (`BASE = '/api/v8/school'`, `ROUTES` array of 62 `['METHOD','/path',...]` tuples); `backend/org/org-routes-v8.cjs` (`hrGet/hrPost/stGet/stPost/psGet/psPost` maps, 54 keys); `backend/org/org-admin-api-v1.cjs` (`BASE = '/api/admin/v1/org'`, 5 matches) | Parsed directly from those files and merged into the scan |

**Totals.** After merging all sources and normalising `([^/]+)` to `:id`, the union is **1,143 unique method + path pairs** in **260 route groups** (group = first three path segments for `/api/v8/*`, `/api/admin/*`, `/api/v1/*` and similar; otherwise first two). Method split: GET 573, POST 427, PUT 29, PATCH 24, DELETE 7, and 83 where no method check was visible near the literal (shown as `UNSPECIFIED` in the CSV). Treat the total as approximate: a few literals may be non-endpoint strings (for example, notification link text) and the scan does not execute the server. Verification path: start `server.js` against a `_preview` database and capture the router's own 404 behaviour per path, which is not done here (UNVERIFIED).

**Auth heuristic.** For each literal, the next 30 lines were searched for `getSessionUserFromRequest`, `getAdminSessionFromRequest`, `viewer(`, `Bearer`, `authz.`, `actorOf` and similar. The tag is `session/token-check-seen`, `admin/staff-check-seen` or `none-seen-in-30-lines`. This is a proximity heuristic and not a per-route proof. Where a whole router enforces auth at its entry point, that is stated instead (see section 3).

**Tested.** A group is marked `tested = yes` only if a file under `backend/tests/` or `apps/customer/tests/` contains the exact group prefix string (regex `prefix` followed by `/`, quote, `?`, space, `:`, `)` or end of line). The CSV `tested_by` column lists every such file. This shows that a test mentions the prefix. It does not show that each route is exercised, and it is UNVERIFIED for coverage of each individual method and path.

**Result:** 177 groups have at least one referencing test file and 83 have none (these are the `tested = no` rows in section 4 and the CSV).

## 2. Authentication model, as seen in code

- **Customer session.** Bearer token in `Authorization` header. `getSessionUserFromRequest` at `backend/server.js:9384`. Tokens stored as SHA-256 (`backend/security-sr04.cjs:231`, `hashSessionToken`). Storage mode from `HOWDI_SESSION_TOKEN_MODE` (`compat` default, `hash_only`), `backend/security-sr04.cjs:224-226`. Session length `USER_SESSION_HOURS`, default 720 (`backend/server.js:9283`).
- **Logout.** `POST /api/auth/logout` revokes the current token row (`backend/server.js:33599-33620`); 401 if no bearer. `POST /api/auth/logout-all-devices` (`server.js:33626`) resolves the caller through `k5eRequireSelf(req,res)`, so the user comes from the session and not the body.
- **OTP-4 sign-in.** `POST /api/auth/otp/request` (`server.js:33937`) and `POST /api/auth/otp/verify` (`server.js:33996`). Code length 4, TTL 3 minutes, 3 attempts per code, 60 s request cooldown, 5 requests per hour and 10 per day per phone (`backend/security-sr04.cjs:22-34`). Verify is throttled per phone and per client address (`server.js:88` `sr02ThrottleGate`, used from the verify handler at `server.js:~34010`). HMAC key from `HOWDI_OTP_SECRET`, which must be at least 32 characters with 10 distinct characters (`security-sr04.cjs:53-56`).
- **OTP delivery.** No SMS or WhatsApp provider is connected. Mode `none` is the default and the only mode allowed in production. `test-file` writes to `backend/.dev-otp-log.jsonl` only when `NODE_ENV` is `test` or `development` and `HOWDI_OTP_DELIVERY=test-file` (`backend/otp-delivery.cjs:2-6, 24-33`).
- **Admin.** Staff token in header `x-howdi-admin-token` (`server.js:9823`). Lifetime `ADMIN_SESSION_HOURS`, default 12, clamped 1-168 (`server.js:9810`). Route policy is default-deny: anything unclassified is refused (`backend/admin-route-policy.cjs` header lines 1-8 and `RULES`). `/api/admin/login` is self-authenticating and checked against `ADMIN_USERNAME` and `ADMIN_PASSWORD` (`backend/security-batch1.cjs:20-21`, call at `server.js:28935`). Staff routes under `/api/admin/staff` and `/api/admin/authz` handle their own auth (`admin-route-policy.cjs` RULES line 2; `backend/admin-staff.cjs` `PUBLIC` set).
- **Org and school routers.** School requires a signed-in viewer and returns 401 `SIGN_IN_REQUIRED` (`backend/school/school-routes-v8.cjs`, `viewer(req)` near line 121). Org customer routes call `viewer(req)` at `backend/org/org-routes-v8.cjs:91`. Org admin v1 calls `getAdminSession(req)` at `backend/org/org-admin-api-v1.cjs:122`. Both return 503 `ORG_NOT_READY` until `HOWDI_ORG_DATABASE_URL` is set and the schema is ready.

## 3. Database layers

| Layer | Connection | Schema source | Count |
|---|---|---|---|
| Main application DB | `DATABASE_URL` (`backend/server.js:117-119`) | Tables created at start-up with `CREATE TABLE IF NOT EXISTS` inside `server.js` and backend modules, no migration runner | **977 distinct lowercase table names** in `CREATE TABLE` statements across `server.js`, `backend/*.cjs`, `backend/org`, `backend/school` and `backend/scripts` (885 in `server.js` alone). 1,062 occurrences. Grep count only. UNVERIFIED that every name is created at runtime, since some sit in comments or dead branches. |
| Organisation OS DB | `HOWDI_ORG_DATABASE_URL` (runtime, restricted role, `backend/server.js:21709`), `MIGRATION_DATABASE_URL` (migrations only, `backend/scripts/migrate.cjs:50-56`) | `backend/migrations/NNNN_*.up.sql` + `.down.sql`, applied by `backend/scripts/migrate.cjs` | **114 `CREATE TABLE`** statements in 27 migration pairs, all in schema `howdi_org` (114 distinct names). Listed in section 5. |

The migration runner refuses any database whose name does not end in `_preview` (`migrate.cjs:50-56`). The runner's header comment still says the schema has "six Organisation OS tables" (`migrate.cjs` header, referring to 0001). That comment is stale: the migrations now create 114 tables.

There is **no overlap** between the 114 migration table names and the inline table names (0 names in both sets, by the grep above). The two layers are separate.

`backend/migrations/bootstrap/org-roles-and-schema.sql` creates the `howdi_org` schema and roles (`CREATE SCHEMA IF NOT EXISTS howdi_org AUTHORIZATION howdi_org_owner`, line 36). It contains no `CREATE TABLE`.

## 4. Route groups (generated from the scan; one row per group, same as the CSV)

Sorted by number of unique method+path pairs. `Tested = yes` means at least one test file references the prefix. The full list of test files per group is in the CSV.

| Route group | Routes (unique method+path) | Methods | Sample | Primary file | Auth seen (heuristic) | Tested |
|---|---:|---|---|---|---|---|
| `/api/v1/vibes` | 154 | DELETE:2 GET:81 PATCH:9 POST:61 UNSPECIFIED:1 | `POST /api/v1/vibes` | `server.js` | session/token-check-seen x133; none-seen-in-30-lines x13; admin/staff-check-seen x8 | yes (17 files) |
| `/api/admin/learn-earn` | 93 | GET:60 POST:26 UNSPECIFIED:7 | `GET /api/admin/learn-earn/access-health` | `server.js` | admin/staff-check-seen x109; none-seen-in-30-lines x72; session/token-check-seen x4 | yes (3 files) |
| `/api/v8/school` | 62 | GET:28 POST:34 | `GET /api/v8/school/admissions` | `backend/school/school-routes-v8.cjs` | session-required (table-level, see file) x62 | yes (13 files) |
| `/api/v8/org` | 61 | GET:25 POST:31 UNSPECIFIED:5 | `UNSPECIFIED /api/v8/org` | `backend/org/org-routes-v8.cjs (+1 more file(s))` | session-required (table-level, see file) x54; none-seen-in-30-lines x6; session/token-check-seen x3 | yes (23 files) |
| `/api/teacher` | 39 | GET:23 POST:14 PUT:1 UNSPECIFIED:1 | `GET /api/teacher/ai-studio` | `server.js` | session/token-check-seen x76 | no |
| `/api/platform` | 29 | GET:20 PATCH:1 POST:8 | `GET /api/platform/v166a/integration-diagnostics` | `server.js` | none-seen-in-30-lines x28; session/token-check-seen x1 | yes (1 files) |
| `/api/learning` | 27 | GET:19 POST:8 | `GET /api/learning/access-health` | `server.js` | session/token-check-seen x39; admin/staff-check-seen x2; none-seen-in-30-lines x1 | yes (21 files) |
| `/api/admin/hpay` | 26 | GET:17 POST:8 PUT:1 | `GET /api/admin/hpay/accounts` | `server.js` | none-seen-in-30-lines x49; admin/staff-check-seen x1 | yes (3 files) |
| `/api/v8/works` | 21 | GET:9 POST:7 PUT:1 UNSPECIFIED:4 | `UNSPECIFIED /api/v8/works` | `works-v8.cjs (+2 more file(s))` | none-seen-in-30-lines x19; session/token-check-seen x5; admin/staff-check-seen x1 | yes (8 files) |
| `/api/v8/me` | 20 | DELETE:1 GET:4 POST:6 UNSPECIFIED:9 | `UNSPECIFIED /api/v8/me/active-day` | `me-v8.cjs (+3 more file(s))` | none-seen-in-30-lines x16; session/token-check-seen x5; admin/staff-check-seen x1 | yes (7 files) |
| `/api/admin/commercial` | 14 | GET:10 POST:4 | `GET /api/admin/commercial/billing/health` | `server.js` | none-seen-in-30-lines x26; session/token-check-seen x2 | yes (1 files) |
| `/api/admin/works` | 14 | GET:9 POST:5 | `GET /api/admin/works/applications` | `server.js` | none-seen-in-30-lines x13; session/token-check-seen x1 | yes (1 files) |
| `/api/admin/logistics` | 13 | GET:10 POST:3 | `POST /api/admin/logistics/backfill` | `server.js` | none-seen-in-30-lines x15 | no |
| `/api/v8/learn` | 12 | GET:8 POST:3 UNSPECIFIED:1 | `GET /api/v8/learn/certificates` | `learn-teach-v8.cjs (+1 more file(s))` | none-seen-in-30-lines x13 | yes (15 files) |
| `/api/shop/v162d` | 11 | DELETE:1 GET:4 POST:5 PUT:1 | `GET /api/shop/v162d/admin/queues` | `server.js` | none-seen-in-30-lines x12 | yes (7 files) |
| `/api/admin/v165c` | 10 | GET:3 PATCH:1 POST:4 PUT:2 | `GET /api/admin/v165c/audit` | `server.js` | none-seen-in-30-lines x10 | yes (1 files) |
| `/api/hpay/v164a` | 10 | GET:5 PATCH:1 POST:4 | `GET /api/hpay/v164a/admin/review-queue` | `server.js` | none-seen-in-30-lines x7; admin/staff-check-seen x4 | yes (4 files) |
| `/api/hpay/v164b` | 10 | GET:2 POST:8 | `GET /api/hpay/v164b/capabilities` | `server.js` | none-seen-in-30-lines x8; admin/staff-check-seen x4 | yes (6 files) |
| `/api/learn/v163b` | 10 | GET:2 PATCH:1 POST:6 PUT:1 | `PUT /api/learn/v163b/teacher/assignments/:assignmentId/grade/:studentUserId` | `server.js` | none-seen-in-30-lines x10 | yes (1 files) |
| `/api/learn/v163c` | 10 | GET:3 POST:6 PUT:1 | `POST /api/learn/v163c/batches` | `server.js` | none-seen-in-30-lines x10 | yes (1 files) |
| `/api/my-howdi` | 10 | GET:6 POST:3 PUT:1 | `GET /api/my-howdi/roles` | `server.js` | none-seen-in-30-lines x8; session/token-check-seen x2 | yes (1 files) |
| `/api/security` | 10 | GET:6 POST:4 | `POST /api/security/activity` | `server.js` | none-seen-in-30-lines x10 | no |
| `/api/admin/v8` | 9 | GET:4 POST:1 UNSPECIFIED:4 | `UNSPECIFIED /api/admin/v8/reviews` | `rides-v8.cjs (+4 more file(s))` | session/token-check-seen x5; none-seen-in-30-lines x5; admin/staff-check-seen x1 | yes (6 files) |
| `/api/howdi/v165a` | 9 | DELETE:1 GET:4 POST:3 PUT:1 | `POST /api/howdi/v165a/activity` | `server.js` | none-seen-in-30-lines x10 | no |
| `/api/learn/v163a` | 9 | GET:4 POST:4 PUT:1 | `POST /api/learn/v163a/assignments` | `server.js` | none-seen-in-30-lines x9 | yes (1 files) |
| `/api/shop/v162a` | 9 | DELETE:1 GET:5 POST:3 | `GET /api/shop/v162a/capabilities` | `server.js` | none-seen-in-30-lines x9 | yes (2 files) |
| `/api/shop/v162b` | 9 | GET:2 PATCH:2 POST:5 | `GET /api/shop/v162b/capabilities` | `server.js` | none-seen-in-30-lines x9 | yes (5 files) |
| `/api/v8/rides` | 9 | GET:5 POST:2 PUT:1 UNSPECIFIED:1 | `GET /api/v8/rides` | `rides-v8.cjs` | none-seen-in-30-lines x8; admin/staff-check-seen x2 | yes (8 files) |
| `/api/works/bookings` | 9 | GET:1 POST:7 UNSPECIFIED:1 | `POST /api/works/bookings` | `server.js` | session/token-check-seen x6; none-seen-in-30-lines x4 | yes (3 files) |
| `/api/works/worker` | 9 | GET:6 PATCH:1 POST:1 PUT:1 | `GET /api/works/worker/:workerId/packages` | `server.js` | none-seen-in-30-lines x8; session/token-check-seen x1 | no |
| `/api/admin/settlements` | 8 | GET:5 POST:1 PUT:1 UNSPECIFIED:1 | `GET /api/admin/settlements` | `server.js` | none-seen-in-30-lines x18 | yes (1 files) |
| `/api/worker/works` | 8 | GET:6 PATCH:1 PUT:1 | `GET /api/worker/works/availability` | `server.js` | none-seen-in-30-lines x8 | yes (7 files) |
| `/api/works/customer` | 8 | GET:6 PATCH:1 POST:1 | `GET /api/works/customer/api-version` | `server.js` | none-seen-in-30-lines x6; session/token-check-seen x4 | yes (11 files) |
| `/api/shop/v162c` | 7 | GET:4 POST:2 PUT:1 | `GET /api/shop/v162c/capabilities` | `server.js` | none-seen-in-30-lines x5; admin/staff-check-seen x2 | yes (3 files) |
| `/api/v8/studio` | 7 | UNSPECIFIED:7 | `UNSPECIFIED /api/v8/studio` | `studio-v8.cjs` | none-seen-in-30-lines x6; session/token-check-seen x2 | yes (1 files) |
| `/api/wallet` | 7 | GET:2 POST:5 | `POST /api/wallet/add-money` | `server.js` | none-seen-in-30-lines x7 | yes (6 files) |
| `/api/auth/signup` | 6 | GET:5 UNSPECIFIED:1 | `UNSPECIFIED /api/auth/signup` | `signup-flow.cjs (+1 more file(s))` | none-seen-in-30-lines x6 | yes (2 files) |
| `/api/v8/spark` | 6 | GET:3 POST:2 UNSPECIFIED:1 | `UNSPECIFIED /api/v8/spark` | `spark-gateway.cjs` | none-seen-in-30-lines x5; session/token-check-seen x2 | yes (5 files) |
| `/api/admin/payout-batches` | 5 | GET:4 POST:1 | `GET /api/admin/payout-batches` | `server.js` | none-seen-in-30-lines x10 | yes (1 files) |
| `/api/admin/staff` | 5 | UNSPECIFIED:5 | `UNSPECIFIED /api/admin/staff` | `admin-staff.cjs` | admin/staff-check-seen x5; none-seen-in-30-lines x1; session/token-check-seen x1 | yes (13 files) |
| `/api/admin/v1/org` | 5 | GET:4 POST:1 | `GET /api/admin/v1/org/applications` | `backend/org/org-admin-api-v1.cjs` | admin-session-required (table-level, see file) x5 | yes (9 files) |
| `/api/memberships` | 5 | GET:2 POST:3 | `POST /api/memberships/cancel` | `server.js` | none-seen-in-30-lines x5 | yes (1 files) |
| `/api/referrals` | 5 | GET:2 POST:3 | `POST /api/referrals/invite` | `server.js` | none-seen-in-30-lines x5 | yes (3 files) |
| `/api/admin/authz` | 4 | UNSPECIFIED:4 | `UNSPECIFIED /api/admin/authz` | `admin-staff.cjs` | admin/staff-check-seen x4; session/token-check-seen x1 | yes (8 files) |
| `/api/admin/connect` | 4 | GET:1 POST:3 | `GET /api/admin/connect/home/config` | `server.js` | admin/staff-check-seen x4 | yes (2 files) |
| `/api/admin/smartview` | 4 | UNSPECIFIED:4 | `UNSPECIFIED /api/admin/smartview` | `admin-services.cjs` | none-seen-in-30-lines x4 | yes (3 files) |
| `/api/catalog` | 4 | GET:4 | `GET /api/catalog/categories` | `server.js` | none-seen-in-30-lines x5 | no |
| `/api/connect/articles` | 4 | GET:3 POST:1 | `GET /api/connect/articles` | `server.js` | session/token-check-seen x4 | yes (4 files) |
| `/api/connect/knowledge` | 4 | GET:1 POST:3 | `POST /api/connect/knowledge/domain-follow` | `server.js` | session/token-check-seen x4 | yes (1 files) |
| `/api/membership` | 4 | GET:1 POST:3 | `POST /api/membership/auto-renew` | `server.js` | none-seen-in-30-lines x4 | yes (1 files) |
| `/api/orders` | 4 | GET:1 POST:3 | `POST /api/orders` | `server.js` | none-seen-in-30-lines x3; admin/staff-check-seen x1 | yes (21 files) |
| `/api/profile` | 4 | GET:2 PUT:2 | `GET /api/profile/me` | `server.js` | session/token-check-seen x4 | yes (21 files) |
| `/api/rewards` | 4 | GET:2 POST:2 | `POST /api/rewards/earn` | `server.js` | none-seen-in-30-lines x5 | yes (3 files) |
| `/api/addresses` | 3 | GET:1 POST:1 PUT:1 | `POST /api/addresses` | `server.js` | none-seen-in-30-lines x3 | yes (7 files) |
| `/api/admin/vendors` | 3 | GET:2 POST:1 | `GET /api/admin/vendors` | `server.js` | none-seen-in-30-lines x3 | yes (1 files) |
| `/api/connect/spaces` | 3 | GET:3 | `GET /api/connect/spaces/bookmarked` | `server.js` | none-seen-in-30-lines x3 | yes (8 files) |
| `/api/gifts` | 3 | GET:1 POST:2 | `POST /api/gifts/issue` | `server.js` | none-seen-in-30-lines x3 | yes (3 files) |
| `/api/health` | 3 | GET:3 | `GET /api/health` | `server.js` | none-seen-in-30-lines x3 | yes (52 files) |
| `/api/messages` | 3 | GET:1 POST:1 PUT:1 | `POST /api/messages` | `server.js` | none-seen-in-30-lines x4 | no |
| `/api/notifications` | 3 | POST:2 PUT:1 | `POST /api/notifications` | `server.js` | none-seen-in-30-lines x5 | yes (8 files) |
| `/api/payments` | 3 | GET:1 POST:2 | `POST /api/payments` | `server.js` | none-seen-in-30-lines x3 | yes (4 files) |
| `/api/shop/cart` | 3 | GET:1 POST:2 | `GET /api/shop/cart` | `server.js` | none-seen-in-30-lines x3 | yes (9 files) |
| `/api/support` | 3 | GET:2 POST:1 | `GET /api/support/categories` | `server.js` | none-seen-in-30-lines x6 | no |
| `/api/v8/boost` | 3 | UNSPECIFIED:3 | `UNSPECIFIED /api/v8/boost` | `customer-bridge.cjs` | none-seen-in-30-lines x3; session/token-check-seen x2 | yes (1 files) |
| `/api/worker/connect` | 3 | GET:2 POST:1 | `GET /api/worker/connect/feed` | `server.js` | none-seen-in-30-lines x3 | yes (5 files) |
| `/api/admin/categories` | 2 | GET:1 POST:1 | `GET /api/admin/categories` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/admin/delivery-rates` | 2 | GET:1 POST:1 | `GET /api/admin/delivery-rates` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/admin/moderation` | 2 | UNSPECIFIED:2 | `UNSPECIFIED /api/admin/moderation/reports` | `admin-moderation.cjs` | none-seen-in-30-lines x2 | yes (1 files) |
| `/api/admin/payments` | 2 | GET:2 | `GET /api/admin/payments/hpay-trace` | `server.js` | none-seen-in-30-lines x4 | yes (1 files) |
| `/api/admin/products` | 2 | GET:1 POST:1 | `GET /api/admin/products` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/admin/subcategories` | 2 | GET:1 POST:1 | `GET /api/admin/subcategories` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/admin/subscriptions` | 2 | UNSPECIFIED:2 | `UNSPECIFIED /api/admin/subscriptions` | `admin-services.cjs` | admin/staff-check-seen x2 | yes (2 files) |
| `/api/admin/warehouses` | 2 | GET:1 POST:1 | `GET /api/admin/warehouses` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/auth/otp` | 2 | POST:2 | `POST /api/auth/otp/request` | `server.js` | none-seen-in-30-lines x2 | yes (5 files) |
| `/api/connect/calls` | 2 | GET:1 POST:1 | `POST /api/connect/calls` | `server.js` | session/token-check-seen x2 | yes (7 files) |
| `/api/connect/conversations` | 2 | GET:1 POST:1 | `GET /api/connect/conversations` | `server.js` | session/token-check-seen x2 | yes (7 files) |
| `/api/connect/creator-invites` | 2 | POST:2 | `POST /api/connect/creator-invites` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/connect/creator-payouts` | 2 | GET:1 POST:1 | `GET /api/connect/creator-payouts` | `server.js` | none-seen-in-30-lines x2 | yes (3 files) |
| `/api/connect/groups-channels` | 2 | GET:1 POST:1 | `GET /api/connect/groups-channels` | `server.js` | session/token-check-seen x2 | yes (8 files) |
| `/api/connect/home` | 2 | UNSPECIFIED:2 | `UNSPECIFIED /api/connect/home` | `connect-home-k5a.cjs` | none-seen-in-30-lines x2 | yes (16 files) |
| `/api/connect/invite-loop` | 2 | POST:2 | `POST /api/connect/invite-loop` | `server.js` | none-seen-in-30-lines x1; session/token-check-seen x1 | yes (1 files) |
| `/api/connect/learning-partner` | 2 | PATCH:1 POST:1 | `POST /api/connect/learning-partner` | `server.js` | none-seen-in-30-lines x2 | yes (2 files) |
| `/api/connect/memberships` | 2 | POST:2 | `POST /api/connect/memberships/expiry-sweep` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/connect/notifications` | 2 | GET:2 | `GET /api/connect/notifications` | `server.js` | session/token-check-seen x2 | yes (5 files) |
| `/api/connect/office-hours` | 2 | GET:1 POST:1 | `GET /api/connect/office-hours` | `server.js` | none-seen-in-30-lines x2 | yes (2 files) |
| `/api/connect/posts` | 2 | GET:1 POST:1 | `POST /api/connect/posts` | `server.js` | session/token-check-seen x2 | yes (16 files) |
| `/api/connect/presence` | 2 | POST:2 | `POST /api/connect/presence/heartbeat` | `server.js` | session/token-check-seen x2 | no |
| `/api/connect/reputation` | 2 | GET:1 POST:1 | `GET /api/connect/reputation` | `server.js` | none-seen-in-30-lines x2 | yes (1 files) |
| `/api/connect/scheduled-announcements` | 2 | POST:2 | `POST /api/connect/scheduled-announcements` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/connect/stories` | 2 | GET:1 POST:1 | `GET /api/connect/stories` | `server.js` | session/token-check-seen x2 | yes (11 files) |
| `/api/connect/subscriptions` | 2 | GET:2 | `GET /api/connect/subscriptions/discover` | `server.js` | none-seen-in-30-lines x2 | yes (1 files) |
| `/api/feedback` | 2 | GET:1 POST:1 | `POST /api/feedback` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/onboarding` | 2 | POST:2 | `POST /api/onboarding/vendor/submit` | `server.js` | session/token-check-seen x4 | yes (2 files) |
| `/api/preferences` | 2 | GET:1 PUT:1 | `GET /api/preferences/me` | `server.js` | none-seen-in-30-lines x2 | yes (1 files) |
| `/api/privacy` | 2 | GET:1 PUT:1 | `GET /api/privacy/preferences/me` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/shop/catalogue` | 2 | GET:2 | `GET /api/shop/catalogue` | `server.js` | none-seen-in-30-lines x1; session/token-check-seen x1 | yes (7 files) |
| `/api/subscription` | 2 | GET:1 PUT:1 | `GET /api/subscription/user/me` | `server.js` | none-seen-in-30-lines x2 | yes (1 files) |
| `/api/users` | 2 | GET:2 | `GET /api/users/mention-search` | `server.js` | session/token-check-seen x4 | yes (2 files) |
| `/api/v1/vibe-creators` | 2 | GET:1 PATCH:1 | `GET /api/v1/vibe-creators/me` | `server.js` | session/token-check-seen x2 | no |
| `/api/v8/activity` | 2 | UNSPECIFIED:2 | `UNSPECIFIED /api/v8/activity/receipts` | `zen-activity-v8.cjs` | session/token-check-seen x2; none-seen-in-30-lines x2 | yes (2 files) |
| `/api/v8/safety` | 2 | UNSPECIFIED:2 | `UNSPECIFIED /api/v8/safety/blocks` | `customer-safety.cjs` | none-seen-in-30-lines x3 | yes (3 files) |
| `/api/v8/smartview` | 2 | UNSPECIFIED:2 | `UNSPECIFIED /api/v8/smartview` | `customer-bridge.cjs` | none-seen-in-30-lines x2; session/token-check-seen x1 | yes (1 files) |
| `/api/vendor/auth` | 2 | POST:2 | `POST /api/vendor/auth/login` | `server.js` | none-seen-in-30-lines x1; session/token-check-seen x1 | yes (7 files) |
| `/api/vendor/business-profile` | 2 | GET:1 PUT:1 | `GET /api/vendor/business-profile` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/delivery-preferences` | 2 | GET:1 PUT:1 | `GET /api/vendor/delivery-preferences` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/kyc` | 2 | GET:1 POST:1 | `GET /api/vendor/kyc` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/orders` | 2 | GET:2 | `GET /api/vendor/orders` | `server.js` | session/token-check-seen x2 | yes (4 files) |
| `/api/vendor/payout-setup` | 2 | GET:1 PUT:1 | `GET /api/vendor/payout-setup` | `server.js` | session/token-check-seen x2 | yes (1 files) |
| `/api/vendor/products` | 2 | GET:1 POST:1 | `GET /api/vendor/products` | `server.js` | session/token-check-seen x2 | yes (1 files) |
| `/api/vendor/shipping-profile` | 2 | GET:1 PUT:1 | `GET /api/vendor/shipping-profile` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendors` | 2 | POST:2 | `POST /api/vendors/applications` | `server.js` | session/token-check-seen x2 | no |
| `/api/worker/profile` | 2 | GET:1 PUT:1 | `GET /api/worker/profile` | `server.js` | none-seen-in-30-lines x2 | yes (3 files) |
| `/api/works/favourites` | 2 | DELETE:1 POST:1 | `DELETE /api/works/favourites/:workerId` | `server.js` | session/token-check-seen x2 | no |
| `/api/works/home` | 2 | GET:2 | `GET /api/works/home` | `server.js` | none-seen-in-30-lines x2 | yes (2 files) |
| `/api/works/notifications` | 2 | GET:1 PATCH:1 | `GET /api/works/notifications` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/works/quotes` | 2 | PATCH:1 POST:1 | `POST /api/works/quotes` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/works/recurring-plans` | 2 | PATCH:1 POST:1 | `POST /api/works/recurring-plans` | `server.js` | none-seen-in-30-lines x2 | no |
| `/api/admin` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/admin` | `security-batch1.cjs` | admin/staff-check-seen x2 | yes (36 files) |
| `/api/admin/boosts` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/admin/boosts` | `admin-services.cjs` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/admin/bulk-supply` | 1 | GET:1 | `GET /api/admin/bulk-supply` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/admin/login` | 1 | POST:1 | `POST /api/admin/login` | `security-batch1.cjs (+1 more file(s))` | admin/staff-check-seen x1; none-seen-in-30-lines x1 | yes (21 files) |
| `/api/admin/offers` | 1 | POST:1 | `POST /api/admin/offers` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/admin/orders` | 1 | GET:1 | `GET /api/admin/orders` | `server.js` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/admin/returns` | 1 | GET:1 | `GET /api/admin/returns` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/admin/shipments` | 1 | GET:1 | `GET /api/admin/shipments` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/admin/support-access` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/admin/support-access` | `admin-support-access.cjs` | none-seen-in-30-lines x2 | yes (1 files) |
| `/api/admin/users` | 1 | GET:1 | `GET /api/admin/users` | `server.js` | none-seen-in-30-lines x2 | yes (3 files) |
| `/api/applications` | 1 | GET:1 | `GET /api/applications/health` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/auth/change-password` | 1 | POST:1 | `POST /api/auth/change-password` | `server.js` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/auth/login` | 1 | POST:1 | `POST /api/auth/login` | `server.js` | none-seen-in-30-lines x1 | yes (12 files) |
| `/api/auth/logout` | 1 | POST:1 | `POST /api/auth/logout` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/auth/logout-all-devices` | 1 | POST:1 | `POST /api/auth/logout-all-devices` | `server.js` | none-seen-in-30-lines x1 | yes (4 files) |
| `/api/auth/register` | 1 | POST:1 | `POST /api/auth/register` | `server.js` | none-seen-in-30-lines x1 | yes (11 files) |
| `/api/auth/security-history` | 1 | GET:1 | `GET /api/auth/security-history/me` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/auth/sessions` | 1 | GET:1 | `GET /api/auth/sessions/me` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/communications` | 1 | GET:1 | `GET /api/communications/user/me` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/ask` | 1 | POST:1 | `POST /api/connect/ask` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/ask-feed` | 1 | GET:1 | `GET /api/connect/ask-feed` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/connect/badges` | 1 | POST:1 | `POST /api/connect/badges/sync` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/bootstrap` | 1 | GET:1 | `GET /api/connect/bootstrap` | `server.js` | session/token-check-seen x1 | yes (6 files) |
| `/api/connect/city-knowledge` | 1 | GET:1 | `GET /api/connect/city-knowledge` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/communities` | 1 | POST:1 | `POST /api/connect/communities` | `server.js` | none-seen-in-30-lines x1 | yes (5 files) |
| `/api/connect/community-intelligence` | 1 | GET:1 | `GET /api/connect/community-intelligence` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/connect-suggestions` | 1 | GET:1 | `GET /api/connect/connect-suggestions` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/connections` | 1 | GET:1 | `GET /api/connect/connections/mine` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/connect/creator-announcements` | 1 | POST:1 | `POST /api/connect/creator-announcements` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/creator-challenges` | 1 | POST:1 | `POST /api/connect/creator-challenges` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/creator-dashboard` | 1 | GET:1 | `GET /api/connect/creator-dashboard` | `server.js` | session/token-check-seen x1 | yes (3 files) |
| `/api/connect/creator-goals` | 1 | POST:1 | `POST /api/connect/creator-goals` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/creator-membership-analytics` | 1 | GET:1 | `GET /api/connect/creator-membership-analytics` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/creator-missions` | 1 | POST:1 | `POST /api/connect/creator-missions` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/creator-perks` | 1 | POST:1 | `POST /api/connect/creator-perks` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/creator-plans` | 1 | POST:1 | `POST /api/connect/creator-plans` | `server.js` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/connect/creator-polls` | 1 | POST:1 | `POST /api/connect/creator-polls` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/creator-resources` | 1 | POST:1 | `POST /api/connect/creator-resources` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/creator-revenue-history` | 1 | GET:1 | `GET /api/connect/creator-revenue-history` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/creator-tiers` | 1 | POST:1 | `POST /api/connect/creator-tiers` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/discovery` | 1 | GET:1 | `GET /api/connect/discovery` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/feed` | 1 | GET:1 | `GET /api/connect/feed` | `server.js` | none-seen-in-30-lines x1 | yes (14 files) |
| `/api/connect/follow-requests` | 1 | GET:1 | `GET /api/connect/follow-requests` | `server.js` | session/token-check-seen x1 | yes (3 files) |
| `/api/connect/gratitude` | 1 | POST:1 | `POST /api/connect/gratitude` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/growth-loop-dashboard` | 1 | GET:1 | `GET /api/connect/growth-loop-dashboard` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/highlights` | 1 | POST:1 | `POST /api/connect/highlights` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/home-capabilities` | 1 | GET:1 | `GET /api/connect/home-capabilities` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/institution-community` | 1 | GET:1 | `GET /api/connect/institution-community` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/connect/institution-verification-request` | 1 | POST:1 | `POST /api/connect/institution-verification-request` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/knowledge-dna` | 1 | GET:1 | `GET /api/connect/knowledge-dna` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/knowledge-economy` | 1 | GET:1 | `GET /api/connect/knowledge-economy/dashboard` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/knowledge-hub` | 1 | GET:1 | `GET /api/connect/knowledge-hub` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/knowledge-pulse` | 1 | GET:1 | `GET /api/connect/knowledge-pulse` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/learning-circles` | 1 | POST:1 | `POST /api/connect/learning-circles` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/learning-paths` | 1 | POST:1 | `POST /api/connect/learning-paths` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/learning-referral` | 1 | POST:1 | `POST /api/connect/learning-referral` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/live` | 1 | GET:1 | `GET /api/connect/live/costream-invites/mine` | `server.js` | none-seen-in-30-lines x1 | yes (5 files) |
| `/api/connect/live-discovery` | 1 | GET:1 | `GET /api/connect/live-discovery` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/live-replays` | 1 | GET:1 | `GET /api/connect/live-replays` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/membership-coupons` | 1 | POST:1 | `POST /api/connect/membership-coupons` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/mentor-match` | 1 | GET:1 | `GET /api/connect/mentor-match` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/mentor-profile` | 1 | POST:1 | `POST /api/connect/mentor-profile` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/mentor-request` | 1 | POST:1 | `POST /api/connect/mentor-request` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/mentor-session` | 1 | POST:1 | `POST /api/connect/mentor-session` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/multilingual-bridge` | 1 | GET:1 | `GET /api/connect/multilingual-bridge` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/network-graph` | 1 | GET:1 | `GET /api/connect/network-graph` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/opportunities` | 1 | GET:1 | `GET /api/connect/opportunities/matches` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/partner-goals` | 1 | POST:1 | `POST /api/connect/partner-goals` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/post-collections` | 1 | GET:1 | `GET /api/connect/post-collections` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/profile-categories` | 1 | GET:1 | `GET /api/connect/profile-categories` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/profile-content` | 1 | GET:1 | `GET /api/connect/profile-content` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/profile-education` | 1 | POST:1 | `POST /api/connect/profile-education` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/profile-experience` | 1 | POST:1 | `POST /api/connect/profile-experience` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/profile-featured` | 1 | POST:1 | `POST /api/connect/profile-featured` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/profile-projects` | 1 | POST:1 | `POST /api/connect/profile-projects` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/profile-recommendations` | 1 | GET:1 | `GET /api/connect/profile-recommendations` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/profile-safety` | 1 | GET:1 | `GET /api/connect/profile-safety` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/profile-skills` | 1 | POST:1 | `POST /api/connect/profile-skills` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/profile-studio` | 1 | GET:1 | `GET /api/connect/profile-studio` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/profile-verification` | 1 | POST:1 | `POST /api/connect/profile-verification` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/prompts` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/connect/prompts` | `connect-prompts.cjs` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/relationship` | 1 | POST:1 | `POST /api/connect/relationship/rebuild` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/relationship-intelligence` | 1 | GET:1 | `GET /api/connect/relationship-intelligence` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/reminders` | 1 | GET:1 | `GET /api/connect/reminders/due` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/connect/reputation-os` | 1 | GET:1 | `GET /api/connect/reputation-os` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/search` | 1 | GET:1 | `GET /api/connect/search` | `server.js` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/connect/series-automation` | 1 | POST:1 | `POST /api/connect/series-automation/run` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/series-calendar` | 1 | GET:1 | `GET /api/connect/series-calendar` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/connect/shared-collections` | 1 | POST:1 | `POST /api/connect/shared-collections` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/skill-endorsement-request` | 1 | POST:1 | `POST /api/connect/skill-endorsement-request` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/skill-passport` | 1 | POST:1 | `POST /api/connect/skill-passport` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/connect/social-graph` | 1 | GET:1 | `GET /api/connect/social-graph` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/connect/social-profile` | 1 | PATCH:1 | `PATCH /api/connect/social-profile` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/social-summary` | 1 | GET:1 | `GET /api/connect/social-summary` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/connect/space-series` | 1 | POST:1 | `POST /api/connect/space-series` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/subscription-plans` | 1 | POST:1 | `POST /api/connect/subscription-plans` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/time-capsules` | 1 | POST:1 | `POST /api/connect/time-capsules` | `server.js` | session/token-check-seen x1 | no |
| `/api/connect/topics` | 1 | POST:1 | `POST /api/connect/topics/follow` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/connect/trust-moderation` | 1 | POST:1 | `POST /api/connect/trust-moderation/report` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/connect/weekly-contribution` | 1 | POST:1 | `POST /api/connect/weekly-contribution/sync` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/db-test` | 1 | GET:1 | `GET /api/db-test` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/documents` | 1 | GET:1 | `GET /api/documents/me` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/howdi-build` | 1 | GET:1 | `GET /api/howdi-build` | `server.js` | admin/staff-check-seen x1 | no |
| `/api/hpay` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/hpay` | `server.js` | none-seen-in-30-lines x2 | yes (8 files) |
| `/api/hpay/accounts` | 1 | POST:1 | `POST /api/hpay/accounts` | `server.js` | session/token-check-seen x1 | yes (1 files) |
| `/api/hpay/me` | 1 | GET:1 | `GET /api/hpay/me` | `server.js` | session/token-check-seen x2 | yes (2 files) |
| `/api/hpay/requests` | 1 | POST:1 | `POST /api/hpay/requests` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/integrations` | 1 | POST:1 | `POST /api/integrations/whatsapp/works` | `server.js` | session/token-check-seen x1 | no |
| `/api/offers` | 1 | GET:1 | `GET /api/offers` | `server.js` | session/token-check-seen x1 | no |
| `/api/products` | 1 | GET:1 | `GET /api/products/most-purchased` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/public` | 1 | GET:1 | `GET /api/public/daily-quote` | `server.js` | session/token-check-seen x1 | no |
| `/api/search` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/search` | `global-search-k5b.cjs` | session/token-check-seen x1 | yes (5 files) |
| `/api/shop/products` | 1 | GET:1 | `GET /api/shop/products` | `server.js` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/shop/wishlist` | 1 | GET:1 | `GET /api/shop/wishlist` | `server.js` | none-seen-in-30-lines x1 | yes (6 files) |
| `/api/v8/legal` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/v8/legal/documents` | `zen-activity-v8.cjs` | session/token-check-seen x2 | yes (2 files) |
| `/api/v8/sports` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/v8/sports` | `sports-v8.cjs` | session/token-check-seen x3 | yes (1 files) |
| `/api/v8/subscriptions` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/v8/subscriptions/plans` | `customer-bridge.cjs` | session/token-check-seen x1; none-seen-in-30-lines x1 | yes (1 files) |
| `/api/v8/support-access` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/v8/support-access` | `admin-support-access.cjs` | session/token-check-seen x2; none-seen-in-30-lines x1 | yes (1 files) |
| `/api/vendor/applications` | 1 | POST:1 | `POST /api/vendor/applications` | `server.js` | session/token-check-seen x1 | no |
| `/api/vendor/bulk-supply` | 1 | POST:1 | `POST /api/vendor/bulk-supply` | `server.js` | session/token-check-seen x1 | no |
| `/api/vendor/commercial-billing` | 1 | GET:1 | `GET /api/vendor/commercial-billing` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/commercial-statement` | 1 | GET:1 | `GET /api/vendor/commercial-statement` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/commercial-terms` | 1 | GET:1 | `GET /api/vendor/commercial-terms` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/me` | 1 | GET:1 | `GET /api/vendor/me` | `server.js` | session/token-check-seen x1 | no |
| `/api/vendor/payouts` | 1 | GET:1 | `GET /api/vendor/payouts` | `server.js` | session/token-check-seen x2 | no |
| `/api/vendor/product-media` | 1 | POST:1 | `POST /api/vendor/product-media` | `server.js` | session/token-check-seen x1 | no |
| `/api/vendor/shipping-serviceability` | 1 | GET:1 | `GET /api/vendor/shipping-serviceability` | `server.js` | session/token-check-seen x1 | no |
| `/api/wishlist` | 1 | POST:1 | `POST /api/wishlist` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/worker` | 1 | UNSPECIFIED:1 | `UNSPECIFIED /api/worker` | `server.js` | none-seen-in-30-lines x2 | yes (8 files) |
| `/api/worker/applications` | 1 | POST:1 | `POST /api/worker/applications` | `server.js` | session/token-check-seen x1 | yes (2 files) |
| `/api/worker/hpay` | 1 | GET:1 | `GET /api/worker/hpay/summary` | `server.js` | none-seen-in-30-lines x2 | yes (2 files) |
| `/api/worker/me` | 1 | GET:1 | `GET /api/worker/me` | `server.js` | none-seen-in-30-lines x1 | yes (3 files) |
| `/api/worker/session` | 1 | GET:1 | `GET /api/worker/session` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/works/applications` | 1 | POST:1 | `POST /api/works/applications` | `server.js` | session/token-check-seen x1 | no |
| `/api/works/completion-pack` | 1 | GET:1 | `GET /api/works/completion-pack` | `server.js` | session/token-check-seen x1 | no |
| `/api/works/db-health` | 1 | GET:1 | `GET /api/works/db-health` | `server.js` | admin/staff-check-seen x1 | yes (2 files) |
| `/api/works/final-capabilities` | 1 | GET:1 | `GET /api/works/final-capabilities` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/works/matches` | 1 | GET:1 | `GET /api/works/matches` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/works/services` | 1 | GET:1 | `GET /api/works/services` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |
| `/api/works/v166a` | 1 | GET:1 | `GET /api/works/v166a/booking-reference/:reference` | `server.js` | none-seen-in-30-lines x1 | no |
| `/api/works/whatsapp-assist` | 1 | POST:1 | `POST /api/works/whatsapp-assist` | `server.js` | none-seen-in-30-lines x1 | yes (1 files) |
| `/api/works/worker-applications` | 1 | POST:1 | `POST /api/works/worker-applications` | `server.js` | session/token-check-seen x1 | no |
| `/api/works/workers` | 1 | GET:1 | `GET /api/works/workers` | `server.js` | none-seen-in-30-lines x1 | yes (2 files) |

## 5. Organisation OS and School tables (migrations)

Each line is one migration pair. Names are shown without the `howdi_org.` prefix.

- **`0001_org_core.up.sql`** (6): `howdi_org_tenants`, `howdi_org_capabilities`, `howdi_org_role_bundles`, `howdi_org_bundle_capabilities`, `howdi_org_memberships`, `howdi_org_audit_events`
- `0002_org_rls.up.sql`: no CREATE TABLE (other DDL/RLS/seed)
- `0003_org_seed.up.sql`: no CREATE TABLE (other DDL/RLS/seed)
- **`0004_school_core.up.sql`** (17): `howdi_school_years`, `howdi_school_classes`, `howdi_school_sections`, `howdi_school_subjects`, `howdi_school_section_subjects`, `howdi_school_students`, `howdi_school_guardian_links`, `howdi_school_consents`, `howdi_school_invites`, `howdi_school_import_jobs`, `howdi_school_import_rows`, `howdi_school_attendance`, `howdi_school_homework`, `howdi_school_notices`, `howdi_school_assessments`, `howdi_school_marks`, `howdi_school_fees`
- `0005_school_rls.up.sql`: no CREATE TABLE (other DDL/RLS/seed)
- **`0006_school_admissions.up.sql`** (1): `howdi_school_admissions`
- **`0007_org_structure_hr.up.sql`** (5): `howdi_org_branches`, `howdi_org_departments`, `howdi_org_employees`, `howdi_org_leave_requests`, `howdi_org_attendance_punches`
- **`0008_org_store_ops.up.sql`** (4): `howdi_org_items`, `howdi_org_suppliers`, `howdi_org_stock_movements`, `howdi_org_reorder_levels`
- **`0009_org_pos.up.sql`** (6): `howdi_org_pos_counters`, `howdi_org_pos_assignments`, `howdi_org_pos_shifts`, `howdi_org_pos_bills`, `howdi_org_pos_bill_lines`, `howdi_org_pos_returns`
- **`0010_org_crm.up.sql`** (7): `howdi_org_crm_customers`, `howdi_org_crm_leads`, `howdi_org_crm_activities`, `howdi_org_crm_followups`, `howdi_org_crm_quotes`, `howdi_org_crm_quote_lines`, `howdi_org_crm_orders`
- **`0011_org_grocery.up.sql`** (8): `howdi_org_gro_categories`, `howdi_org_gro_item_details`, `howdi_org_gro_branch_settings`, `howdi_org_gro_slots`, `howdi_org_gro_baskets`, `howdi_org_gro_basket_lines`, `howdi_org_gro_orders`, `howdi_org_gro_order_lines`
- **`0012_org_hospitality.up.sql`** (11): `howdi_org_hot_settings`, `howdi_org_hot_room_types`, `howdi_org_hot_rooms`, `howdi_org_hot_reservations`, `howdi_org_hot_menu_items`, `howdi_org_hot_tables`, `howdi_org_hot_table_bookings`, `howdi_org_hot_orders`, `howdi_org_hot_order_lines`, `howdi_org_hot_bills`, `howdi_org_hot_bill_lines`
- **`0013_org_pharmacy.up.sql`** (2): `howdi_org_pharm_settings`, `howdi_org_pharm_products`
- **`0014_org_website.up.sql`** (4): `howdi_org_web_sites`, `howdi_org_web_pages`, `howdi_org_web_sections`, `howdi_org_web_versions`
- **`0015_org_hr_workflows.up.sql`** (12): `howdi_org_hr_requisitions`, `howdi_org_hr_candidates`, `howdi_org_hr_interviews`, `howdi_org_hr_offers`, `howdi_org_hr_onboarding`, `howdi_org_hr_shifts`, `howdi_org_hr_tasks`, `howdi_org_hr_policies`, `howdi_org_hr_policy_acks`, `howdi_org_hr_documents`, `howdi_org_hr_reviews`, `howdi_org_hr_exits`
- **`0016_org_membership_flows.up.sql`** (1): `howdi_org_join_requests`
- **`0017_org_crm_territory_targets.up.sql`** (3): `howdi_org_crm_territories`, `howdi_org_crm_territory_sellers`, `howdi_org_crm_targets`
- **`0018_org_shop_customers.up.sql`** (1): `howdi_org_gro_shoppers`
- **`0019_school_homework_reports.up.sql`** (1): `howdi_school_homework_submissions`
- **`0020_org_events_community.up.sql`** (9): `howdi_org_events`, `howdi_org_event_organisers`, `howdi_org_event_registrations`, `howdi_org_community_posts`, `howdi_org_community_poll_options`, `howdi_org_community_poll_votes`, `howdi_org_community_reports`, `howdi_org_volunteer_opportunities`, `howdi_org_volunteer_signups`
- `0021_org_grocery_delivery_address.up.sql`: no CREATE TABLE (other DDL/RLS/seed)
- `0022_org_hospitality_online_bookings.up.sql`: no CREATE TABLE (other DDL/RLS/seed)
- **`0023_org_hospitality_hours.up.sql`** (1): `howdi_org_hot_hours`
- **`0024_school_timetable_notes.up.sql`** (2): `howdi_school_timetable`, `howdi_school_notes`
- **`0025_org_event_sessions_comments.up.sql`** (3): `howdi_org_event_sessions`, `howdi_org_community_comments`, `howdi_org_community_comment_reports`
- **`0026_org_operations.up.sql`** (10): `howdi_org_settings`, `howdi_org_services`, `howdi_org_branch_hours`, `howdi_org_expense_claims`, `howdi_org_purchase_orders`, `howdi_org_purchase_order_lines`, `howdi_org_goods_receipts`, `howdi_org_gro_returns`, `howdi_org_gro_return_lines`, `howdi_org_hot_housekeeping`
- `0027_org_housekeeper_roomcharge.up.sql`: no CREATE TABLE (other DDL/RLS/seed)

## 6. Gaps and what would verify them

1. **Route count is approximate.** Verify by booting `backend/server.js` against a `_preview` database with `HOWDI_ORG_DATABASE_URL` unset and then set (org and school routes answer 503 when unset), then walking every path from the CSV and recording status codes. UNVERIFIED.
2. **Auth per route is a 30-line heuristic.** Verify per route by reading each handler, or by a black-box probe with no bearer and a bearer for a non-admin account. UNVERIFIED for most groups; the enforced-at-entry routers (school, org, admin v1 org) and the admin default-deny policy are verified above.
3. **Runtime tables.** The 977 inline names come from grep. Verify by booting against an empty `_preview` database and listing `information_schema.tables` in `public`. UNVERIFIED.
4. **Test coverage.** `tested = yes` means a prefix string appears in a test file. It does not prove method, path or auth coverage. Verify by running the test suites listed in section 7 of `HOWDI-ARCHITECTURE.md` and collecting per-route hits. UNVERIFIED.
5. **Admin route policy size.** `backend/admin-route-policy.cjs` header says "377 route sites" from "the current code". That was not reproduced here. UNVERIFIED.
