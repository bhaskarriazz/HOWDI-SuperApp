# HOWDI Architecture (handover, evidence-based)

Scope: worktree `/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad/wt-int`, HEAD `824764f` (branch state at review time). Read-only review; no product code changed. Every factual line cites a file and line or symbol that was read, or a command that was run. Items marked UNVERIFIED were not confirmed.

Companion files: `docs/handover/HOWDI-API-DATABASE-REGISTER.md` (routes, tables, test references) and `docs/handover/HOWDI-API-ROUTES.csv` (one row per route group).

## 1. Repository layout

| Path | What it is | Evidence |
|---|---|---|
| `apps/customer` | Customer web app (React 19 + Vite 8), two HTML entries | `apps/customer/package.json`; `apps/customer/vite.config.js` |
| `apps/admin` | Staff admin console (React 19 + Vite 8), single entry | `apps/admin/package.json`; `apps/admin/index.html` |
| `backend` | Node.js CommonJS API on a raw `http` server, PostgreSQL via `pg` | `backend/package.json` (deps: `dotenv`, `pg` only); `backend/server.js` |
| `backend/migrations` | Organisation OS SQL migrations (`howdi_org` schema) | `backend/migrations/*.up.sql` |
| `backend/scripts` | Migration runner and maintenance scripts | `backend/scripts/migrate.cjs`, `backend/scripts/*.cjs` |
| `docs` | Project state, specs, handover notes | `docs/CURRENT_BUILD_STATUS.md`, `docs/handover/` (untracked; this folder) |
| `App.jsx` (repo root) | A 1.8 MB file tracked in git at the root. Grep for `../App` and `/App.jsx` in `apps/` and `backend/` found only each app's own `src/App.jsx` imports. Its purpose is UNVERIFIED. | `git ls-files App.jsx`; `ls -la` |
| `.github/workflows` | `deno.yml` (runs `deno lint` and `deno test -A`) and `k5b-ui-validation.yml` (Node, Postgres 16 service) | `.github/workflows/*.yml` |

`AGENTS.md` sets the stack rule: "Do not introduce Prisma, Express, or a parallel backend architecture unless explicitly approved" and "Reuse the current HTTP/custom route architecture" (`AGENTS.md`, Stack section). It also says approved proof visuals are UI authority (`AGENTS.md`, Visual Authority Rule).

Root `package.json` declares npm workspaces `apps/customer`, `apps/worker`, `apps/vendor`, `apps/admin` (`package.json`, `workspaces`). Only `apps/admin` and `apps/customer` exist. This is a mismatch (verified by `ls apps`).

## 2. Entry points and ports

### Customer app (`apps/customer`)
- `apps/customer/index.html` loads `/src/main.jsx` (`index.html`, script tag).
- `apps/customer/src/main.jsx` renders `<App />` inside `HowdiLaunchIntro`, plus `HowdiDockV2` and `ConnectionBanner`, under `StrictMode`. It calls `applyPrefs()` before first paint. DEV-only hosts are gated by `import.meta.env.DEV`: `?zen-more=1` (Zen Home review) and `?zen-states=messaging` (messaging state sheet). Both are stripped from production builds (`apps/customer/src/main.jsx`, lines 1-25).
- `apps/customer/src/App.jsx` is the main application shell, 23,382 lines (`wc -l`).
- `apps/customer/learn-earn.html` loads `/src/learnEarn/main.jsx` (second entry, standalone Learn & Earn page; `learn-earn.html` line 11).
- Dev server port 5173 (`apps/customer/vite.config.js`, `server.port`; `package.json` script `dev`: `vite --port 5173`).
- Backend origin: `import.meta.env.VITE_API_BASE_URL`, falling back to `http://localhost:5000` (`apps/customer/src/App.jsx`, line 422; 7 uses of `VITE_API_BASE_URL` across `apps/customer/src` and `apps/admin/src` by grep).

