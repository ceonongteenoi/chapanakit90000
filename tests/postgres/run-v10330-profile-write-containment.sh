#!/usr/bin/env bash
set -euo pipefail
: "\${DATABASE_URL:?DATABASE_URL is required}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10330-profile-write-containment-fixture.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10330-profile-write-containment-assertions.sql"
echo "V103.30 disposable PostgreSQL containment prototype completed."

# Run the race in a fresh disposable database so the preceding functional assertions
# cannot consume either synthetic Admin account.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE v10330_concurrency"
CONCURRENCY_DATABASE_URL="${DATABASE_URL%/*}/v10330_concurrency"
psql "$CONCURRENCY_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$ROOT/v10330-profile-write-containment-fixture.sql"

A_LOG="$(mktemp)"
B_LOG="$(mktemp)"
psql "$CONCURRENCY_DATABASE_URL" -v ON_ERROR_STOP=1 >"$A_LOG" 2>&1 <<'SQL' &
BEGIN;
-- Hold the same roster lock across the command and a short pause so session B
-- deterministically queues behind the first transition.
SELECT pg_advisory_xact_lock(10330, 1);
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003001',true);
SET LOCAL ROLE authenticated;
SELECT public.v10330_transition_profile(
  '00000000-0000-0000-0000-000000003001','registrar',true,
  'concurrent self demotion','v10330-concurrent-a1'
);
SELECT pg_sleep(2);
COMMIT;
SQL
A_PID=$!
sleep 0.25
if psql "$CONCURRENCY_DATABASE_URL" -v ON_ERROR_STOP=1 >"$B_LOG" 2>&1 <<'SQL'
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003002',true);
SET LOCAL ROLE authenticated;
SELECT public.v10330_transition_profile(
  '00000000-0000-0000-0000-000000003002','registrar',true,
  'concurrent self demotion','v10330-concurrent-b1'
);
COMMIT;
SQL
then
  B_STATUS=0
else
  B_STATUS=$?
fi
if ! wait "$A_PID"; then
  cat "$A_LOG"
  cat "$B_LOG"
  echo "First concurrent Admin transition unexpectedly failed." >&2
  exit 1
fi
if [[ "$B_STATUS" -eq 0 ]] || ! grep -q "last_active_admin" "$B_LOG"; then
  cat "$A_LOG"
  cat "$B_LOG"
  echo "Concurrent second demotion was not rejected by the last-Admin invariant." >&2
  exit 1
fi
ACTIVE_ADMINS="$(psql "$CONCURRENCY_DATABASE_URL" -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.v67_profiles WHERE app_role='admin' AND is_active")"
if [[ "$ACTIVE_ADMINS" != "1" ]]; then
  cat "$A_LOG"
  cat "$B_LOG"
  echo "Expected exactly one active Admin after concurrent demotions; got $ACTIVE_ADMINS." >&2
  exit 1
fi
echo "V103.30 concurrent Admin demotion test passed: one transition committed; the competing transition was rejected; one active Admin remains."
rm -f "$A_LOG" "$B_LOG"
