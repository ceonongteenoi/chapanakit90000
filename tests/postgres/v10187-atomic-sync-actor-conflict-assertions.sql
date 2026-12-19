-- V101.87 assertions for same idempotency key used by two actors/scopes.
\set ON_ERROR_STOP on

do $assert_actor_conflict$
begin
  if (select count(*) from v10180_fixture.business_rows
      where operation_key = 'op-concurrent-actor-v10187') <> 1 then
    raise exception 'cross_actor_concurrency_created_duplicate_business_rows';
  end if;
  if (select count(*) from v10180_fixture.audit_events
      where operation_key = 'op-concurrent-actor-v10187') <> 1 then
    raise exception 'cross_actor_concurrency_created_duplicate_audit_events';
  end if;
  if (select count(*) from v10180_fixture.operation_ledger
      where operation_key = 'op-concurrent-actor-v10187'
        and status = 'completed') <> 1 then
    raise exception 'cross_actor_concurrency_did_not_complete_exactly_once';
  end if;
  if not exists (
    select 1 from v10180_fixture.operation_ledger
    where operation_key = 'op-concurrent-actor-v10187'
      and ((actor_id = '11111111-1111-4111-8111-111111111111' and scope_key = 'TAMBON-A')
        or (actor_id = '22222222-2222-4222-8222-222222222222' and scope_key = 'TAMBON-B'))
  ) then
    raise exception 'cross_actor_concurrency_ledger_actor_scope_mismatch';
  end if;
  if not exists (
    select 1
    from v10180_fixture.audit_events a
    join v10180_fixture.operation_ledger l using (operation_key)
    where a.operation_key = 'op-concurrent-actor-v10187'
      and a.actor_id = l.actor_id
  ) then
    raise exception 'cross_actor_concurrency_audit_actor_mismatch';
  end if;
end
$assert_actor_conflict$;

drop trigger test_only_actor_delay on v10180_fixture.business_rows;
drop function v10180_fixture.test_only_actor_delay();
