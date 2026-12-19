-- V101.85 deterministic overlap test for the disposable Atomic Sync fixture.
-- Run only after v10180-atomic-sync-prototype.sql in the same disposable PostgreSQL job.
-- The deliberate delay is test-harness-only and is never part of the RPC/function.

\set ON_ERROR_STOP on

create or replace function v10180_fixture.test_only_concurrency_delay()
returns trigger
language plpgsql
as $fn$
begin
  if new.operation_key = 'op-concurrent-v10185' then
    perform pg_sleep(1);
  end if;
  return new;
end
$fn$;

create trigger test_only_concurrency_delay
before insert on v10180_fixture.business_rows
for each row execute function v10180_fixture.test_only_concurrency_delay();

-- Two independent psql sessions are started by the workflow at the same time.
-- The trigger holds the first transaction in the business insert while the
-- second session contends on the unique operation-ledger key.

do $assert_concurrent$
begin
  if (select count(*) from v10180_fixture.business_rows
      where operation_key = 'op-concurrent-v10185') <> 1 then
    raise exception 'concurrent_same_key_created_duplicate_business_rows';
  end if;
  if (select count(*) from v10180_fixture.audit_events
      where operation_key = 'op-concurrent-v10185') <> 1 then
    raise exception 'concurrent_same_key_created_duplicate_audit_events';
  end if;
  if (select count(*) from v10180_fixture.operation_ledger
      where operation_key = 'op-concurrent-v10185'
        and status = 'completed') <> 1 then
    raise exception 'concurrent_same_key_did_not_complete_exactly_once';
  end if;
end
$assert_concurrent$;

drop trigger test_only_concurrency_delay on v10180_fixture.business_rows;
drop function v10180_fixture.test_only_concurrency_delay();
