\set ON_ERROR_STOP on

-- Runs after V101.54 and V101.55 in the disposable PostgreSQL 17 workflow.
-- No Production records or services are used.

-- Trigger catalog and private capability privilege assertions.
do $test$
begin
  if not exists (
    select 1 from pg_trigger t
    join pg_proc p on p.oid=t.tgfoid
    where t.tgrelid='public.v67_member_funds'::regclass
      and t.tgname='v67_member_funds_lifecycle_guard'
      and not t.tgisinternal and t.tgenabled='O'
      and p.proname='v67_guard_member_fund_lifecycle'
  ) then
    raise exception 'Enabled member-fund lifecycle guard trigger is missing';
  end if;

  if not exists (
    select 1 from pg_trigger t
    join pg_proc p on p.oid=t.tgfoid
    where t.tgrelid='public.v67_member_funds'::regclass
      and t.tgname='v67_member_funds_audit'
      and not t.tgisinternal and t.tgenabled='O'
      and p.proname='v67_audit_row'
  ) then
    raise exception 'Enabled member-fund row-audit trigger is missing';
  end if;

  if has_table_privilege('authenticated','private.v67_member_fund_correction_capabilities','SELECT')
     or has_table_privilege('authenticated','private.v67_member_fund_correction_capabilities','INSERT')
     or has_table_privilege('authenticated','private.v67_member_fund_correction_capabilities','UPDATE')
     or has_table_privilege('authenticated','private.v67_member_fund_correction_capabilities','DELETE')
     or has_table_privilege('anon','private.v67_member_fund_correction_capabilities','SELECT')
     or has_table_privilege('service_role','private.v67_member_fund_correction_capabilities','INSERT') then
    raise exception 'A client/API role unexpectedly has capability-table privileges';
  end if;
end
$test$;

