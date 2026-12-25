\set ON_ERROR_STOP on

-- Run after two parallel same-key/different-reason requests.
do $test$
declare
  v_relationship uuid;
  v_fund uuid;
begin
  select id into v_relationship
  from public.v67_member_funds
  where member_id=(select id from public.v67_members where first_name='ConflictTarget' and last_name='Fixture')
    and fund_id=(select id from public.v67_funds where fund_code='RLS-CENTRAL');

  select id into v_fund from public.v67_funds where fund_code='RLS-CENTRAL';

  if v_relationship is null or not exists (
    select 1 from public.v67_member_funds
    where id=v_relationship
      and member_id=(select id from public.v67_members where first_name='ConflictTarget' and last_name='Fixture')
      and fund_id=v_fund
  ) then
    raise exception 'Concurrent conflicting-payload winner did not apply the expected identity';
  end if;

  if (select count(*) from public.v70_sync_operations
      where user_id='11111111-1111-4111-8111-111111111111'
        and operation_key='amfc/v10163-conflict-key-001'
        and entity_type='member_fund'
        and operation_type='update'
        and entity_id=v_relationship
        and status='completed') <> 1 then
    raise exception 'Concurrent conflicting-payload requests did not produce exactly one completed ledger row';
  end if;

  if (select count(*) from public.v67_audit_events
      where entity_type='v67_member_funds'
        and entity_id=v_relationship::text
        and action='ADMIN_CORRECT'
        and metadata->>'operation_key'='amfc/v10163-conflict-key-001') <> 1 then
    raise exception 'Concurrent conflicting-payload requests produced more than one command audit event';
  end if;
end
$test$;
