#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to an isolated disposable PostgreSQL database}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQL="$ROOT/tests/postgres/v10313-application-atomic-command.sql"
TMP="$(mktemp -d)"
cleanup() {
  psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -c 'drop schema if exists v10313_fixture cascade' >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v keep_fixture=1 -f "$SQL"

call_submit() {
  local actor="$1" app="$2" key="$3" hold="$4" output="$5"
  psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -At -c "
    select set_config('request.jwt.claim.sub','$actor',false);
    select v10313_fixture.submit_application(
      '$app','$key',1,null,null,$hold
    );
  " >"$output" 2>&1
}

# Case 1: two concurrent requests with the same actor/key/payload.
ACTOR='11111111-1111-4111-8111-111111111111'
APP='a1000000-0000-4000-8000-000000000009'
KEY='v10314-same-key-concurrent-01'
call_submit "$ACTOR" "$APP" "$KEY" 2 "$TMP/same-a" &
P1=$!
sleep 0.35
call_submit "$ACTOR" "$APP" "$KEY" 0 "$TMP/same-b" &
P2=$!
wait "$P1"
wait "$P2"

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -At -c "
do \$assert\$
begin
  if (select count(*) from v10313_fixture.commands where operation_key='$KEY' and status='completed') <> 1 then
    raise exception 'same-key race did not produce exactly one completed command';
  end if;
  if (select count(*) from v10313_fixture.history where application_id='$APP') <> 1
     or (select count(*) from v10313_fixture.audit where application_id='$APP') <> 1
     or (select count(*) from v10313_fixture.outbox where application_id='$APP') <> 1 then
    raise exception 'same-key race produced duplicate side effects';
  end if;
end
\$assert\$;
"

# Case 2: two actors submit the same synthetic identity/fund on different drafts.
APP_A='a1000000-0000-4000-8000-000000000010'
APP_B='a1000000-0000-4000-8000-000000000011'
KEY_A='v10314-identity-race-a01'
KEY_B='v10314-identity-race-b01'
ACTOR_A='22222222-2222-4222-8222-222222222222'
ACTOR_B='33333333-3333-4333-8333-333333333333'

call_submit "$ACTOR_A" "$APP_A" "$KEY_A" 2 "$TMP/identity-a" &
P1=$!
sleep 0.35
set +e
call_submit "$ACTOR_B" "$APP_B" "$KEY_B" 0 "$TMP/identity-b" &
P2=$!
wait "$P1"
S1=$?
wait "$P2"
S2=$?
set -e

if [[ "$S1" -ne 0 ]]; then
  echo "First identity-race request unexpectedly failed:"
  cat "$TMP/identity-a"
  exit 1
fi
if [[ "$S2" -eq 0 ]]; then
  echo "Second identity-race request unexpectedly succeeded; duplicate guard failed."
  cat "$TMP/identity-b"
  exit 1
fi
if ! grep -q 'same_fund_application_duplicate' "$TMP/identity-b"; then
  echo "Second request failed for an unexpected reason:"
  cat "$TMP/identity-b"
  exit 1
fi

psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -At -c "
do \$assert\$
begin
  if (select count(*) from v10313_fixture.applications
      where identity_token='identity-concurrent-fund'
        and fund_id='f1000000-0000-4000-8000-000000000001'
        and status='submitted') <> 1 then
    raise exception 'concurrent same-fund identity submissions were not serialized';
  end if;
  if (select count(*) from v10313_fixture.history
      where application_id in ('$APP_A','$APP_B')) <> 1 then
    raise exception 'concurrent identity race produced unexpected history count';
  end if;
end
\$assert\$;
"

echo "V103.14 concurrency checks passed in disposable PostgreSQL."
