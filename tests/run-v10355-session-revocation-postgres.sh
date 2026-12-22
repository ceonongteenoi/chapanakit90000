#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10355-session-revocation-fixture.sql
psql -v ON_ERROR_STOP=1 -c "INSERT INTO v10355_fixture.profiles(subject_id,role_name,session_version,revision) VALUES ('user-1','admin',1,7);"

# Initial admin session is valid.
before="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10355_fixture.authorize('user-1',1,'admin','admin');")"
[[ "$before" = "t" ]] || { echo "Initial admin session should authorize" >&2; exit 1; }

# Downgrading role increments the canonical session version.
new_version="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10355_fixture.transition_role('user-1','member',7);")"
[[ "$new_version" = "2" ]] || { echo "Role change did not increment session version" >&2; exit 1; }

# Old admin session is revoked even though its role claim still says admin.
old_session="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10355_fixture.authorize('user-1',1,'admin','admin');")"
[[ "$old_session" = "f" ]] || { echo "Stale admin session remained authorized" >&2; exit 1; }

# A newly issued session cannot gain authority from a stale admin role claim.
stale_claim="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10355_fixture.authorize('user-1',2,'admin','admin');")"
[[ "$stale_claim" = "f" ]] || { echo "Stale claimed role overrode canonical member role" >&2; exit 1; }

# Fresh member session is allowed only member-level access.
member_access="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10355_fixture.authorize('user-1',2,'member','member');")"
admin_access="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10355_fixture.authorize('user-1',2,'member','admin');")"
[[ "$member_access" = "t" && "$admin_access" = "f" ]] || { echo "Fresh session has incorrect effective permissions" >&2; exit 1; }

audit="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10355_fixture.session_audit WHERE subject_id='user-1' AND previous_version=1 AND current_version=2;")"
[[ "$audit" = "1" ]] || { echo "Session revocation audit missing" >&2; exit 1; }
echo "PASS: role downgrade revokes prior session version; stale role claims cannot restore admin access."
