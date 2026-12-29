#!/usr/bin/env bash
set -euo pipefail

container="v10394-postgres"
db="app_test"
user="postgres"

cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run --detach --name "$container" \
  --env POSTGRES_PASSWORD=postgres \
  --env POSTGRES_DB="$db" \
  --publish 5432:5432 \
  postgres:17 -c wal_level=logical

for attempt in $(seq 1 60); do
  if docker exec "$container" pg_isready -U "$user" -d "$db" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
docker exec "$container" pg_isready -U "$user" -d "$db"

docker exec --user root "$container" bash -lc 'apt-get update && apt-get install -y postgresql-contrib-17'

docker cp tests/postgres/v10394-supabase-platform-bootstrap.sql "$container:/tmp/bootstrap.sql"
docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/bootstrap.sql

mapfile -t migrations < <(find supabase/migrations -maxdepth 1 -type f -name '*.sql' -print | sort)
if [[ "${#migrations[@]}" -ne 60 ]]; then
  echo "Expected 60 reviewed migrations; found ${#migrations[@]}. Update the inventory before replay."
  exit 1
fi

ordinal=0
for migration in "${migrations[@]}"; do
  ordinal=$((ordinal + 1))
  echo "[$ordinal/${#migrations[@]}] Applying $migration to disposable PostgreSQL"
  docker cp "$migration" "$container:/tmp/current-migration.sql"
  docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/current-migration.sql
  docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 \
    -c "insert into public.v10394_replay_ledger(migration_file) values ('$migration')"
done

docker cp tests/postgres/v10395-real-schema-application-read-rls.sql "$container:/tmp/v10395-application-read-rls.sql"
docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/v10395-application-read-rls.sql

docker cp tests/postgres/v10396-audited-application-list.sql "$container:/tmp/v10396-audited-application-list.sql"
docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/v10396-audited-application-list.sql

docker cp tests/postgres/v10400-audited-application-review.sql "$container:/tmp/v10400-audited-application-review.sql"
docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/v10400-audited-application-review.sql

docker cp tests/postgres/v10410-audited-dashboard-aggregate.sql "$container:/tmp/v10410-audited-dashboard-aggregate.sql"
docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/v10410-audited-dashboard-aggregate.sql

docker cp tests/postgres/v10419-audited-application-number-search.sql "$container:/tmp/v10419-audited-application-number-search.sql"
docker exec "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 -f /tmp/v10419-audited-application-number-search.sql

docker exec -i "$container" psql -U "$user" -d "$db" -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  if (select count(*) from public.v10394_replay_ledger) <> 60 then
    raise exception 'migration replay ledger count mismatch';
  end if;

  if to_regclass('public.v67_applications') is null
     or to_regclass('public.v67_application_funds') is null
     or to_regclass('private.v67_user_fund_assignments') is null
     or to_regclass('private.v67_document_funds') is null then
    raise exception 'expected application/fund/document schema missing after replay';
  end if;

  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v67_applications' and c.relrowsecurity
  ) then
    raise exception 'RLS is not enabled on v67_applications';
  end if;

  if to_regclass('maintenance_backup.v67_members_20261208') is null
     or to_regclass('maintenance_backup.kv_pre_migration_20261217') is null then
    raise exception 'expected isolated backup artifacts missing';
  end if;

  if has_table_privilege('authenticated', 'public.v67_application_funds', 'SELECT') then
    raise exception 'authenticated unexpectedly has direct SELECT on application fund junction';
  end if;

  if has_function_privilege('authenticated',
       'public.v67_submit_application_atomic(uuid,text,uuid,jsonb,uuid,uuid[])', 'EXECUTE') then
    raise exception 'authenticated unexpectedly has direct EXECUTE on low-level atomic submit';
  end if;
end $$;

select count(*) as migrations_replayed from public.v10394_replay_ledger;
select migration_file from public.v10394_replay_ledger order by ordinal;
SQL
