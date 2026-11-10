# HOWDI local demo — loading configuration runbook (Q-012 loading-contract lane, Issue #67)

Claude Code, 10 Nov 2026. Configuration/tooling only — no source change, no deployment, no secret. Frozen beta `72bda7f`.
Addresses CW2 review `6758098136` (findings R1 runbook portability, R2 validation strength, R3 path containment).

## The problem this fixes (verified at runtime, Issue #67 comment 6757870740)
The customer app defaults `VITE_API_BASE_URL` to `http://localhost:5000` (`apps/customer/.env.example`, `App.jsx:425`), but a
demo backend typically runs on a different port (this runbook uses `DEMO_PORT`, default **5066**). A customer build made without a
matching `VITE_API_BASE_URL` sends every `/api` request to `localhost:5000`, where nothing listens, so every request fails with
`net::ERR_CONNECTION_REFUSED` and nothing loads. The fix is purely configuration: build/serve the customer app with
`VITE_API_BASE_URL` set to the SAME origin the backend listens on.

## Files (all additive, in this folder)
- `customer-demo.env.example` — the corrected value (`VITE_API_BASE_URL=http://127.0.0.1:5066`).
- `frontend-demo.sh` — builds the customer app with `VITE_API_BASE_URL=http://127.0.0.1:${DEMO_PORT:-5066}` and serves it on
  `127.0.0.1:${FRONTEND_PORT:-5173}`. An explicit `VITE_API_BASE_URL` in the environment overrides the derived value; if you set it,
  it MUST equal the backend origin, and every invocation must share the same `DEMO_PORT`, or the app and backend drift apart again.
- `serve-static.cjs` — path-contained static server (SPA fallback); also exported so the validator reuses the same implementation.
- `validate-loading.mjs` — checks `/api/health`, checks an identified public GET data endpoint returns 2xx data, then drives a real
  browser and asserts every `/api` request reaches the backend (none fall back to `localhost:5000`).

## Prerequisites (verified)
- Node 20+ and a Playwright build (set `PLAYWRIGHT` to its `index.mjs`, or install `playwright`).
- This exact checkout (frozen beta `72bda7f` or a branch from it). All commands below are relative to the repo root `$REPO`.
- Backend runtime deps present: `npm install --prefix backend` (provides `pg` and `dotenv`; without them the backend and the
  migrator cannot start).
- PostgreSQL 16 available locally, with the OS role `postgres` (the disposable harness runs the server as that user; needs root).

> `docs/handover/demo/demo-up.sh` is a prior session's convenience script and hardcodes that session's scratch directory and
> checkout; it is NOT portable and is not used here. Start the backend with the explicit command in step 2 instead.

