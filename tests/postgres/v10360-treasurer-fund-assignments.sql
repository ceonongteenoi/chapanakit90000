\set ON_ERROR_STOP on

-- Synthetic fixtures are created by v101-rls-runtime.sql in disposable PostgreSQL.
-- Apply V101.54/V101.55/V101.60/V101.63/V101.65 and V103.60 before this test.
-- V101.54 intentionally deactivates the second baseline fund; add a fresh active
-- same-tambon fund so unassigned-vs-assigned behavior is tested independently.
insert into public.v67_funds (fund_code, name, tambon_id, is_central, is_active)
select
  'RLS-LOCAL-BAN-LAO-3',
  'RLS Test Third Local Fund BanLao',
  (select id from public.v67_tambons where code='BAN_LAO'),
  false,
  true
where not exists (
  select 1 from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-3'
);

-- Second synthetic Treasurer in BanLao verifies many-Treasurers-per-fund behavior.
insert into auth.users (id, raw_app_meta_data, raw_user_meta_data)
values (
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  '{"app_role":"treasurer"}',
  '{"display_name":"V103.60 Second BanLao Treasurer"}'
);
update public.v67_profiles
set tambon_id=(select id from public.v67_tambons where code='BAN_LAO')
where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';

-- Ensure a deterministic active relationship fixture for the fund-read RLS assertion.
do $fixture$
declare
  v_member uuid := (select id from public.v67_members where first_name='Fixture' and last_name='BanLao');
  v_fund uuid := (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
begin
  update public.v67_member_funds
  set status='active'
  where member_id=v_member and fund_id=v_fund;
  if not found then
    insert into public.v67_member_funds(member_id,fund_id,status)
    values (v_member,v_fund,'active');
  end if;

  -- Preserve the central-fund relationship fixture consumed by the later V101.63
  -- conflict/replay tests; it remains invisible to Treasurer under this migration.
  if not exists (
    select 1 from public.v67_member_funds mf
    where mf.member_id=v_member
      and mf.fund_id=(select id from public.v67_funds where fund_code='RLS-CENTRAL')
  ) then
    insert into public.v67_member_funds(member_id,fund_id,status)
    values (v_member,(select id from public.v67_funds where fund_code='RLS-CENTRAL'),'active');
  end if;
end
$fixture$;

-- Admin can assign an active Treasurer to a same-tambon active non-central fund.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config(
  'test.v10360_assignment_id',
  public.v67_admin_assign_treasurer_fund(
    '55555555-5555-4555-8555-555555555555',
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
    'Approved Treasurer scope assignment'
  )->>'assignment_id',
  true
);
-- Repeated grant is idempotent and does not create a second active assignment.
do $test$
declare
  v_first uuid := current_setting('test.v10360_assignment_id')::uuid;
  v_second uuid;
begin
  select (public.v67_admin_assign_treasurer_fund(
    '55555555-5555-4555-8555-555555555555',
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
    'Repeated assignment request must be harmless'
  )->>'assignment_id')::uuid into v_second;

  if v_first is distinct from v_second then
    raise exception 'Duplicate assignment was not idempotent';
  end if;
end
$test$;
commit;

-- Admin can read active and revoked assignment history through the gated RPC.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
declare
  v_result jsonb;
begin
  v_result := public.v67_admin_list_treasurer_fund_assignments();
  if jsonb_typeof(v_result->'assignments') <> 'array'
     or jsonb_array_length(v_result->'assignments') <> 1 then
    raise exception 'Admin assignment history RPC should return the current assignment';
  end if;
  if v_result->'assignments'->0->>'user_id' <> '55555555-5555-4555-8555-555555555555'
     or v_result->'assignments'->0->>'fund_code' <> 'RLS-LOCAL-BAN-LAO' then
    raise exception 'Admin assignment history RPC returned incorrect identity mapping';
  end if;
end
$test$;
commit;

-- Non-Admin callers cannot read the private assignment history through the RPC.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    perform public.v67_admin_list_treasurer_fund_assignments();
    raise exception 'Treasurer unexpectedly read assignment history';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- A second active Treasurer in the same tambon may be assigned to the same fund.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.v67_admin_assign_treasurer_fund(
  'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
  'Second Treasurer assigned to same local fund'
);
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true);
do $test$
begin
  if not private.v67_treasurer_has_fund_access(
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
    'funds.read'
  ) then
    raise exception 'Second same-tambon Treasurer should access the shared assigned fund';
  end if;
end
$test$;
rollback;

-- Assignment creation is recorded by the existing immutable row-audit chain.
do $test$
begin
  if not exists (
    select 1 from public.v67_audit_events
    where entity_type='v67_user_fund_assignments'
      and actor_id='11111111-1111-4111-8111-111111111111'::uuid
      and actor_role='admin'
      and action='INSERT'
  ) then
    raise exception 'Treasurer assignment insert did not produce an Admin-attributed audit event';
  end if;
end
$test$;

