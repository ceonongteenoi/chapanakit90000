#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"
: "${PGUSER:?PGUSER required}"
: "${PGPASSWORD:?PGPASSWORD required}"
: "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10325-last-admin-fixture.sql

admin_a="00000000-0000-4000-8000-000000000001"
admin_b="00000000-0000-4000-8000-000000000002"
member_c="00000000-0000-4000-8000-000000000003"
psql -v ON_ERROR_STOP=1 -c "TRUNCATE v10325_fixture.staff_profiles; INSERT INTO v10325_fixture.staff_profiles VALUES ('$admin_a','admin',true),('$admin_b','admin',true),('$member_c','member',true);"

set +e
psql -v ON_ERROR_STOP=1 -c "SELECT v10325_fixture.demote_admin('$admin_a',2);" > /tmp/v10325-a.log 2>&1 &
pid_a=$!
psql -v ON_ERROR_STOP=1 -c "SELECT v10325_fixture.demote_admin('$admin_b',0);" > /tmp/v10325-b.log 2>&1 &
pid_b=$!
wait "$pid_a"; status_a=$?
wait "$pid_b"; status_b=$?
set -e

successes=0
[[ "$status_a" -eq 0 ]] && successes=$((successes+1))
[[ "$status_b" -eq 0 ]] && successes=$((successes+1))
if [[ "$successes" -ne 1 ]]; then
  cat /tmp/v10325-a.log /tmp/v10325-b.log
  echo "Expected exactly one concurrent demotion to succeed; got $successes" >&2
  exit 1
fi

count="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10325_fixture.staff_profiles WHERE app_role='admin' AND is_active;")"
[[ "$count" = "1" ]] || { echo "Expected one active Admin after race, got $count" >&2; exit 1; }

remaining="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT user_id FROM v10325_fixture.staff_profiles WHERE app_role='admin' AND is_active;")"
set +e
psql -v ON_ERROR_STOP=1 -c "SELECT v10325_fixture.demote_admin('$remaining',0);" > /tmp/v10325-last.log 2>&1
last_status=$?
set -e
[[ "$last_status" -ne 0 ]] || { echo "Sole active Admin demotion unexpectedly succeeded" >&2; exit 1; }
count="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10325_fixture.staff_profiles WHERE app_role='admin' AND is_active;")"
[[ "$count" = "1" ]] || { echo "Invariant broken after sole-Admin attempt" >&2; exit 1; }

echo "PASS: concurrent demotion serialized; exactly one succeeds; last active Admin is preserved."