### Admin app (`apps/admin`)
- `apps/admin/index.html` loads `/src/main.jsx`, which renders `<App />` into `#root` with `./styles.css` (`apps/admin/src/main.jsx`).
- `apps/admin/src/App.jsx` (137 lines) is state-driven. It has no router. Authentication state and staff profile are in React state (`App.jsx` lines 41-46). Screens live in `apps/admin/src/screens/` (10 files).
- `apps/admin/src/live.js` is the only API layer. It calls relative paths (`fetch(path, ...)`) with header `x-howdi-admin-token` (function `call`). The token lives in `sessionStorage` under key `howdi-admin-session-v1` (`live.js` lines 3-6).
- Gap: `apps/admin/vite.config.mjs` has no `server.proxy` and no `VITE_API_BASE_URL` use appears in `apps/admin/src`. How relative `/api/...` calls reach the backend in dev is UNVERIFIED. The port is not set in config, so Vite's default applies (UNVERIFIED default).

### Backend (`backend/server.js`)
- Raw Node `http` server. The file says so at lines 21416-21421 ("The original HOWDI backend uses Node http.createServer, not Express"). An `app.get/post` compatibility adapter sits on top (`server.js` ~21440-21521).
- `PORT = Number(process.env.PORT) || 5000` (`server.js:8280`). `HOST = "127.0.0.1"` (`server.js:8281`). `server.listen(PORT, HOST, ...)` (`server.js:58060-58061`).
- Health endpoint: `/api/health` (`server.js:28854`).
- Request dispatch order, from `http.createServer` at `server.js:~21734`: the app-adapter dispatcher (`howdiDispatchAppRouteR2`, called at `server.js:21813`), then org and school routers (`orgSafeHandle(orgV8)`, `orgAdminV1`, `schoolV8`, `server.js:21882-21884`), then the older if-chain of `pathname === ...` routes. Other modules (Zen activity, Works, Learn, Me, Sports, Studio) are mounted by `require(...).createX({ pool, ... })` near `server.js:21577-21720`.
- CORS allowlist: `HOWDI_ALLOWED_ORIGINS`, default `http://localhost:5173,http://localhost:5174` (`server.js:61519`).

## 3. Routing model (customer): legacy vs Zen V2

- **Default is Zen V2.** `const ZEN_ON = typeof window==="undefined" || !/[?&]legacy=1/.test(window.location.search);` (`apps/customer/src/App.jsx`, line 10133). Appending `?legacy=1` shows the older pillar screens. The comment at line 10132 says so.
- **One routing table.** `apps/customer/src/v8/zen/zenRoutes.js` (header lines 1-10) maps every legacy destination to a Zen screen. Exports: `routeLegacyArea`, `routeAccountTab`, `routeSearchTarget`, `routeRoleDestination`, `routeApplication` (lines 97-159), plus `ZEN_AREA_OF_APP` and `APP_AREA_OF_ZEN` maps (lines 171-172). Unit test: `apps/customer/tests/zen-routes.test.mjs`.
- **Zen areas.** Seven lazy modules in `apps/customer/src/v8/zen/ZenHost.jsx` (`MODS`, lines 6-13): `home`, `shop`, `move`, `work`, `learn`, `spark`, `roles`. Host props come from `zenHostProps(area)` in App.jsx.
- **Zen primitives.** `apps/customer/src/v8/zen/ZenKit.jsx` exports `ZenModule` (line 62, screen stack with `back`/`guard`), `ZPage`, `ZCard`, `ZBtn`, `ZField`, `ZRow`, and related components. Navigation helpers `zenPushInActive`, `zenGuardLeave`, `zenAppBack` (lines 56-60). `zenForgetStacks` clears stacks on new sign-in (line 50).
- **Navigation entry.** `openZen(area, screen, params)` is defined at `App.jsx:10187`. Signed-in users land on Zen Home (`App.jsx` lines 2714, 9572, 9735).
- **Legacy pages still in the code.** Many legacy branches are still present under `!ZEN_ON`. Example: the `HowdiVibeCore` component (`App.jsx:402`). Counting legacy-only branches was not done (UNVERIFIED).
- **Routing tests.** `apps/customer/tests/zen-routes.test.mjs` and `zen-nav-area.test.mjs`, `zen-quickstart-q01-sm01.test.mjs` (names from `ls apps/customer/tests`).

