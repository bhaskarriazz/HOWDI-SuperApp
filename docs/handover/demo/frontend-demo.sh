#!/bin/bash
# HOWDI customer app — LOCAL DEMO frontend runner (Claude Code, Q-012 loading-contract lane, 10 Nov 2026).
# Builds the customer app with VITE_API_BASE_URL pinned to the SAME port demo-up.sh uses (DEMO_PORT, default 5066), then serves
# the static build on 127.0.0.1:FRONTEND_PORT (default 5173 — already in demo-up.sh's HOWDI_ALLOWED_ORIGINS). Config only: no
# source edit, no deployment, no secret. Pair it with demo-up.sh (backend) and, for an automated check, validate-loading.mjs.
set -euo pipefail
H=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$H/../../.." && pwd)
DEMO_PORT=${DEMO_PORT:-5066}
FRONTEND_PORT=${FRONTEND_PORT:-5173}      # must be one of demo-up.sh's allowed origins (5173/5174 on localhost/127.0.0.1)
API_BASE=${VITE_API_BASE_URL:-http://127.0.0.1:${DEMO_PORT}}
OUT=${DEMO_FRONTEND_DIST:-/tmp/howdi-demo-frontend/dist}
echo "frontend-demo: building customer app with VITE_API_BASE_URL=$API_BASE"
( cd "$REPO/apps/customer" && VITE_API_BASE_URL="$API_BASE" npx --no-install vite build --outDir "$OUT" --emptyOutDir --logLevel warn )
echo "frontend-demo: serving $OUT on http://127.0.0.1:${FRONTEND_PORT} (API $API_BASE)"
exec node "$H/serve-static.cjs" "$OUT" "$FRONTEND_PORT"
