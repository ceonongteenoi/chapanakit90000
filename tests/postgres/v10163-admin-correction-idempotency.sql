\set ON_ERROR_STOP on

-- V101.63 runs after V101.60 and the real v70_sync_operations ledger migration.
-- Synthetic Auth/member/fund fixtures only; every business mutation is rolled back.

-- Catalog and direct-access boundary.
do $test$
declare
  v_function oid;
  v_owner text;
  v_config text[];
begin
  select p.oid, r.rolname, p.proconfig
    into v_function, v_owner, v_config
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  join pg_roles r on r.oid=p.proowner
  where n.nspname='public'
    and p.proname='v67_admin_correct_member_fund_relationship_v2'
    and p.pronargs=7
    and p.proargtypes[0]='uuid'::regtype
    and p.proargtypes[1]='uuid'::regtype
    and p.proargtypes[2]='uuid'::regtype
    and p.proargtypes[3]='uuid'::regtype
    and p.proargtypes[4]='uuid'::regtype
    and p.proargtypes[5]='text'::regtype
    and p.proargtypes[6]='text'::regtype
    and p.prosecdef;
  if v_function is null then
    raise exception 'V101.63 RPC missing exact signature or SECURITY DEFINER';
  end if;
  if not (v_config @> array['search_path=""']) then
    raise exception 'V101.63 RPC does not pin an empty search_path';
  end if;
  if v_owner in ('anon','authenticated','service_role','authenticator') then
    raise exception 'V101.63 RPC has an untrusted owner: %', v_owner;
  end if;
  if exists (
    select 1 from aclexplode(coalesce(
      (select proacl from pg_proc where oid=v_function),
      acldefault('f',(select proowner from pg_proc where oid=v_function))
    )) a
    where a.grantee=0 and a.privilege_type='EXECUTE'
  ) then
    raise exception 'PUBLIC unexpectedly has EXECUTE on V101.63 RPC';
  end if;
  if has_function_privilege('anon',v_function,'EXECUTE')
     or has_function_privilege('service_role',v_function,'EXECUTE')
     or not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'V101.63 RPC EXECUTE grants do not match the contract';
  end if;
  if has_table_privilege('anon','public.v70_sync_operations','SELECT')
     or has_table_privilege('authenticated','public.v70_sync_operations','SELECT')
     or has_table_privilege('authenticated','public.v70_sync_operations','INSERT')
     or has_table_privilege('authenticated','public.v70_sync_operations','UPDATE')
     or has_table_privilege('authenticated','public.v70_sync_operations','DELETE') then
    raise exception 'Browser role unexpectedly has direct ledger access';
  end if;

  if has_function_privilege('authenticated',
       'public.v67_admin_correct_member_fund_relationship(uuid,uuid,uuid,uuid,uuid,text)',
       'EXECUTE') then
    raise exception 'Legacy non-idempotent correction RPC remains executable';
  end if;

  if not has_function_privilege('authenticated',
       'public.v67_admin_correct_member_fund_relationship_v2(uuid,uuid,uuid,uuid,uuid,text,text)',
       'EXECUTE') then
    raise exception 'Authenticated role cannot execute the V101.63 RPC';
  end if;
end
$test$;

