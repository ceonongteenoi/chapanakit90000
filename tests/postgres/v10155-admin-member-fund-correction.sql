\set ON_ERROR_STOP on

-- Synthetic Admin-only correction regression; runs only after V101.54 in disposable PostgreSQL.

-- A Treasurer cannot invoke the correction command.
begin;
select set_config('test.relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), true);
select set_config('test.old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), true);
select set_config('test.new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), true);
select set_config('test.new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-CENTRAL'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    perform public.v67_admin_correct_member_fund_relationship(
      current_setting('test.relationship_id')::uuid,
      current_setting('test.old_member_id')::uuid,
      current_setting('test.old_fund_id')::uuid,
      current_setting('test.new_member_id')::uuid,
      current_setting('test.new_fund_id')::uuid,
      'Verified correction after register review'
    );
    raise exception 'Treasurer unexpectedly invoked Admin correction command';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- Admin correction updates identity and appends a reason-bearing command audit event.
begin;
select set_config('test.relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), true);
select set_config('test.old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), true);
select set_config('test.new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), true);
select set_config('test.new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-CENTRAL'), true);
select set_config('test.correction_reason', 'Verified correction after register review', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.v67_admin_correct_member_fund_relationship(
  current_setting('test.relationship_id')::uuid,
  current_setting('test.old_member_id')::uuid,
  current_setting('test.old_fund_id')::uuid,
  current_setting('test.new_member_id')::uuid,
  current_setting('test.new_fund_id')::uuid,
  current_setting('test.correction_reason')
);
reset role;
do $test$
declare
  v_id uuid := current_setting('test.relationship_id')::uuid;
  v_audit_id bigint;
  v_prev_hash text;
  v_command_prev text;
begin
  if not exists (
    select 1 from public.v67_member_funds
    where id=v_id
      and member_id=current_setting('test.new_member_id')::uuid
      and fund_id=current_setting('test.new_fund_id')::uuid
  ) then
    raise exception 'Admin correction did not update the relationship identity';
  end if;

  if not exists (
    select 1 from public.v67_audit_events
    where entity_type='v67_member_funds'
      and entity_id=v_id::text
      and actor_id='11111111-1111-4111-8111-111111111111'::uuid
      and actor_role='admin'
      and action='UPDATE'
      and changed_fields @> array['member_id','fund_id']
  ) then
    raise exception 'Row-level audit event for Admin correction is missing';
  end if;

  select id, prev_hash into v_audit_id, v_command_prev
  from public.v67_audit_events
  where entity_type='v67_member_funds'
    and entity_id=v_id::text
    and actor_id='11111111-1111-4111-8111-111111111111'::uuid
    and action='ADMIN_CORRECT'
    and metadata->>'reason'=current_setting('test.correction_reason')
    and metadata->>'admin_identity_correction'='true'
  order by id desc
  limit 1;

  if v_audit_id is null then
    raise exception 'Reason-bearing Admin correction audit event is missing';
  end if;

  select event_hash into v_prev_hash
  from public.v67_audit_events
  where id < v_audit_id
  order by id desc
  limit 1;

  if v_command_prev is distinct from coalesce(v_prev_hash, 'GENESIS') then
    raise exception 'Admin correction audit event is not chained to the prior event';
  end if;
end
$test$;
rollback;

-- Optimistic concurrency guard rejects stale expected identity without changing rows.
begin;
select set_config('test.relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    perform public.v67_admin_correct_member_fund_relationship(
      current_setting('test.relationship_id')::uuid,
      '99999999-9999-4999-8999-999999999999'::uuid,
      '99999999-9999-4999-8999-999999999999'::uuid,
      '22222222-2222-4222-8222-222222222222'::uuid,
      '33333333-3333-4333-8333-333333333333'::uuid,
      'Stale identity correction test reason'
    );
    raise exception 'Stale expected identity unexpectedly succeeded';
  exception when serialization_failure then
    null;
  end;
end
$test$;
rollback;
