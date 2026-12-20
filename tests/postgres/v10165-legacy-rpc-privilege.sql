-- V101.65: verify legacy RPC is fully retired and V2 remains authenticated-only.
-- The workflow deliberately reproduces Production's postgres/public function default ACL.

do $test$
declare
  v_legacy oid := to_regprocedure(
    'public.v67_admin_correct_member_fund_relationship(uuid,uuid,uuid,uuid,uuid,text)'
  );
  v_v2 oid := to_regprocedure(
    'public.v67_admin_correct_member_fund_relationship_v2(uuid,uuid,uuid,uuid,uuid,text,text)'
  );
  v_default_acl aclitem[];
begin
  if v_legacy is null then
    raise exception 'Legacy six-argument Admin correction RPC is missing';
  end if;
  if v_v2 is null then
    raise exception 'V101.63 seven-argument Admin correction RPC is missing';
  end if;

  -- Ensure the fixture really reproduces the Production postgres/public default grant.
  select d.defaclacl into v_default_acl
  from pg_default_acl d
  where d.defaclrole = (select oid from pg_roles where rolname = 'postgres')
    and d.defaclnamespace = 'public'::regnamespace
    and d.defaclobjtype = 'f';

  if v_default_acl is null or not exists (
    select 1
    from aclexplode(v_default_acl) a
    where a.grantee = (select oid from pg_roles where rolname = 'service_role')
      and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'Test fixture does not reproduce postgres/public default EXECUTE for service_role';
  end if;

  if has_function_privilege('anon', v_legacy, 'EXECUTE')
     or has_function_privilege('authenticated', v_legacy, 'EXECUTE')
     or has_function_privilege('service_role', v_legacy, 'EXECUTE') then
    raise exception 'Legacy six-argument RPC remains executable by an API role';
  end if;

  if exists (
    select 1
    from aclexplode(coalesce(
      (select proacl from pg_proc where oid = v_legacy),
      acldefault('f', (select proowner from pg_proc where oid = v_legacy))
    )) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'PUBLIC unexpectedly retains EXECUTE on legacy RPC';
  end if;

  if not has_function_privilege('authenticated', v_v2, 'EXECUTE') then
    raise exception 'authenticated is missing EXECUTE on V2 RPC';
  end if;
  if has_function_privilege('anon', v_v2, 'EXECUTE')
     or has_function_privilege('service_role', v_v2, 'EXECUTE') then
    raise exception 'V2 RPC has an unexpected API-role EXECUTE grant';
  end if;

  if exists (
    select 1
    from aclexplode(coalesce(
      (select proacl from pg_proc where oid = v_v2),
      acldefault('f', (select proowner from pg_proc where oid = v_v2))
    )) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'PUBLIC unexpectedly retains EXECUTE on V2 RPC';
  end if;
end
$test$;