## 4. Authentication model

Full per-route detail is in the register, section 2. Summary of what the code shows:

- **Customer sign-in is OTP-4 (phone + 4-digit code).** `POST /api/auth/otp/request` (`backend/server.js:33937`) and `POST /api/auth/otp/verify` (`server.js:33996`). Constants in `backend/security-sr04.cjs` lines 22-34: `CODE_LENGTH: 4`, `TTL_MINUTES: 3`, `MAX_ATTEMPTS_PER_CODE: 3`, `REQUEST_COOLDOWN_SECONDS: 60`, `MAX_REQUESTS_PER_HOUR: 5`, `MAX_REQUESTS_PER_DAY: 10`. Codes are HMAC-SHA-256 under `HOWDI_OTP_SECRET` (min 32 characters, `security-sr04.cjs:53-56`).
- **Password sign-in** also exists: `pathname === "/api/auth/login"` (`server.js:33721`). Registration: `/api/auth/register` (`server.js:33027`). Signup verification: `backend/signup-flow.cjs` (purpose `signup`).
- **OTP delivery.** No SMS or WhatsApp provider is connected. Only `none` (default) or `test-file` (non-production only, `NODE_ENV` must be `test` or `development`, and `HOWDI_OTP_DELIVERY=test-file`) (`backend/otp-delivery.cjs`, header lines 2-6 and `deliveryMode`). Production start-up refuses test settings (`otp-delivery.cjs`, `startupCheck`, line 28).
- **Customer session.** `Authorization: Bearer <token>`. Lookup in `getSessionUserFromRequest` (`server.js:9384`). Tokens stored as SHA-256 (`security-sr04.cjs:231`). `HOWDI_SESSION_TOKEN_MODE` = `compat` (default, still writes plaintext) or `hash_only` (`security-sr04.cjs:224-226`). Lifetime `USER_SESSION_HOURS`, default 720 (`server.js:9283`).
- **Logout and logout everywhere.** `POST /api/auth/logout` revokes the current session row (`server.js:33599-33620`). `POST /api/auth/logout-all-devices` (`server.js:33626`) takes the user from the session (`k5eRequireSelf`) and keeps one token (`keepSessionToken`).
- **Admin sign-in.** `/api/admin/login` checks `ADMIN_USERNAME` and `ADMIN_PASSWORD` through `securityBatch1.checkAdminCredentials` (`backend/security-batch1.cjs:20-21`; `server.js:28913-28935`). Staff accounts use `backend/admin-staff.cjs` (`/api/admin/staff/*`, including MFA routes). Staff session token in header `x-howdi-admin-token` (`server.js:9823`), lifetime `ADMIN_SESSION_HOURS` default 12, clamped 1-168 (`server.js:9810`).
- **Admin route policy is default-deny.** `backend/admin-route-policy.cjs` classifies each path as `self`, `money`, `action` or `unclassified`, and refuses `unclassified` (header lines 1-8). Gate for app-adapter admin routes: `requiresAdminSessionForAppRouteR2` (`server.js:9868-9876`).
- **Org and school.** School returns 401 `SIGN_IN_REQUIRED` without a viewer (`backend/school/school-routes-v8.cjs`, around line 121). Org member routes use `viewer(req)` (`backend/org/org-routes-v8.cjs:91`). Org admin v1 uses `getAdminSession(req)` (`backend/org/org-admin-api-v1.cjs:122`). All return 503 `ORG_NOT_READY` until the org database is configured and migrated.
- **Client-side identity rule.** `AGENTS.md` (Authentication and security) says browser-supplied user IDs must not be trusted when the session identifies the user. Whether every route follows this is UNVERIFIED beyond the heuristic in the register.

