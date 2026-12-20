\\set ON_ERROR_STOP on
-- V103.15 negative security-boundary checks against the V103.13 disposable fixture.
-- This does not emulate signed JWT verification, GoTrue, PostgREST, or Production RLS.

do $security_boundary$
declare
  v_function oid := 'v10313_fixture.submit_application(uuid,text,integer,text,text,integer)'::regprocedure;
  v_args text;
begin
  if has_table_privilege('authenticated','v10313_fixture.applications','SELECT')
     or has_table_privilege('authenticated','v10313_fixture.applications','INSERT')
     or has_table_privilege('authenticated','v10313_fixture.applications','UPDATE')
     or has_table_privilege('authenticated','v10313_fixture.commands','SELECT')
     or has_table_privilege('authenticated','v10313_fixture.history','SELECT')
     or has_table_privilege('authenticated','v10313_fixture.audit','SELECT')
     or has_table_privilege('authenticated','v10313_fixture.outbox','SELECT') then
    raise exception 'authenticated role has direct table access to protected fixture data';
  end if;

  if exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    where p.oid=v_function and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then
    raise exception 'PUBLIC can execute the application command';
  end if;
  if not has_function_privilege('authenticated',v_function,'EXECUTE') then
    raise exception 'authenticated cannot execute the narrowly exposed command';
  end if;

  select pg_get_function_arguments(v_function) into v_args;
  if v_args ilike '%actor%' or v_args ilike '%role%' or v_args ilike '%fund_id%' then
    raise exception 'command accepts caller-supplied actor, role, or fund authority';
  end if;

  if (select prosecdef from pg_proc where oid=v_function) is not true then
    raise exception 'command must execute with its controlled definer boundary';
  end if;
  if not exists (
    select 1 from pg_proc p, unnest(coalesce(p.proconfig, array[]::text[])) setting
    where p.oid=v_function and setting in ('search_path=""','search_path=')
  ) then
    raise exception 'command search_path is not pinned to empty';
  end if;
end
$security_boundary$;

-- Explicit limitation: auth.uid() is backed by a test-only session setting in
-- v101-bootstrap.sql. This fixture cannot prove JWT signature validation or
-- prevent a database client from setting that GUC. Never interpret this as
-- forged-claim resistance in Supabase.
