# HOWDI local demo — loading configuration runbook (Q-012 loading-contract lane, Issue #67)

Claude Code, 10 Nov 2026. Configuration/tooling only — no source change, no deployment, no secret. Frozen beta `72bda7f`.

## The problem this fixes (verified at runtime, Issue #67 comment 6757870740)
The customer app defaults `VITE_API_BASE_URL` to `http://localhost:5000` (`apps/customer/.env.example`, `App.jsx:425`), but
`demo-up.sh` starts the backend on `DEMO_PORT` (default **5066**). A customer build made without a matching `VITE_API_BASE_URL`
sends every `/api` request to `localhost:5000`, where nothing listens, so every request fails with `net::ERR_CONNECTION_REFUSED`
and nothing loads. The fix is purely configuration: build/serve the customer app with `VITE_API_BASE_URL` set to the SAME port.

## Files (all additive, in this folder)
- `customer-demo.env.example` — the corrected frontend value (`VITE_API_BASE_URL=http://127.0.0.1:5066`).
- `frontend-demo.sh` — builds the customer app with `VITE_API_BASE_URL=http://127.0.0.1:${DEMO_PORT:-5066}` and serves it on
  `127.0.0.1:${FRONTEND_PORT:-5173}` (an origin already in `demo-up.sh`'s `HOWDI_ALLOWED_ORIGINS`).
- `serve-static.cjs` — minimal static server (SPA fallback) used by `frontend-demo.sh`.
- `validate-loading.mjs` — checks `/api/health`, then drives a real browser and asserts every `/api` request reaches the backend
  (none fall back to `localhost:5000`) and at least one public read returns 2xx.

## Run (local only)
```
# 1. backend on a disposable *_preview database (existing tooling)
bash backend/tests/school-pg/harness/pg-up.sh     # disposable PG16, 127.0.0.1:54340
bash docs/handover/demo/demo-up.sh                # backend on DEMO_PORT (default 5066)

# 2. frontend pointed at the SAME port
bash docs/handover/demo/frontend-demo.sh          # build + serve on 127.0.0.1:5173

# 3. automated check (built dist + running backend)
PLAYWRIGHT=/opt/node-tools/node_modules/playwright/index.mjs \
  node docs/handover/demo/validate-loading.mjs --dist /tmp/howdi-demo-frontend/dist --backend http://127.0.0.1:5066
```
Keep `FRONTEND_PORT` on `demo-up.sh`'s allowlist and `VITE_API_BASE_URL`'s port equal to `DEMO_PORT`.

## Validated (10 Nov 2026, disposable PG16, frozen beta backend on 5066)
- Corrected build (`VITE_API_BASE_URL=http://127.0.0.1:5066`): **5/5 PASS** — all 16 `/api` requests reached `127.0.0.1:5066`,
  none to `localhost:5000`, 13 public reads 2xx.
- Uncorrected build (no variable): **FAIL** — all 16 requests went to `localhost:5000`, 0 reads succeeded (negative control; proves
  the check catches the fault).

## Not covered
Authenticated end-to-end, tenant/RLS, CAS/replay, payments, external providers. This validates loading/connectivity only. No
production value, no deployment. Preview flags (`HOWDI_*_PREVIEW`) are demo-only and must never be set in production.
