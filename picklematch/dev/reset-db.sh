#!/usr/bin/env bash
# Local dev: recreate the database from migrations (+ seed) on plain PostgreSQL.
# Usage: dev/reset-db.sh [dbname] [--no-seed]
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${1:-picklematch}"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-postgres}"
psql -q -d postgres -c "drop database if exists \"$DB\" with (force)" -c "create database \"$DB\""
run() { psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run dev/supabase-shim.sql
for f in supabase/migrations/*.sql; do run "$f"; done
if [[ "${2:-}" != "--no-seed" ]]; then run supabase/seed.sql; fi
echo "database $DB ready"
