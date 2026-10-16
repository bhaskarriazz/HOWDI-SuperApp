#!/bin/bash
# Stops and deletes the disposable PostgreSQL started by pg-up.sh (data, sockets and generated passwords).
set -uo pipefail
RT=${SCHOOL_RT:-/tmp/howdi-school-rt}; PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
DATA=${SCHOOL_PGDATA:-/var/lib/postgresql/howdi-school-data}; SOCK=${SCHOOL_PGSOCK:-/var/lib/postgresql/howdi-school-sock}
runuser -u postgres -- "$PGBIN/pg_ctl" -D "$DATA" -m fast -w stop >/dev/null 2>&1 || true
rm -rf "$DATA" "$SOCK" "$RT"
echo "down: removed disposable PostgreSQL and generated passwords"
