-- V101.85 test-only overlap trigger. Disposable PostgreSQL fixture only.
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
