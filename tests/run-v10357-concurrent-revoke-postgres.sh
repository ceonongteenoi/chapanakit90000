#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10357-concurrent-revoke-fixture.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO v10357_fixture.profiles(subject_id) VALUES ('member-race');
INSERT INTO v10357_fixture.sessions(session_id,subject_id,session_version,expires_at)
VALUES ('old-session-1','member-race',1,clock_timestamp()+interval '1 hour'),
       ('old-session-2','member-race',1,clock_timestamp()+interval '1 hour');
SQL

# Launch two independent PostgreSQL clients at nearly the same time.
psql -v ON_ERROR_STOP=1 -At -c "SELECT v10357_fixture.revoke_all_sessions('member-race');" > /tmp/v10357-a.out &
pid_a=$!
psql -v ON_ERROR_STOP=1 -At -c "SELECT v10357_fixture.revoke_all_sessions('member-race');" > /tmp/v10357-b.out &
pid_b=$!
wait "$pid_a"
wait "$pid_b"

versions="$(cat /tmp/v10357-a.out /tmp/v10357-b.out | sort -n | tr '\n' ' ')"
[[ "$versions" == "2 3 " ]] || { echo "Expected concurrent revocations to return versions 2 and 3; got: $versions" >&2; exit 1; }

final_version="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT session_version FROM v10357_fixture.profiles WHERE subject_id='member-race';")"
[[ "$final_version" = "3" ]] || { echo "Expected final session version 3, got $final_version" >&2; exit 1; }

for session in old-session-1 old-session-2; do
  allowed="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10357_fixture.authorize_session('$session');")"
  [[ "$allowed" = "f" ]] || { echo "$session remained valid after concurrent global revocation" >&2; exit 1; }
done

audit_count="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10357_fixture.session_events WHERE subject_id='member-race' AND event_type='all-revoked';")"
[[ "$audit_count" = "2" ]] || { echo "Expected two durable revocation audit events, got $audit_count" >&2; exit 1; }

echo "PASS: concurrent global revocations serialize, advance versions without lost updates, invalidate old sessions and persist both audit events."