## Run (local only; loopback; no deployment)
> Steps run top to bottom. If step 1 fails to bootstrap (it currently does, on migration 0036), STOP — do not run steps 2–4.
```
REPO=$(pwd)                                   # repo root of this checkout
npm install --prefix backend                  # once: pg + dotenv

# 1. Disposable PostgreSQL 16 (own data dir, 127.0.0.1:54340, *_preview database). Writes URLs to /tmp/howdi-school-rt/env.sh (mode 600).
bash backend/tests/school-pg/harness/pg-up.sh   # applies org migrations and bootstraps the schema
#   UNCONDITIONAL STOP ON BOOTSTRAP FAILURE: if pg-up (or any migration/bootstrap step) exits non-zero, STOP here and report.
#   Do NOT run the backend-startup commands below against a half-migrated database. Do NOT bypass, re-run, rename, modify or
#   skip any migration to force the sequence forward.
#
#   KNOWN BLOCKER on the frozen beta: pg-up applies migrations 0001–0035 and then FAILS on
#   0036_referral_schema_bootstrap (REFERRAL_BOOTSTRAP_USERS_TABLE_MISSING_OR_INVALID). 0036 depends on a legacy `public.users`
#   table the Organisation-OS migrator does not create, and its ownership/numbering is an open migration-governance decision
#   (Codex lane, Issue #74). Because of the unconditional-stop rule above, this runbook STOPS at step 1 until that governance
#   decision lands; steps 2–4 are not run. 0036 is left exactly as published — not bypassed, renamed, executed or modified here.
#
#   NOTE ON THE FIX ITSELF: the API-base correction this package delivers (VITE_API_BASE_URL ↔ backend port) is independently
#   proven in Issue #67 comment 6757870740 and does not depend on 0036; only this end-to-end local-demo bootstrap is blocked by it.

# 2. Backend on DEMO_PORT against the disposable database (loopback, non-production, payments off, preview flags on for the demo).
set -a; . /tmp/howdi-school-rt/env.sh; set +a         # DATABASE_URL, ORG_TEST_APP_URL (never printed)
DEMO_PORT=${DEMO_PORT:-5066}
( cd "$REPO/backend" && PORT=$DEMO_PORT HOST=127.0.0.1 NODE_ENV=development \
    DATABASE_URL="$DATABASE_URL" HOWDI_ORG_DATABASE_URL="$ORG_TEST_APP_URL" HOWDI_ORG_ACTIVE_KINDS=school \
    HOWDI_PUBLIC_API_URL="http://127.0.0.1:$DEMO_PORT" \
    HOWDI_ALLOWED_ORIGINS="http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173" \
    HOWDI_PAYMENT_PROVIDER= HOWDI_PAYMENT_METHODS=COD HOWDI_OTP_DELIVERY=test-file \
    HOWDI_PREVIEW_SANDBOX=1 HOWDI_WORKS_PREVIEW=1 HOWDI_V8_CUSTOMER_PREVIEW=1 HOWDI_RIDES_PREVIEW=1 \
    KYC_HASH_PEPPER=demo-only-1 BANK_HASH_PEPPER=demo-only-2 \
    node server.js ) &
until curl -sf "http://127.0.0.1:$DEMO_PORT/api/health" >/dev/null; do sleep 1; done

# 3. Frontend pointed at the SAME port (build + serve on 127.0.0.1:5173).
DEMO_PORT=$DEMO_PORT bash docs/handover/demo/frontend-demo.sh &

# 4. Automated check (built dist + running backend).
PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs \
  node docs/handover/demo/validate-loading.mjs \
    --dist /tmp/howdi-demo-frontend/dist --backend http://127.0.0.1:$DEMO_PORT \
    --public-get "/api/shop/catalogue/products?sort=newest&limit=1"
```
Teardown: stop the node processes, then `bash backend/tests/school-pg/harness/down.sh` (removes the disposable database and its
generated passwords). The system PostgreSQL cluster is not touched. Keep `FRONTEND_PORT` on the backend's allow-list and the
`VITE_API_BASE_URL` port equal to `DEMO_PORT`.

## Validated
- Config fix (default API base ↔ backend port): accepted at source-review by CW2 (`6758098136`); runtime reproduction in Issue #67
  comment 6757870740 (corrected build all requests to the backend, 0 to localhost:5000; uncorrected build the reverse).
- `validate-loading.mjs` R2 assertion (`checkPublicGet`): 8/8 focused checks with fake backends — accepts a 200 body carrying a products array (empty allowed); rejects `{status:"success"}` without products, a 302
  redirect, `/api/health`, a 500, a 204, an unreachable backend, and a non-`/api` path.
- `serve-static.cjs` R3 containment: encoded-separator and deep encoded traversal rejected (400), malformed percent-encoding and
  null bytes rejected, a plain `../` normalized to stay in root, and — via `fs.realpathSync` on the target and the SPA fallback — a
  symlink inside dist pointing to a file outside dist rejected (403) with the outside bytes never served.
- Committed focused self-test (no PG, no browser): `node docs/handover/demo/validate-loading.mjs --selftest` → 6/6, covering the two
  boundary cases CW2 flagged (a `{status:"success"}` body without a products array is rejected; a symlink escape returns 403 and
  never serves the outside marker) plus the in-root and encoded-traversal regressions.

## Not covered
Authenticated end-to-end, tenant/RLS, CAS/replay, payments, external providers. This validates loading/connectivity only. No
production value, no deployment. Preview flags (`HOWDI_*_PREVIEW`) are demo-only and must never be set in production.