-- Treasurer can read only the assigned fund and member-fund link, not a same-tambon unassigned fund.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
declare
  v_funds bigint;
  v_links bigint;
  v_assigned uuid := (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
  v_unassigned uuid := (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-3');
  v_central uuid := (select id from public.v67_funds where fund_code='RLS-CENTRAL');
  v_cross_tambon uuid := (select id from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA');
begin
  if not private.v67_treasurer_has_fund_access(v_assigned, 'funds.read') then
    raise exception 'Assigned same-tambon fund should be accessible';
  end if;
  if not private.v67_has_permission('members.read') then
    raise exception 'Treasurer fixture should retain members.read capability';
  end if;
  if not private.v67_treasurer_has_fund_access(v_assigned, 'members.read') then
    raise exception 'Assigned fund should pass the members.read assignment predicate';
  end if;
  if (select count(*) from public.v67_members) <> 2 then
    raise exception 'Treasurer fixture should see its same-tambon synthetic member';
  end if;
  if private.v67_treasurer_has_fund_access(v_unassigned, 'funds.update') then
    raise exception 'Permission override must not bypass missing assignment';
  end if;
  if private.v67_treasurer_has_fund_access(v_central, 'payments.read') then
    raise exception 'Central fund must be denied';
  end if;
  if private.v67_treasurer_has_fund_access(v_cross_tambon, 'payments.read') then
    raise exception 'Cross-tambon fund must be denied';
  end if;

  select count(*) into v_funds from public.v67_funds;
  if v_funds <> 1 then
    raise exception 'Treasurer should see exactly one assigned fund, saw %', v_funds;
  end if;

  select count(*) into v_links from public.v67_member_funds;
  if v_links <> 1 then
    raise exception 'Treasurer should see only the member-fund link for the assigned fund, saw %', v_links;
  end if;
end
$test$;
rollback;

-- An assigned Treasurer cannot mutate a fund's tambon, central status or active state.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    update public.v67_funds
    set tambon_id=(select id from public.v67_tambons where code='NONG_BUA')
    where fund_code='RLS-LOCAL-BAN-LAO';
    raise exception 'Treasurer changed fund tambon unexpectedly';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.v67_funds set is_central=true
    where fund_code='RLS-LOCAL-BAN-LAO';
    raise exception 'Treasurer changed fund to central unexpectedly';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.v67_funds set is_active=false
    where fund_code='RLS-LOCAL-BAN-LAO';
    raise exception 'Treasurer deactivated fund unexpectedly';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- Admin cannot assign a cross-tambon fund or a central fund, even when the target is an active Treasurer.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    perform public.v67_admin_assign_treasurer_fund(
      '55555555-5555-4555-8555-555555555555',
      (select id from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA'),
      'Cross tambon assignment must fail'
    );
    raise exception 'Cross-tambon assignment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.v67_admin_assign_treasurer_fund(
      '55555555-5555-4555-8555-555555555555',
      (select id from public.v67_funds where fund_code='RLS-CENTRAL'),
      'Central fund assignment must fail'
    );
    raise exception 'Central fund assignment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.v67_admin_assign_treasurer_fund(
      '55555555-5555-4555-8555-555555555555',
      (select id from public.v67_funds where fund_code='RLS-INACTIVE-BAN-LAO'),
      'Inactive fund assignment must fail'
    );
    raise exception 'Inactive fund assignment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.v67_admin_assign_treasurer_fund(
      '66666666-6666-4666-8666-666666666666',
      (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
      'Treasurer profile tambon mismatch must fail'
    );
    raise exception 'Target Treasurer tambon mismatch unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- A Treasurer cannot grant assignments; the RPC always derives actor role from auth.uid().
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  begin
    perform public.v67_admin_assign_treasurer_fund(
      '55555555-5555-4555-8555-555555555555',
      (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-3'),
      'Treasurer must not self assign additional funds'
    );
    raise exception 'Treasurer assignment RPC unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- Multiple assignments per Treasurer are supported; revocation takes effect immediately.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.v67_admin_assign_treasurer_fund(
  '55555555-5555-4555-8555-555555555555',
  (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-3'),
  'Second same-tambon fund assignment'
);
commit;

-- Multiple Treasurers may be assigned to the same fund; each still stays in their own tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.v67_admin_assign_treasurer_fund(
  '66666666-6666-4666-8666-666666666666',
  (select id from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA'),
  'Second Treasurer assignment to same-tambon fund'
);
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', true);
do $test$
begin
  if not private.v67_treasurer_has_fund_access(
    (select id from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA'),
    'funds.read'
  ) then
    raise exception 'Second Treasurer assigned to the fund should have access';
  end if;
end
$test$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
declare v_count bigint;
begin
  if not private.v67_treasurer_has_fund_access(
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-3'),
    'funds.read'
  ) then
    raise exception 'Second assigned fund should be accessible';
  end if;
  select count(*) into v_count from public.v67_funds;
  if v_count <> 2 then
    raise exception 'Treasurer should see both assigned funds, saw %', v_count;
  end if;
end
$test$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.v67_admin_revoke_treasurer_fund(
  '55555555-5555-4555-8555-555555555555',
  (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
  'Treasurer assignment revoked for regression test'
);
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  if private.v67_treasurer_has_fund_access(
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
    'funds.read'
  ) then
    raise exception 'Revoked assignment remained accessible';
  end if;
  if not private.v67_treasurer_has_fund_access(
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO-3'),
    'funds.read'
  ) then
    raise exception 'Other active assignment should remain accessible';
  end if;
end
$test$;
rollback;

-- Permission overrides remain a capability switch, never an assignment bypass.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $test$
begin
  if private.v67_treasurer_has_fund_access(
    (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
    'funds.update'
  ) then
    raise exception 'Permission override must not restore revoked fund assignment';
  end if;
end
$test$;
rollback;

-- Claims UPDATE is deliberately limited to Admin/Executive; Storage is untouched.
do $test$
declare v_qual text;
begin
  select qual into v_qual
  from pg_policies
  where schemaname='public' and tablename='v67_claims'
    and policyname='v67_claims_update';
  if v_qual is null or v_qual ilike '%treasurer%' then
    raise exception 'Treasurer claims UPDATE must remain denied';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname ilike '%v10360%'
  ) then
    raise exception 'V103.60 must not add Storage policies';
  end if;
end
$test$;
