#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10358-session-issue-revoke-fixture.sql
psql -v ON_ERROR_STOP=1 -c "INSERT INTO v10358_fixture.profiles(subject_id) VALUES ('race-user');"

# Race issuance against global revocation using independent PostgreSQL clients.
psql -v ON_ERROR_STOP=1 -At -c "SELECT v10358_fixture.issue_session('race-user','racing-session');" > /tmp/v10358-issue.out &
issue_pid=$!
psql -v ON_ERROR_STOP=1 -At -c "SELECT v10358_fixture.revoke_all_sessions('race-user');" > /tmp/v10358-revoke.out &
revoke_pid=$!
wait "$issue_pid"
wait "$revoke_pid"

issued_version="$(cat /tmp/v10358-issue.out)"
revoked_version="$(cat /tmp/v10358-revoke.out)"
[[ "$issued_version" = "1" || "$issued_version" = "2" ]] || { echo "Unexpected issued version: $issued_version" >&2; exit 1; }
[[ "$revoked_version" = "2" ]] || { echo "Expected revoke version 2, got $revoked_version" >&2; exit 1; }

stored_version="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT session_version FROM v10358_fixture.sessions WHERE session_id='racing-session';")"
profile_version="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT session_version FROM v10358_fixture.profiles WHERE subject_id='race-user';")"
[[ "$stored_version" = "$issued_version" && "$profile_version" = "2" ]] || { echo "Session/profile version mismatch" >&2; exit 1; }

allowed="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10358_fixture.authorize_session('racing-session');")"
if [[ "$issued_version" = "1" ]]; then
  [[ "$allowed" = "f" ]] || { echo "Session issued before revoke remained authorized" >&2; exit 1; }
else
  [[ "$allowed" = "t" ]] || { echo "Session issued after revoke should be valid" >&2; exit 1; }
fi

# A subsequent fresh issue must use the current canonical version.
fresh_version="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10358_fixture.issue_session('race-user','fresh-session');")"
[[ "$fresh_version" = "2" ]] || { echo "Fresh session did not use current version" >&2; exit 1; }
fresh_allowed="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10358_fixture.authorize_session('fresh-session');")"
[[ "$fresh_allowed" = "t" ]] || { echo "Fresh session is not authorized" >&2; exit 1; }

events="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10358_fixture.session_events WHERE subject_id='race-user';")"
[[ "$events" = "3" ]] || { echo "Expected issue, revoke and fresh issue audit events; got $events" >&2; exit 1; }
echo "PASS: session issuance and global revocation serialize; old sessions cannot survive revocation and fresh sessions use current version."
