#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10356-multidevice-session-fixture.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO v10356_fixture.profiles(subject_id) VALUES ('member-1');
INSERT INTO v10356_fixture.sessions(session_id,subject_id,device_id,session_version,expires_at,revoked_at)
VALUES
 ('session-a','member-1','phone',1,clock_timestamp()+interval '1 hour',NULL),
 ('session-b','member-1','tablet',1,clock_timestamp()+interval '1 hour',NULL),
 ('session-c','member-1','laptop',1,clock_timestamp()+interval '1 hour',NULL),
 ('session-expired','member-1','old-phone',1,clock_timestamp()-interval '1 second',NULL),
 ('session-revoked','member-1','old-tablet',1,clock_timestamp()+interval '1 hour',clock_timestamp());
SQL

check() {
  local session="$1" expected="$2" actual
  actual="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10356_fixture.authorize_session('$session');")"
  [[ "$actual" = "$expected" ]] || { echo "$session expected $expected but got $actual" >&2; exit 1; }
}
check session-a t
check session-b t
check session-c t
check session-expired f
check session-revoked f

# Revoke only tablet: other active devices remain usable.
count="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10356_fixture.revoke_device_session('member-1','tablet');")"
[[ "$count" = "1" ]] || { echo "Expected one tablet session revoked" >&2; exit 1; }
check session-a t
check session-b f
check session-c t

# Revoke all remaining sessions by advancing the canonical session version.
version="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10356_fixture.revoke_all_sessions('member-1');")"
[[ "$version" = "2" ]] || { echo "Expected session version 2" >&2; exit 1; }
check session-a f
check session-c f

# A newly issued session at the current version works.
psql -v ON_ERROR_STOP=1 -c "INSERT INTO v10356_fixture.sessions(session_id,subject_id,device_id,session_version,expires_at) VALUES ('session-new','member-1','new-phone',2,clock_timestamp()+interval '1 hour');"
check session-new t

events="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10356_fixture.session_events WHERE subject_id='member-1';")"
[[ "$events" = "2" ]] || { echo "Expected device and global revocation audit events" >&2; exit 1; }
echo "PASS: per-device revoke, all-device revoke, expiry, revoked-session denial and fresh-session issuance."
