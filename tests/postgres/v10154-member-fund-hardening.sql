\set ON_ERROR_STOP on

-- Run after the baseline RLS smoke suite, using only disposable synthetic fixtures.
-- Establish a relationship that can be used to test inactive-fund reactivation.
insert into public.v67_member_funds (member_id, fund_id, status)
values (
  (select id from public.v67_members where first_name='Fixture' and last_name='BanLao2'),
  (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-2'),
  'ended'
);

update public.v67_funds
set is_active = false
where fund_code = 'RLS-LOCAL-BAN-LAO-2';

-- Inactive fund cannot receive a new relationship.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    insert into public.v67_member_funds (member_id, fund_id, status)
    values (
      (select id from public.v67_members where first_name='Fixture' and last_name='BanLao'),
      (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-2'),
      'active'
    );
    raise exception 'Inactive fund insert unexpectedly succeeded';
  exception when check_violation then
    null;
  end;
end
$test$;
rollback;

-- Inactive fund cannot be reactivated, but an existing relationship can be ended.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    update public.v67_member_funds set status='active'
    where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
      and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-2');
    raise exception 'Inactive fund reactivation unexpectedly succeeded';
  exception when check_violation then
    null;
  end;

  update public.v67_member_funds set status='inactive'
  where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
    and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-2');
  if not found then
    raise exception 'Existing relationship could not be inactivated after fund deactivation';
  end if;
end
$test$;
rollback;

-- Direct PostgREST identity mutation is blocked by column privileges.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
    where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
    raise exception 'member_id update unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.v67_member_funds
    set fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-2')
    where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
    raise exception 'fund_id update unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- Authenticated hard delete is blocked.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    delete from public.v67_member_funds
    where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
    raise exception 'member_funds DELETE unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- A permitted lifecycle update and its audit event commit/rollback together.
begin;
select set_config('test.audit_link_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.audit_before',
  (select count(*)::text from public.v67_audit_events
   where entity_type='v67_member_funds' and entity_id=current_setting('test.audit_link_id')), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
update public.v67_member_funds set status='ended'
where id=current_setting('test.audit_link_id')::uuid;
reset role;
do $test$
declare v_after bigint;
begin
  select count(*) into v_after from public.v67_audit_events
  where entity_type='v67_member_funds' and entity_id=current_setting('test.audit_link_id');
  if v_after <> current_setting('test.audit_before')::bigint + 1 then
    raise exception 'Lifecycle update did not emit exactly one row-audit event';
  end if;
  if not exists (
    select 1 from public.v67_audit_events
    where entity_type='v67_member_funds'
      and entity_id=current_setting('test.audit_link_id')
      and actor_id='55555555-5555-4555-8555-555555555555'::uuid
      and action='UPDATE'
  ) then
    raise exception 'Member-fund audit event is missing the authenticated actor';
  end if;
end
$test$;
rollback;
