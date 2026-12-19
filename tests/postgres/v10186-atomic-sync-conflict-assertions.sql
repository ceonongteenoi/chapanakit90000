-- V101.86 assertions after two concurrent same-key/different-payload requests.
\set ON_ERROR_STOP on

do $assert_conflict$
begin
  if (select count(*) from v10180_fixture.business_rows
      where operation_key = 'op-concurrent-conflict-v10186') <> 1 then
    raise exception 'conflicting_concurrent_requests_created_duplicate_business_rows';
  end if;
  if (select count(*) from v10180_fixture.audit_events
      where operation_key = 'op-concurrent-conflict-v10186') <> 1 then
    raise exception 'conflicting_concurrent_requests_created_duplicate_audit_events';
  end if;
  if (select count(*) from v10180_fixture.operation_ledger
      where operation_key = 'op-concurrent-conflict-v10186'
        and status = 'completed') <> 1 then
    raise exception 'conflicting_concurrent_requests_did_not_complete_exactly_once';
  end if;
  if (select count(*) from v10180_fixture.operation_ledger
      where operation_key = 'op-concurrent-conflict-v10186'
        and actor_id = '11111111-1111-4111-8111-111111111111'
        and scope_key = 'TAMBON-A') <> 1 then
    raise exception 'conflicting_concurrent_request_ledger_identity_mismatch';
  end if;
end
$assert_conflict$;

drop trigger test_only_conflict_delay on v10180_fixture.business_rows;
drop function v10180_fixture.test_only_conflict_delay();
