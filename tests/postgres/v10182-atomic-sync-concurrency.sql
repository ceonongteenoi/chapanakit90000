-- V101.85 assertions and cleanup after two independent concurrent psql sessions.
\set ON_ERROR_STOP on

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
