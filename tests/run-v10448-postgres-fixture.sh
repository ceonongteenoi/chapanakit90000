#!/usr/bin/env bash
set -euo pipefail

# Disposable local Docker container only. No Supabase URL or project credentials are used.
container="v10448-postgres-$RANDOM-$$"
cleanup() {
  status=$?
  if [[ $status -ne 0 ]]; then
    echo "V104.48 disposable PostgreSQL fixture failed; container diagnostics follow." >&2
    docker logs "$container" >&2 || true
    docker inspect --format='container_status={{.State.Status}} exit_code={{.State.ExitCode}} error={{.State.Error}}' "$container" >&2 || true
  fi
  docker rm -f "$container" >/dev/null 2>&1 || true
  trap - EXIT
  exit "$status"
}
trap cleanup EXIT

docker run -d --name "$container" \
  -e POSTGRES_PASSWORD=v10448_test_only \
  -e POSTGRES_USER=v10448_test \
  -e POSTGRES_DB=v10448_test \
  postgres:16-alpine >/dev/null

for attempt in $(seq 1 40); do
  # pg_isready can return success during the image's temporary init server,
  # before POSTGRES_DB has been created. Require a real query against the target DB.
  if docker exec "$container" psql -v ON_ERROR_STOP=1 -Atq -U v10448_test -d v10448_test -c "select 1" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$container" psql -v ON_ERROR_STOP=1 -Atq -U v10448_test -d v10448_test -c "select 1" >/dev/null

docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U v10448_test -d v10448_test < tests/postgres/v10448-atomic-submit-fixture.sql
docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U v10448_test -d v10448_test < tests/postgres/v10449-signed-envelope-atomic-gate.sql

# Two independent sessions race on the same synthetic identity + fund.
actor="11111111-1111-4111-8111-111111111111"
fund="cccccccc-cccc-4ccc-8ccc-cccccccccccc"
token="$(printf '9%.0s' {1..64})"
query_a="select set_config('request.jwt.claim.sub','$actor',false); select v10448_fixture.submit('66666666-6666-4666-8666-666666666666',jsonb_build_object('first','ConcurrentA'),'$token',array['$fund'::uuid],'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1','$(printf '1%.0s' {1..64})',false);"
query_b="select set_config('request.jwt.claim.sub','$actor',false); select v10448_fixture.submit('77777777-7777-4777-8777-777777777777',jsonb_build_object('first','ConcurrentB'),'$token',array['$fund'::uuid],'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1','$(printf '2%.0s' {1..64})',false);"

set +e
docker exec "$container" psql -v ON_ERROR_STOP=1 -U v10448_test -d v10448_test -c "$query_a" >/tmp/v10448-a.log 2>&1 &
pid_a=$!
docker exec "$container" psql -v ON_ERROR_STOP=1 -U v10448_test -d v10448_test -c "$query_b" >/tmp/v10448-b.log 2>&1 &
pid_b=$!
wait "$pid_a"; status_a=$?
wait "$pid_b"; status_b=$?
set -e

if ! { [[ $status_a -eq 0 && $status_b -ne 0 ]] || [[ $status_b -eq 0 && $status_a -ne 0 ]]; }; then
  cat /tmp/v10448-a.log /tmp/v10448-b.log
  echo "Expected exactly one concurrent submit to succeed and one to be rejected." >&2
  exit 1
fi

count=$(docker exec "$container" psql -At -U v10448_test -d v10448_test -c "select count(*) from v10448_fixture.applications a join v10448_fixture.application_funds f on f.application_id=a.id where a.identity_token='$token' and f.fund_id='$fund';")
if [[ "$count" != "1" ]]; then
  cat /tmp/v10448-a.log /tmp/v10448-b.log
  echo "Expected exactly one application for concurrent same-identity/same-fund requests; got $count." >&2
  exit 1
fi

echo "V104.48 disposable PostgreSQL atomicity/idempotency/concurrency fixture: PASS"