## 5. Data layer

| Layer | Connection and code | Schema management |
|---|---|---|
| Main application database | `new Pool({ connectionString: process.env.DATABASE_URL })`, `backend/server.js:117-119` | No migration runner. Tables are created at start-up by `CREATE TABLE IF NOT EXISTS` in `server.js` and in backend modules (`ensureSchema` functions, for example `meV8.ensureSchema()` near `server.js:21699`). Grep finds 977 distinct lowercase table names. UNVERIFIED that all are created at runtime. |
| Organisation OS database | Runtime: `HOWDI_ORG_DATABASE_URL` creates a separate pool for a restricted login role (`server.js:21709`). Unset means org routes answer 503. | `backend/migrations/0001_*` to `0027_*` (27 up and down pairs), applied by `backend/scripts/migrate.cjs`. The runner needs `MIGRATION_DATABASE_URL`, refuses non-`_preview` database names (`migrate.cjs:50-56`), records SHA-256 of up and down files, and checks schema owner `howdi_org_owner` (`migrate.cjs:29`, `:67`). Schema `howdi_org` is created by `migrations/bootstrap/org-roles-and-schema.sql:36`. |
| Preview sandboxes | `HOWDI_PREVIEW_SANDBOX=1` on a `*_preview` database enables preview routes (`server.js:21623`). Rides preview: `HOWDI_RIDES_PREVIEW=1` (`server.js:21588-21625`). Works preview: `HOWDI_WORKS_PREVIEW=1` (`server.js:21633-21654`). Customer v8 preview: `HOWDI_V8_CUSTOMER_PREVIEW` (`server.js:21694`). | Preview gates require `NODE_ENV !== production` and a `_preview` database name. |

Counts (grep, see register section 3): 114 `CREATE TABLE` statements in migrations (all in `howdi_org`, no overlap with inline names); 977 distinct inline table names in backend code. The count of inline tables is the largest open question for a schema inventory. Verify by starting against an empty `_preview` database and listing `information_schema.tables` (UNVERIFIED).

## 6. External providers and environment flags

| Provider or area | Evidence in code | Env flags (default) |
|---|---|---|
| OpenAI | `https` request to `api.openai.com` (`backend/server.js:31`); missing key throws `OPENAI_API_KEY is not configured` (`server.js:23`) | `OPENAI_API_KEY` (none), `OPENAI_MODEL` (`gpt-5.6-luna`, `server.js:7`) |
| Razorpay | `https.request` to `api.razorpay.com`, path prefix `/v1` (`server.js:14229`) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_MODE` (default `test`, `server.js:40130`) |
| Generic payment adapter | `HOWDI_PAYMENT_PROVIDER`, `HOWDI_PAYMENT_ADAPTER_SECRET` (`server.js:14246-14270`) | `HOWDI_PAYMENT_METHODS` (`COD,UPI,CARD,SAVED`, `server.js:20284`), `HOWDI_PAYMENT_HOLD_MINUTES` (30), `HOWDI_PAYMENT_MAX_ATTEMPTS` (3) (`server.js:20281-20282`) |
| Shiprocket (logistics) | `fetch` to `https://apiv2.shiprocket.in/v1/external/...` (`server.js:31171`, `31181`); webhook `/api/webhooks/shiprocket` (`server.js:57863`) | `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN` (open in dev if unset, `server.js:30924`), `SHIPROCKET_TRACKING_POLL_ENABLED` (off), `SHIPROCKET_TRACKING_POLL_MINUTES` (30) |
| WhatsApp webhook | Secret check at `server.js:56602` | `WHATSAPP_WEBHOOK_SECRET` (none) |
| HPay webhook | Secret read at `server.js:60343` | `HPAY_WEBHOOK_SECRET` (none) |
| OTP SMS or WhatsApp | Not connected (`backend/otp-delivery.cjs`) | `HOWDI_OTP_DELIVERY`, `HOWDI_DEV_OTP_LOG`, `HOWDI_OTP_SECRET`, `HOWDI_OTP_GLOBAL_MODE` (`pause`) |
| Trusted proxies | Client address handling (SR-03) | `HOWDI_TRUSTED_PROXIES` (`server.js:83`) |
| Crypto peppers | Hashing of KYC and bank identifiers | `KYC_HASH_PEPPER` (`server.js:29503`), `BANK_HASH_PEPPER` (`server.js:29545`), `HOWDI_CONNECT_REF_SECRET` (`server.js:9446-9449`) |
| Runtime basics | Port, session and admin lifetimes, logging | `PORT` (5000), `HOST` fixed `127.0.0.1`, `NODE_ENV`, `USER_SESSION_HOURS` (720), `ADMIN_SESSION_HOURS` (12), `HOWDI_SLOW_QUERY_MS`, `HOWDI_UPLOAD_MAX_BYTES` |
| Public URL | `HOWDI_PUBLIC_API_URL` or `PUBLIC_API_URL` (`server.js:13951`) | none |