-- Even an Admin with temporarily restored direct identity column grants cannot
-- forge the old V101.55 custom-GUC bypass.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config('app.v67_member_fund_correction', 'on', true);
select set_config('app.v67_member_fund_correction_reason', 'Forged direct correction attempt', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
    where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
    raise exception 'Forged Admin custom-GUC identity update unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- The same forged values do not authorize a Treasurer direct identity update.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
select set_config('app.v67_member_fund_correction', 'on', true);
select set_config('app.v67_member_fund_correction_reason', 'Forged Treasurer correction attempt', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
    where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
    raise exception 'Forged Treasurer custom-GUC identity update unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;

-- Authorized Admin RPC consumes the capability exactly once, writes the new
-- identity, and emits both the row audit and reason-bearing command event.
begin;
select set_config('test.v10160_relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.v10160_old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), true);
select set_config('test.v10160_old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), true);
select set_config('test.v10160_new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), true);
select set_config('test.v10160_new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-CENTRAL'), true);
select set_config('test.v10160_reason', 'Verified correction after register review', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.v67_admin_correct_member_fund_relationship(
  current_setting('test.v10160_relationship_id')::uuid,
  current_setting('test.v10160_old_member_id')::uuid,
  current_setting('test.v10160_old_fund_id')::uuid,
  current_setting('test.v10160_new_member_id')::uuid,
  current_setting('test.v10160_new_fund_id')::uuid,
  current_setting('test.v10160_reason')
);
reset role;
do $test$
declare
  v_id uuid := current_setting('test.v10160_relationship_id')::uuid;
  v_command_id bigint;
  v_command_prev text;
  v_prior_hash text;
begin
  if not exists (
    select 1 from public.v67_member_funds
    where id=v_id
      and member_id=current_setting('test.v10160_new_member_id')::uuid
      and fund_id=current_setting('test.v10160_new_fund_id')::uuid
  ) then
    raise exception 'Admin correction did not update the relationship identity';
  end if;

  if not exists (
    select 1 from public.v67_audit_events
    where entity_type='v67_member_funds' and entity_id=v_id::text
      and actor_id='11111111-1111-4111-8111-111111111111'::uuid
      and action='UPDATE' and changed_fields @> array['member_id','fund_id']
  ) then
    raise exception 'Row-level Admin correction audit event is missing';
  end if;

  select id, prev_hash into v_command_id, v_command_prev
  from public.v67_audit_events
  where entity_type='v67_member_funds' and entity_id=v_id::text
    and actor_id='11111111-1111-4111-8111-111111111111'::uuid
    and action='ADMIN_CORRECT'
    and metadata->>'reason'=current_setting('test.v10160_reason')
    and metadata->>'admin_identity_correction'='true'
  order by id desc limit 1;

  if v_command_id is null then
    raise exception 'Reason-bearing Admin command audit event is missing';
  end if;

  select event_hash into v_prior_hash
  from public.v67_audit_events where id < v_command_id
  order by id desc limit 1;

  if v_command_prev is distinct from coalesce(v_prior_hash,'GENESIS') then
    raise exception 'Admin correction command audit is not chained to preceding row audit';
  end if;

  if exists (
    select 1 from private.v67_member_fund_correction_capabilities
    where transaction_id=pg_current_xact_id()
      and backend_pid=pg_backend_pid()
  ) then
    raise exception 'One-use correction capability was not consumed';
  end if;
end
$test$;
rollback;

-- A non-Admin cannot invoke the correction command even with arbitrary GUC values.
begin;
select set_config('test.v10160_relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
select set_config('app.v67_member_fund_correction', 'on', true);
select set_config('app.v67_member_fund_correction_reason', 'Forged command attempt', true);
do $test$
begin
  begin
    perform public.v67_admin_correct_member_fund_relationship(
      current_setting('test.v10160_relationship_id')::uuid,
      (select id from public.v67_members where first_name='Fixture' and last_name='BanLao'),
      (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'),
      (select id from public.v67_members where first_name='Fixture' and last_name='BanLao2'),
      (select id from public.v67_funds where fund_code='RLS-CENTRAL'),
      'Forged command attempt with sufficient reason'
    );
    raise exception 'Treasurer unexpectedly invoked Admin correction RPC';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;
rollback;


-- A forced failure in the reason-bearing command audit must roll back the
-- relationship mutation, row audit, and consumed capability as one unit.
begin;
create or replace function private.v10160_test_fail_admin_correct_audit()
returns trigger
language plpgsql
as $function$
begin
  if new.action = 'ADMIN_CORRECT' then
    raise exception 'v10160_forced_command_audit_failure';
  end if;
  return new;
end;
$function$;
drop trigger if exists v10160_test_fail_admin_correct_audit on public.v67_audit_events;
create trigger v10160_test_fail_admin_correct_audit
before insert on public.v67_audit_events
for each row execute function private.v10160_test_fail_admin_correct_audit();

select set_config('test.v10160_relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.v10160_old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), true);
select set_config('test.v10160_old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), true);
select set_config('test.v10160_new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), true);
select set_config('test.v10160_new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-CENTRAL'), true);
select set_config('test.v10160_reason', 'Forced audit failure rollback verification', true);
select set_config('test.v10160_audit_before',
  (select count(*)::text from public.v67_audit_events
   where entity_type='v67_member_funds'
     and entity_id=current_setting('test.v10160_relationship_id')), true);

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    perform public.v67_admin_correct_member_fund_relationship(
      current_setting('test.v10160_relationship_id')::uuid,
      current_setting('test.v10160_old_member_id')::uuid,
      current_setting('test.v10160_old_fund_id')::uuid,
      current_setting('test.v10160_new_member_id')::uuid,
      current_setting('test.v10160_new_fund_id')::uuid,
      current_setting('test.v10160_reason')
    );
    raise exception 'V101.60 correction unexpectedly survived forced command-audit failure';
  exception when raise_exception then
    if sqlerrm <> 'v10160_forced_command_audit_failure' then
      raise;
    end if;
  end;
end
$test$;
reset role;

do $test$
declare
  v_id uuid := current_setting('test.v10160_relationship_id')::uuid;
  v_audit_after bigint;
begin
  if not exists (
    select 1 from public.v67_member_funds
    where id=v_id
      and member_id=current_setting('test.v10160_old_member_id')::uuid
      and fund_id=current_setting('test.v10160_old_fund_id')::uuid
  ) then
    raise exception 'Relationship identity survived a failed command audit';
  end if;

  select count(*) into v_audit_after
  from public.v67_audit_events
  where entity_type='v67_member_funds'
    and entity_id=v_id::text;

  if v_audit_after <> current_setting('test.v10160_audit_before')::bigint then
    raise exception 'One or more audit events survived a failed command audit';
  end if;

  if exists (
    select 1 from private.v67_member_fund_correction_capabilities
    where transaction_id=pg_current_xact_id()
      and backend_pid=pg_backend_pid()
  ) then
    raise exception 'Correction capability survived failed command transaction';
  end if;
end
$test$;
drop trigger v10160_test_fail_admin_correct_audit on public.v67_audit_events;
drop function private.v10160_test_fail_admin_correct_audit();
rollback;


-- Simulate the narrow race where a capability was minted for an active
-- target fund, but that fund becomes inactive before the row update. The
-- trigger must recheck the target under a share lock and reject the mutation.
begin;
select set_config('test.v10160_race_relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.v10160_race_old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), true);
select set_config('test.v10160_race_old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), true);
select set_config('test.v10160_race_new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), true);
select set_config('test.v10160_race_new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-INACTIVE-BAN-LAO'), true);

insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '11111111-1111-4111-8111-111111111111'::uuid,
  current_setting('test.v10160_race_relationship_id')::uuid,
  current_setting('test.v10160_race_old_member_id')::uuid,
  current_setting('test.v10160_race_old_fund_id')::uuid,
  current_setting('test.v10160_race_new_member_id')::uuid,
  current_setting('test.v10160_race_new_fund_id')::uuid
);

grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10160_race_new_member_id')::uuid,
        fund_id=current_setting('test.v10160_race_new_fund_id')::uuid
    where id=current_setting('test.v10160_race_relationship_id')::uuid;
    raise exception 'Active relationship was reassigned to an inactive fund despite the capability';
  exception when check_violation then
    null;
  end;
end
$test$;
reset role;

do $test$
begin
  if not exists (
    select 1 from public.v67_member_funds
    where id=current_setting('test.v10160_race_relationship_id')::uuid
      and member_id=current_setting('test.v10160_race_old_member_id')::uuid
      and fund_id=current_setting('test.v10160_race_old_fund_id')::uuid
  ) then
    raise exception 'Inactive target-fund race test changed the relationship';
  end if;
end
$test$;
rollback;
