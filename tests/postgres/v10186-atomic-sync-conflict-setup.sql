-- V101.86 test-only overlap trigger for same-key/different-payload requests.
-- Disposable PostgreSQL fixture only; never used by application/runtime code.
\set ON_ERROR_STOP on

create or replace function v10180_fixture.test_only_conflict_delay()
returns trigger
language plpgsql
as $fn$
begin
  if new.operation_key = 'op-concurrent-conflict-v10186' then
    perform pg_sleep(1);
  end if;
  return new;
end
$fn$;

create trigger test_only_conflict_delay
before insert on v10180_fixture.business_rows
for each row execute function v10180_fixture.test_only_conflict_delay();