Frontend-only env: `VITE_API_BASE_URL` (default `http://localhost:5000`), `VITE_HOWDI_CHECKOUT_OPEN`, `VITE_HOWDI_WHATSAPP_NUMBER`, `VITE_ZEN_PROBE` (`apps/customer/src`).

Distinct `process.env` names read by backend code: 41 (grep over `server.js`, `backend/*.cjs`, `backend/org`, `backend/school`, `backend/scripts`). Startup refuses to run in production with missing security settings in some modules (for example `sr05.otpSecretStartupCheck`, `server.js:79`). Exact list of refusal conditions is UNVERIFIED.

Provider calls are guarded where code was read: OpenAI refuses to call without a key (`server.js:23`); Razorpay checks `howdiRazorpayConfigured()` before use (`server.js:14221-14225`). Whether every external call is guarded this way is UNVERIFIED.

## 7. Test harnesses

Backend tests: `backend/tests/` contains 37 top-level test files and 54 directories (`ls` in the folder). Two runners are declared in `backend/package.json` scripts: `test:s3-gate` (`node tests/s3-closure-gate.cjs`) and `test:org` (`node tests/org-pg/run.cjs`).

- **PostgreSQL-backed suites.** Most `*-pg/` directories need a live database URL. Example: `backend/tests/otp4-pg/run.cjs` requires `OTP4_PG_URL` and boots two real `server.js` instances on a fresh disposable database (`run.cjs` header). The org suite `backend/tests/org-pg/run.cjs` runs `01-*` to `NN-*.test.cjs` files in order via `node --test` and needs `ORG_TEST_APP_URL`, `ORG_TEST_MIGRATOR_URL` (`run.cjs` header).
- **Unit-style suites** use `node:test` (70 files under `backend/tests` and 26 under `apps/customer/tests`, by grep for `node:test`) and plain `node` scripts.
- **Browser-driven suites** `*.browser.mjs` and `*-ui-pg/` use `playwright-core` (5 test files reference `playwright` by grep). `playwright-core` is not declared in any `package.json` in the repo. Where it is installed is UNVERIFIED.

Customer tests: `apps/customer/tests/` has 53 top-level `.mjs`, `.cjs` or `.js` files and 3 subdirectories (`auth-v2`, `lib`, `zen`). Helpers: `apps/customer/tests/lib/load-jsx.mjs` and `mini-dom.mjs`. The `apps/customer/src` directory also holds `*.test.mjs` files (`globalSearchK5B.test.mjs`, `globalSearchK5BRoutes.test.mjs`, `globalSearchK5BUi.test.mjs`).

Admin tests: `apps/admin/tests/` is empty (`ls`).

