-- V101.61: verify the deployed PostgreSQL catalog boundary for the V101.60 RPC.
-- Run only after V101.60 in the disposable PostgreSQL 17 workflow.

do $test$
declare
  v_proc oid;
  v_owner name;
  v_config text[];
  v_acl aclitem[];
begin
  select p.oid, r.rolname, p.proconfig, p.proacl
    into v_proc, v_owner, v_config, v_acl
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_roles r on r.oid = p.proowner
  where n.nspname = 'public'
    and p.proname = 'v67_admin_correct_member_fund_relationship'
    and p.pronargs = 6
    and p.proargtypes[0] = 'uuid'::regtype
    and p.proargtypes[1] = 'uuid'::regtype
    and p.proargtypes[2] = 'uuid'::regtype
    and p.proargtypes[3] = 'uuid'::regtype
    and p.proargtypes[4] = 'uuid'::regtype
    and p.proargtypes[5] = 'text'::regtype;

  if v_proc is null then
    raise exception 'V101.60 Admin correction RPC is missing from pg_proc';
  end if;

  if not (select prosecdef from pg_proc where oid = v_proc) then
    raise exception 'Admin correction RPC must be SECURITY DEFINER';
  end if;

  if not coalesce(v_config @> array['search_path=""'], false) then
    raise exception 'Admin correction RPC must pin an empty search_path';
  end if;

  if v_owner in ('anon', 'authenticated', 'service_role', 'authenticator', 'PUBLIC') then
    raise exception 'Admin correction RPC has an untrusted API-role owner: %', v_owner;
  end if;

  if has_function_privilege('anon', v_proc, 'EXECUTE') then
    raise exception 'anon unexpectedly has EXECUTE on Admin correction RPC';
  end if;

  if not has_function_privilege('authenticated', v_proc, 'EXECUTE') then
    raise exception 'authenticated is missing EXECUTE on Admin correction RPC';
  end if;

  if has_function_privilege('service_role', v_proc, 'EXECUTE') then
    raise exception 'service_role unexpectedly has EXECUTE on Admin correction RPC';
  end if;

  if exists (
    select 1
    from aclexplode(coalesce(v_acl, acldefault('f', (select proowner from pg_proc where oid = v_proc)))) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'PUBLIC unexpectedly has EXECUTE on Admin correction RPC';
  end if;
end
$test$;
