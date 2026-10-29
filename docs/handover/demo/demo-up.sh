#!/bin/bash
# HOWDI integrated founder demo backend — boots backend/server.js at the integration tip against the harness cluster
# created by backend/tests/school-pg/harness/pg-up.sh (restricted roles, *_preview database, Organisation OS migrated).
# Persistent synthetic data only. Money stays off (no payment provider, COD only). Nothing here deploys anything.
set -euo pipefail
S=/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad
REPO=$S/wt-int                      # integration/batch-c-candidate-20261021 tip
RT=$S/demo-rt                       # harness runtime (env.sh holds the generated role passwords, mode 600)
D=$S/demo; mkdir -p $D; umask 077
PORT=${DEMO_PORT:-5066}
[ -f "$RT/env.sh" ] || { echo "demo-up: harness not up (no $RT/env.sh); run pg-up.sh first"; exit 2; }
set -a; . "$RT/env.sh"; set +a
pg_isready -h 127.0.0.1 -p "$SCHOOL_PGPORT" >/dev/null || { echo "demo-up: PostgreSQL on $SCHOOL_PGPORT not accepting connections"; exit 2; }
# Stable secrets for this demo environment (generated once, kept in the runtime dir; never printed)
[ -f "$D/secrets.env" ] || {
  printf 'HOWDI_STAFF_SECRET_KEY=%s\nHOWDI_OTP_SECRET=%s\nHOWDI_CONNECT_REF_SECRET=%s\nADMIN_PASSWORD=%s\n' \
    "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" \
    "$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')" "demo-shared-$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')" > "$D/secrets.env"; }
set -a; . "$D/secrets.env"; set +a
# Stop a previous instance of this demo server, if any
if [ -f "$D/server.pid" ] && kill -0 "$(cat $D/server.pid)" 2>/dev/null; then kill "$(cat $D/server.pid)"; sleep 1; fi
export PORT HOST=127.0.0.1 NODE_ENV=development
export DATABASE_URL                                  # howdi_main role on howdi_demo_preview (from env.sh)
export HOWDI_ORG_DATABASE_URL="$ORG_TEST_APP_URL"    # howdi_app role, same _preview database, Organisation OS migrated by howdi_migrator
export HOWDI_ORG_ACTIVE_KINDS=school
export HOWDI_PUBLIC_API_URL="http://127.0.0.1:$PORT" HOWDI_ALLOWED_ORIGINS="http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174"
export ADMIN_USERNAME=demo-admin ADMIN_SESSION_HOURS=12
export HOWDI_PAYMENT_PROVIDER= HOWDI_DEV_PAYMENT_SIMULATION=false HOWDI_PAYMENT_METHODS=COD
export KYC_HASH_PEPPER=demo-kyc-pepper-local-only BANK_HASH_PEPPER=demo-bank-pepper-local-only
export HOWDI_OTP_DELIVERY=test-file
export HOWDI_PREVIEW_SANDBOX=1 HOWDI_WORKS_PREVIEW=1 HOWDI_V8_CUSTOMER_PREVIEW=1 HOWDI_RIDES_PREVIEW=1
cd "$REPO/backend"
nohup node server.js > "$D/server.log" 2>&1 &
echo $! > "$D/server.pid"
for i in $(seq 1 180); do sleep 1; if curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then echo "demo-up: server $(git -C "$REPO" rev-parse --short HEAD) on http://127.0.0.1:$PORT (pid $(cat $D/server.pid)), db $SCHOOL_DB on :$SCHOOL_PGPORT"; exit 0; fi; if ! kill -0 "$(cat $D/server.pid)" 2>/dev/null; then echo "demo-up: server exited"; tail -n 30 "$D/server.log"; exit 1; fi; done
echo "demo-up: server did not answer in time"; tail -n 30 "$D/server.log"; exit 1