CI: `.github/workflows/k5b-ui-validation.yml` runs `node --test apps/customer/src/globalSearchK5B.test.mjs` and `npm run build --prefix apps/customer`, on push to branch `codex/k5b-global-search` only. `.github/workflows/deno.yml` runs `deno lint` and `deno test -A` on `main`. The repository is Node and not Deno, so this workflow probably has no tests to run (UNVERIFIED that it passes).

Root `package.json` `test` script is `echo "Error: no test specified" && exit 1` (no root test runner).

## 8. Build tooling

- Customer: React 19.2.8, React DOM 19.2.8, Vite 8.2.2, `@vitejs/plugin-react` 6.1.0, `jsqr` 1.4.0, `qrcode` 1.5.4 (`apps/customer/package.json`). Scripts: `dev` (`vite --port 5173`), `build` (`vite build`), `preview` (`vite preview --port 5173`). Build is multi-page: `index.html` and `learn-earn.html` (`vite.config.js`, `rollupOptions.input`).
- Admin: React 19.2.8, Vite 8.2.2, `@vitejs/plugin-react` 6.1.0 (`apps/admin/package.json`). Scripts: `build`, `dev`. `base: "./"`, output `dist`, chunk warning limit 1200 KB (`apps/admin/vite.config.mjs`).
- Backend: no build step. `npm start` and `npm run dev` both run `node server.js`. `npm run check` runs `node --check server.js` (`backend/package.json`).
- Node version: CI uses Node 20 (`k5b-ui-validation.yml`). Local version not recorded (UNVERIFIED).
- Dependency install: `npm install --workspaces=false --omit=dev`, then `npm install --prefix backend --omit=dev`, then `npm install --prefix apps/customer` (as in `k5b-ui-validation.yml`).
- Lock files: `package-lock.json` at repo root. Lock files for backend and apps were not checked (UNVERIFIED).

## 9. Known inconsistencies and risks (evidence-based)

1. **Workspace list does not match disk.** Root `package.json` lists `apps/worker` and `apps/vendor`, which do not exist.
2. **Migration runner comment is stale.** `backend/scripts/migrate.cjs` header says the schema has "six Organisation OS tables". The migrations now create 114 tables.
3. **Two schema systems.** Inline `CREATE TABLE IF NOT EXISTS` in the main database (977 names) and versioned migrations for `howdi_org` (114 tables). They do not overlap. Changes to the main database are not versioned by a runner.
4. **Admin dev path to the API.** No proxy or base URL in `apps/admin` (see section 2). UNVERIFIED how relative `/api` calls reach the backend.
5. **Root `App.jsx` (1.8 MB) is tracked in git.** No import of it was found by grep in `apps/` or `backend/`. Purpose UNVERIFIED.
6. **CI for Deno in a Node repo** (`.github/workflows/deno.yml`).
7. **Legacy and Zen code paths coexist** behind `ZEN_ON` (`App.jsx:10133`). The legacy branches are still compiled into the same 23,382-line file.
8. **Security gates are open.** `docs/handover/HOWDI-SECURITY-GATES.md` (existing file in the same folder) states that all 13 security gates remain open. This document does not re-verify them.

## 10. Items to verify next (UNVERIFIED)

- Boot `backend/server.js` against an empty `*_preview` database and enumerate the tables created (main database inventory).
- Confirm how the admin dev server reaches the backend (proxy, reverse proxy, or same origin).
- Confirm whether `playwright-core` is installed in any environment that runs the `*.browser.mjs` suites.
- Confirm the purpose of root `App.jsx` and whether any build or deploy step uses it.
- Run `backend/tests/org-pg/run.cjs` and `backend/tests/otp4-pg/run.cjs` against a disposable Postgres and record pass or fail.
- Count legacy-only branches gated by `!ZEN_ON` in `apps/customer/src/App.jsx`.
- Confirm Node version used in production and the deployment target (no deployment config was found in this worktree).
