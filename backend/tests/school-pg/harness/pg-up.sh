#!/bin/bash
# HOWDI Organisation OS / School OS — disposable PostgreSQL 16 for tests and tester demos.
#   Own data + socket directories, listens on 127.0.0.1 only (default port 54340), TCP auth = scram-sha-256.
#   Creates the three Organisation OS roles (howdi_org_owner NOLOGIN, howdi_migrator, howdi_app), a main application role for the
#   legacy HOWDI tables, and ONE database named *_preview. Passwords are generated here, written to $RT/env.sh (mode 600) and never printed.
#   Then it runs the one-time bootstrap (backend/migrations/bootstrap/org-roles-and-schema.sql) and applies every migration.
# Needs root (the server runs as the OS user "postgres"). Tear down with down.sh. Never point this at a real database.
set -euo pipefail
H=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$H/../../../.." && pwd)
RT=${SCHOOL_RT:-/tmp/howdi-school-rt}; mkdir -p "$RT"; chmod 700 "$RT"
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
DATA=${SCHOOL_PGDATA:-/var/lib/postgresql/howdi-school-data}; SOCK=${SCHOOL_PGSOCK:-/var/lib/postgresql/howdi-school-sock}; PORT=${SCHOOL_PGPORT:-54340}
DB=${SCHOOL_DB:-howdi_school_disposable_preview}
as_pg() { runuser -u postgres -- "$@"; }
case "$DB" in *_preview) ;; *) echo "pg-up: database name must end in _preview"; exit 2;; esac
if [ -f "$RT/pg.up" ]; then echo "pg-up: already up (see $RT/pg.up)"; exit 0; fi
[ -e "$DATA" ] && { echo "pg-up: refusing, $DATA already exists (run down.sh first)"; exit 2; }
(exec 3<>/dev/tcp/127.0.0.1/$PORT) 2>/dev/null && { echo "pg-up: refusing, something already listens on 127.0.0.1:$PORT"; exit 2; } || true
umask 077
pw() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
PW_SUPER=$(pw); PW_MIG=$(pw); PW_APP=$(pw); PW_MAIN=$(pw)
install -d -o postgres -g postgres -m 700 "$SOCK"
as_pg "$PGBIN/initdb" -D "$DATA" -U postgres --auth-local=peer --auth-host=scram-sha-256 --encoding=UTF8 --locale=C.UTF-8 > "$RT/initdb.log" 2>&1
as_pg "$PGBIN/pg_ctl" -D "$DATA" -w -t 60 -l "$DATA/server.log" -o "-c listen_addresses=127.0.0.1 -c port=$PORT -c unix_socket_directories=$SOCK -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=150" start > "$RT/pg_ctl.log" 2>&1
PSQL="$PGBIN/psql -h $SOCK -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
# passwords travel on stdin only
printf "ALTER ROLE postgres PASSWORD '%s';\nCREATE ROLE howdi_org_owner NOLOGIN;\nCREATE ROLE howdi_migrator LOGIN PASSWORD '%s' IN ROLE howdi_org_owner;\nCREATE ROLE howdi_app LOGIN PASSWORD '%s';\nCREATE ROLE howdi_main LOGIN PASSWORD '%s' CREATEDB;\nCREATE DATABASE %s OWNER howdi_main;\n" \
  "$PW_SUPER" "$PW_MIG" "$PW_APP" "$PW_MAIN" "$DB" | as_pg $PSQL -d postgres > "$RT/psql.log" 2>&1
printf "CREATE EXTENSION IF NOT EXISTS pgcrypto;\n" | as_pg $PSQL -d "$DB" >> "$RT/psql.log" 2>&1
# one-time bootstrap (superuser) then migrations (migrator)
as_pg $PSQL -d "$DB" -v app_role=howdi_app -f "$REPO/backend/migrations/bootstrap/org-roles-and-schema.sql" >> "$RT/psql.log" 2>&1
cat > "$RT/env.sh" <<ENV
export SCHOOL_PGPORT=$PORT
export SCHOOL_DB=$DB
export ORG_TEST_SUPERUSER_URL=postgresql://postgres:$PW_SUPER@127.0.0.1:$PORT/$DB
export ORG_TEST_MIGRATOR_URL=postgresql://howdi_migrator:$PW_MIG@127.0.0.1:$PORT/$DB
export ORG_TEST_APP_URL=postgresql://howdi_app:$PW_APP@127.0.0.1:$PORT/$DB
export MIGRATION_DATABASE_URL=\$ORG_TEST_MIGRATOR_URL
export HOWDI_ORG_DATABASE_URL=\$ORG_TEST_APP_URL
export DATABASE_URL=postgresql://howdi_main:$PW_MAIN@127.0.0.1:$PORT/$DB
ENV
chmod 600 "$RT/env.sh"
( set -a; . "$RT/env.sh"; set +a; cd "$REPO/backend" && node scripts/migrate.cjs up > "$RT/migrate.log" 2>&1 ) || { echo "pg-up: migrations failed (see $RT/migrate.log)"; exit 3; }
printf 'host=127.0.0.1 port=%s db=%s data=%s sock=%s started=%s\n' "$PORT" "$DB" "$DATA" "$SOCK" "$(date -u +%FT%TZ)" > "$RT/pg.up"
echo "pg-up: PostgreSQL $($PGBIN/postgres --version | awk '{print $3}') on 127.0.0.1:$PORT, database $DB, org migrations applied. Load the URLs with:  . $RT/env.sh"
