#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = "--postgres" ]; then
  # A fresh lightweight engine tests SQL/RLS without the full Supabase stack.
  task_db=""
  restore_db=""
  work=$(mktemp -d)
  cleanup() {
    for id in "$task_db" "$restore_db"; do
      if [[ -n "$id" ]]; then docker rm -fv "$id" >/dev/null 2>&1 || true; fi
    done
    rm -rf -- "$work"
  }
  trap cleanup EXIT
  wait_for_postgres() {
    for attempt in $(seq 1 30); do
      if docker exec "$1" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then return; fi
      sleep 1
    done
    return 1
  }
  task_db=$(docker run --network none -e POSTGRES_PASSWORD=local-test-only -d postgres:17-alpine)
  wait_for_postgres "$task_db"
  docker exec -i "$task_db" psql -U postgres -v ON_ERROR_STOP=1 < tests/db-bootstrap.sql
  for migration in supabase/migrations/*.sql; do
    docker exec -i "$task_db" psql -U postgres -v ON_ERROR_STOP=1 < "$migration"
    if [ "$migration" = "supabase/migrations/20261110012142_cloud.sql" ]; then
      docker exec -i "$task_db" psql -U postgres -v ON_ERROR_STOP=1 < tests/legacy-import-before.sql
    fi
  done
  docker exec -i "$task_db" psql -U postgres -v ON_ERROR_STOP=1 < tests/legacy-import-after.sql
else
  task_db=supabase_db_habit-star
fi
# Never targets a production DATABASE_URL.
for suite in supabase/tests/*.sql; do
  docker exec -i "$task_db" psql -U postgres -v ON_ERROR_STOP=1 < "$suite"
done

# Only the --postgres branch creates these isolated, networkless containers.
# Never run this drill against the Supabase development or hosted database.
if [ "${1:-}" = "--postgres" ]; then
  node --test scripts/pg-archive.test.mjs
  umask 077
  mkdir "$work/keys" "$work/archives"
  key="$work/keys/test-only"
  file="$work/archives/test.hsb"
  openssl rand 32 > "$key"
  sql() { docker exec -i "$1" psql -XqAt -U postgres -v ON_ERROR_STOP=1; }
  fingerprint() {
    docker exec "$1" pg_dump -U postgres -s postgres | sed -E '/^\\(un)?restrict /d' | sha256sum
    sql "$1" < tests/backup/rows.sql | sha256sum
  }
  sql "$task_db" < tests/backup/seed.sql > /dev/null
  fingerprint "$task_db" > "$work/source"
  docker exec "$task_db" pg_dump -U postgres -Fc postgres | node scripts/pg-archive.mjs seal "$key" "$file"
  # A withdrawal acknowledged AFTER this snapshot must be replayed before a restore can serve traffic.
  sql "$task_db" < tests/backup/withdraw.sql
  fingerprint "$task_db" > "$work/after-withdrawal"
  restore_db=$(docker run --network none -e POSTGRES_PASSWORD=local-test-only -d postgres:17-alpine)
  wait_for_postgres "$restore_db"
  # Cluster roles are not part of pg_dump. Keep all object grants and RLS.
  sql "$restore_db" <<< 'create role anon nologin; create role authenticated nologin;'
  node scripts/pg-archive.mjs open "$key" "$file" |
    docker exec -i "$restore_db" pg_restore -U postgres --exit-on-error --single-transaction -d postgres
  fingerprint "$restore_db" > "$work/restored"
  cmp "$work/source" "$work/restored"
  sql "$restore_db" < tests/backup/assert.sql > /dev/null
  sql "$restore_db" < tests/backup/withdraw.sql
  fingerprint "$restore_db" > "$work/reconciled"
  cmp "$work/after-withdrawal" "$work/reconciled"
  echo "PASS post-snapshot withdrawal replay and remaining data parity"
  echo "PASS encrypted restore: schema, table contents, RLS, sync, weekly records, conflicts and ownership"
fi
