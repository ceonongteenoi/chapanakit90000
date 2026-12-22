#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10354-role-transition-fixture.sql

# Canonical profile state wins even when a deliberately stale auth claim disagrees.
psql -v ON_ERROR_STOP=1 -c "INSERT INTO v10354_fixture.profiles VALUES ('member-a','member',true,4); INSERT INTO v10354_fixture.auth_claims_shadow VALUES ('member-a','admin');"
psql -v ON_ERROR_STOP=1 -c "SELECT v10354_fixture.apply_role_transition('member-a',5,'staff','admin-actor');"
role="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT role_name FROM v10354_fixture.profiles WHERE subject_id='member-a';")"
[[ "$role" = "staff" ]] || { echo "Transition did not use canonical profiles role state" >&2; exit 1; }

# Equal/stale revisions must fail without profile, audit or outbox mutation.
if psql -v ON_ERROR_STOP=1 -c "SELECT v10354_fixture.apply_role_transition('member-a',5,'admin','admin-actor');" >/tmp/v10354-stale.log 2>&1; then
  echo "Stale revision unexpectedly succeeded" >&2; exit 1
fi
stale_audit="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10354_fixture.role_audit WHERE subject_id='member-a';")"
stale_jobs="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10354_fixture.outbox WHERE subject_id='member-a';")"
[[ "$stale_audit" = "1" && "$stale_jobs" = "1" ]] || { cat /tmp/v10354-stale.log; echo "Stale transition wrote audit/outbox" >&2; exit 1; }

# A sole active admin cannot be demoted; the failed function call rolls back.
psql -v ON_ERROR_STOP=1 -c "INSERT INTO v10354_fixture.profiles VALUES ('last-admin','admin',true,1);"
if psql -v ON_ERROR_STOP=1 -c "SELECT v10354_fixture.apply_role_transition('last-admin',2,'staff','admin-actor');" >/tmp/v10354-last-admin.log 2>&1; then
  echo "Last active admin was unexpectedly demoted" >&2; exit 1
fi
last_role="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT role_name FROM v10354_fixture.profiles WHERE subject_id='last-admin';")"
last_revision="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT revision FROM v10354_fixture.profiles WHERE subject_id='last-admin';")"
last_audit="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10354_fixture.role_audit WHERE subject_id='last-admin';")"
[[ "$last_role" = "admin" && "$last_revision" = "1" && "$last_audit" = "0" ]] || { cat /tmp/v10354-last-admin.log; echo "Last-admin rejection left partial state" >&2; exit 1; }

# Remove the isolated last-admin fixture from the next race scenario so the
# two race subjects are the only active administrators in that scenario.
psql -v ON_ERROR_STOP=1 -c "UPDATE v10354_fixture.profiles SET is_active=false WHERE subject_id='last-admin';"

# Concurrent attempts to demote two admins: serialization must allow exactly one.
psql -v ON_ERROR_STOP=1 -c "INSERT INTO v10354_fixture.profiles VALUES ('admin-a','admin',true,1),('admin-b','admin',true,1);"
psql -v ON_ERROR_STOP=1 -c "SELECT v10354_fixture.apply_role_transition('admin-a',2,'staff','root-actor');" >/tmp/v10354-race-a.log 2>&1 &
pa=$!
psql -v ON_ERROR_STOP=1 -c "SELECT v10354_fixture.apply_role_transition('admin-b',2,'staff','root-actor');" >/tmp/v10354-race-b.log 2>&1 &
pb=$!
if wait "$pa"; then status_a=0; else status_a=1; fi
if wait "$pb"; then status_b=0; else status_b=1; fi
if [[ "$status_a" -eq "$status_b" ]]; then
  cat /tmp/v10354-race-a.log /tmp/v10354-race-b.log
  echo "Expected exactly one concurrent admin demotion to succeed" >&2; exit 1
fi
active_admins="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10354_fixture.profiles WHERE role_name='admin' AND is_active=true;")"
race_audit="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10354_fixture.role_audit WHERE subject_id IN ('admin-a','admin-b');")"
race_jobs="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10354_fixture.outbox WHERE subject_id IN ('admin-a','admin-b');")"
[[ "$active_admins" = "1" && "$race_audit" = "1" && "$race_jobs" = "1" ]] || { cat /tmp/v10354-race-a.log /tmp/v10354-race-b.log; echo "Concurrent transitions violated last-admin or atomic audit/outbox invariant" >&2; exit 1; }
echo "PASS: canonical role source, increasing revisions, last-admin guard, serialized concurrent demotions, atomic audit/outbox."
