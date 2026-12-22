#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10353-atomic-outbox-fixture.sql

# A successful call commits the profile and its outbox event together.
psql -v ON_ERROR_STOP=1 -c "SELECT v10353_fixture.apply_transition('subject-ok',1,'staff',false);"
ok_profiles="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10353_fixture.profiles WHERE subject_id='subject-ok';")"
ok_jobs="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10353_fixture.outbox WHERE subject_id='subject-ok' AND revision=1;")"
[[ "$ok_profiles" = "1" && "$ok_jobs" = "1" ]] || { echo "Successful transition did not persist profile and outbox together" >&2; exit 1; }

# An exception after the profile write must roll back that write as well.
if psql -v ON_ERROR_STOP=1 -c "SELECT v10353_fixture.apply_transition('subject-rollback',1,'staff',true);" >/tmp/v10353-rollback.log 2>&1; then
  echo "Injected failure unexpectedly succeeded" >&2; exit 1
fi
rollback_profiles="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10353_fixture.profiles WHERE subject_id='subject-rollback';")"
rollback_jobs="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10353_fixture.outbox WHERE subject_id='subject-rollback';")"
[[ "$rollback_profiles" = "0" && "$rollback_jobs" = "0" ]] || { cat /tmp/v10353-rollback.log; echo "Partial state remained after injected failure" >&2; exit 1; }

# Two concurrent identical transitions must converge to one profile revision and one event.
psql -v ON_ERROR_STOP=1 -c "SELECT v10353_fixture.apply_transition('subject-race',2,'reviewer',false);" >/tmp/v10353-race-a.log &
pa=$!
psql -v ON_ERROR_STOP=1 -c "SELECT v10353_fixture.apply_transition('subject-race',2,'reviewer',false);" >/tmp/v10353-race-b.log &
pb=$!
wait "$pa"; wait "$pb"
race_profiles="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10353_fixture.profiles WHERE subject_id='subject-race' AND revision=2 AND role_name='reviewer';")"
race_jobs="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10353_fixture.outbox WHERE subject_id='subject-race' AND revision=2 AND job_kind='role-transition';")"
[[ "$race_profiles" = "1" && "$race_jobs" = "1" ]] || { echo "Concurrent duplicate transitions did not converge to one profile and one outbox event" >&2; exit 1; }
echo "PASS: PostgreSQL 17 atomic profile/outbox commit, injected rollback, concurrent idempotency."
