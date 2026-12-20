\set ON_ERROR_STOP on

-- Run after two parallel identical V101.63 RPC calls have completed.
do $test$
declare
  v_relationship uuid;
  v_member uuid;
  v_fund uuid;
begin
  select id into v_relationship
  from public.v67_member_funds
  where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
    and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-2');

  select id into v_member from public.v67_members
  where first_name='Fixture' and last_name='BanLao2';
  select id into v_fund from public.v67_funds
  where fund_code='RLS-LOCAL-BAN-LAO-2';

  if v_relationship is null or not exists (
    select 1 from public.v67_member_funds
    where id=v_relationship
      and member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id=v_fund
  ) then
    raise exception 'Concurrent fixture relationship did not reach expected target identity';
  end if;

  if (select count(*) from public.v70_sync_operations
      where user_id='11111111-1111-4111-8111-111111111111'
        and operation_key='amfc:v10163-concurrent-key-001'
        and entity_type='member_fund'
        and operation_type='update'
        and entity_id=v_relationship
        and status='completed') <> 1 then
    raise exception 'Concurrent same-key requests did not create exactly one completed ledger row';
  end if;

  if (select count(*) from public.v67_audit_events
      where entity_type='v67_member_funds'
        and entity_id=v_relationship::text
        and action='ADMIN_CORRECT'
        and metadata->>'operation_key'='amfc:v10163-concurrent-key-001') <> 1 then
    raise exception 'Concurrent same-key requests created more than one command audit event';
  end if;
end
$test$;