-- Set stable synthetic fixture identifiers for this isolated test database.
select set_config('test.v10163_relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), false);
select set_config('test.v10163_old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), false);
select set_config('test.v10163_old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), false);
select set_config('test.v10163_new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), false);
select set_config('test.v10163_new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-CENTRAL'), false);

-- First call commits. A second HTTP-like transaction must return the stored
-- response even though its expected-old identity is now stale.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('test.v10163_first_response',
  public.v67_admin_correct_member_fund_relationship_v2(
    current_setting('test.v10163_relationship_id')::uuid,
    current_setting('test.v10163_old_member_id')::uuid,
    current_setting('test.v10163_old_fund_id')::uuid,
    current_setting('test.v10163_new_member_id')::uuid,
    current_setting('test.v10163_new_fund_id')::uuid,
    'Verified correction after register review',
    'v10163-replay-key-001'
  )::text, false);
reset role;
select set_config('test.v10163_audit_count_after_first',
  (select count(*)::text from public.v67_audit_events
   where entity_type='v67_member_funds'
     and entity_id=current_setting('test.v10163_relationship_id')), false);
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('test.v10163_replay_response',
  public.v67_admin_correct_member_fund_relationship_v2(
    current_setting('test.v10163_relationship_id')::uuid,
    current_setting('test.v10163_old_member_id')::uuid,
    current_setting('test.v10163_old_fund_id')::uuid,
    current_setting('test.v10163_new_member_id')::uuid,
    current_setting('test.v10163_new_fund_id')::uuid,
    'Verified correction after register review',
    'v10163-replay-key-001'
  )::text, false);
reset role;

do $test$
begin
  if current_setting('test.v10163_first_response')::jsonb
     is distinct from current_setting('test.v10163_replay_response')::jsonb then
    raise exception 'same-key replay returned a different response';
  end if;
  if (select count(*) from public.v67_audit_events
      where entity_type='v67_member_funds'
        and entity_id=current_setting('test.v10163_relationship_id'))
     <> current_setting('test.v10163_audit_count_after_first')::bigint then
    raise exception 'row audit count changed on replay';
  end if;
  if (select count(*) from public.v70_sync_operations
      where user_id='11111111-1111-4111-8111-111111111111'
        and operation_key='amfc/v10163-replay-key-001'
        and status='completed') <> 1 then
    raise exception 'completed idempotency ledger row missing or duplicated';
  end if;
end
$test$;
commit;

-- Same key, changed normalized reason: conflict and no new audit/mutation.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
begin
  begin
    perform public.v67_admin_correct_member_fund_relationship_v2(
      current_setting('test.v10163_relationship_id')::uuid,
      current_setting('test.v10163_old_member_id')::uuid,
      current_setting('test.v10163_old_fund_id')::uuid,
      current_setting('test.v10163_new_member_id')::uuid,
      current_setting('test.v10163_new_fund_id')::uuid,
      'Different reason for the same command',
      'v10163-replay-key-001'
    );
    raise exception 'Changed payload unexpectedly reused the same key';
  exception when sqlstate '22023' then
    if sqlerrm <> 'OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD' then raise; end if;
  end;
end
$test$;
reset role;
rollback;

-- An audit failure must roll back the row update and ledger reservation together.
begin;
create or replace function private.v10163_test_fail_admin_correct_audit()
returns trigger
language plpgsql
as $function$
begin
  if new.action = 'ADMIN_CORRECT' then
    raise exception 'forced_v10163_audit_failure';
  end if;
  return new;
end;
$function$;
drop trigger if exists v10163_test_fail_admin_correct_audit on public.v67_audit_events;
create trigger v10163_test_fail_admin_correct_audit
before insert on public.v67_audit_events
for each row execute function private.v10163_test_fail_admin_correct_audit();

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
begin
  begin
    perform public.v67_admin_correct_member_fund_relationship_v2(
      current_setting('test.v10163_relationship_id')::uuid,
      current_setting('test.v10163_new_member_id')::uuid,
      current_setting('test.v10163_new_fund_id')::uuid,
      current_setting('test.v10163_old_member_id')::uuid,
      current_setting('test.v10163_old_fund_id')::uuid,
      'Rollback test correction after audit failure',
      'v10163-rollback-key-001'
    );
    raise exception 'Correction unexpectedly survived forced audit failure';
  exception when raise_exception then
    if sqlerrm <> 'forced_v10163_audit_failure' then raise; end if;
  end;
end
$test$;
reset role;

do $test$
begin
  if not exists (
    select 1 from public.v67_member_funds
    where id=current_setting('test.v10163_relationship_id')::uuid
      and member_id=current_setting('test.v10163_new_member_id')::uuid
      and fund_id=current_setting('test.v10163_new_fund_id')::uuid
  ) then
    raise exception 'Relationship was not preserved after failed correction';
  end if;
  if exists (
    select 1 from public.v70_sync_operations
    where user_id='11111111-1111-4111-8111-111111111111'
      and operation_key='amfc/v10163-rollback-key-001'
  ) then
    raise exception 'completed ledger row survived failed correction';
  end if;
end
$test$;
drop trigger v10163_test_fail_admin_correct_audit on public.v67_audit_events;
drop function private.v10163_test_fail_admin_correct_audit();

rollback;
