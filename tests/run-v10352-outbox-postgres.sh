#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST required}"; : "${PGUSER:?PGUSER required}"; : "${PGPASSWORD:?PGPASSWORD required}"; : "${PGDATABASE:?PGDATABASE required}"
export PGPORT="${PGPORT:-5432}"
psql -v ON_ERROR_STOP=1 -f tests/postgres/v10352-outbox-fixture.sql
psql -v ON_ERROR_STOP=1 -c "SELECT v10352_fixture.enqueue('subject-a',1,'auth'),v10352_fixture.enqueue('subject-b',1,'auth'),v10352_fixture.enqueue('subject-a',1,'notice'),v10352_fixture.enqueue('subject-a',1,'auth');"
count="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10352_fixture.outbox;")"
[[ "$count" = "3" ]] || { echo "Expected composite uniqueness to retain 3 jobs, got $count" >&2; exit 1; }

# Two independent transactions enqueue the exact same logical job concurrently.
psql -v ON_ERROR_STOP=1 -c "SELECT v10352_fixture.enqueue('subject-concurrent',7,'auth');" > /tmp/v10352-enqueue-a.log &
p_enqueue_a=$!
psql -v ON_ERROR_STOP=1 -c "SELECT v10352_fixture.enqueue('subject-concurrent',7,'auth');" > /tmp/v10352-enqueue-b.log &
p_enqueue_b=$!
wait "$p_enqueue_a"; wait "$p_enqueue_b"
enqueue_a="$(awk 'NR==3 {print $1}' /tmp/v10352-enqueue-a.log)"
enqueue_b="$(awk 'NR==3 {print $1}' /tmp/v10352-enqueue-b.log)"
concurrent_count="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM v10352_fixture.outbox WHERE subject_id='subject-concurrent' AND revision=7 AND job_kind='auth';")"
[[ -n "$enqueue_a" && "$enqueue_a" = "$enqueue_b" && "$concurrent_count" = "1" ]] || {
  cat /tmp/v10352-enqueue-a.log /tmp/v10352-enqueue-b.log
  echo "Concurrent duplicate enqueue did not converge to one stable job ID" >&2
  exit 1
}

psql -v ON_ERROR_STOP=1 -c "SELECT * FROM v10352_fixture.claim('worker-a',60);" > /tmp/v10352-a.log &
pa=$!
psql -v ON_ERROR_STOP=1 -c "SELECT * FROM v10352_fixture.claim('worker-b',60);" > /tmp/v10352-b.log &
pb=$!
wait "$pa"; wait "$pb"
id_a="$(awk 'NR==3 {print $1}' /tmp/v10352-a.log)"
id_b="$(awk 'NR==3 {print $1}' /tmp/v10352-b.log)"
[[ -n "$id_a" && -n "$id_b" && "$id_a" != "$id_b" ]] || { cat /tmp/v10352-a.log /tmp/v10352-b.log; echo "Workers did not claim distinct rows" >&2; exit 1; }
# Force expiry only in this disposable fixture, then reclaim and test fencing.
psql -v ON_ERROR_STOP=1 -c "UPDATE v10352_fixture.outbox SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$id_a;"
old_generation="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT lease_generation FROM v10352_fixture.outbox WHERE id=$id_a;")"
psql -v ON_ERROR_STOP=1 -c "SELECT * FROM v10352_fixture.claim('worker-c',60);" > /tmp/v10352-c.log
new_generation="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT lease_generation FROM v10352_fixture.outbox WHERE id=$id_a;")"
[[ "$new_generation" -gt "$old_generation" ]] || { echo "Lease generation did not advance" >&2; exit 1; }
stale="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10352_fixture.finish($id_a,'worker-a',$old_generation);")"
[[ "$stale" = "f" ]] || { echo "Stale worker unexpectedly completed reclaimed job" >&2; exit 1; }
current="$(psql -At -v ON_ERROR_STOP=1 -c "SELECT v10352_fixture.finish($id_a,'worker-c',$new_generation);")"
[[ "$current" = "t" ]] || { echo "Current worker could not complete job" >&2; exit 1; }
echo "PASS: PostgreSQL 17 concurrent idempotent enqueue, SKIP LOCKED claims, lease reclaim and fencing."
