-- V92 security parity inventory
-- READ-ONLY catalog diagnostics. Run separately against Supabase Production
-- and the isolated Neon V92 staging branch. Never export business table rows.
-- Compare the result sets between environments; policy counts alone are insufficient.

-- 1) Public table RLS state and policy counts.
select
  n.nspname as schema_name,
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as force_rls,
  count(p.policyname)::int as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p
  on p.schemaname = n.nspname
 and p.tablename = c.relname
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
group by n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
order by c.relname;

-- 2) Full policy expressions plus a stable expression fingerprint.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  md5(concat_ws(E'\\x1f', coalesce(qual, ''), coalesce(with_check, ''))) as expression_hash,
  qual,
  with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 3) Table ACLs for Supabase runtime roles and the isolated V70 API role.
select
  table_schema,
  table_name,
  grantee,
  privilege_type,
  is_grantable
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated', 'service_role', 'v70_api')
order by table_name, grantee, privilege_type;

-- 4) Authorization helper inventory. Hashes permit comparison without
-- copying function source into a report.
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as identity_arguments,
  pg_get_function_result(p.oid) as result_type,
  p.prosecdef as security_definer,
  coalesce(array_to_string(p.proconfig, ','), '') as function_config,
  md5(pg_get_functiondef(p.oid)) as function_definition_hash
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('private', 'public')
  and p.proname in (
    'v67_profile_role',
    'v67_profile_tambon',
    'v67_profile_member',
    'v67_has_permission',
    'v67_audit_row'
  )
order by n.nspname, p.proname;

-- 5) Platform dependency presence.
select
  to_regnamespace('auth') is not null as auth_schema_present,
  to_regprocedure('auth.uid()') is not null as auth_uid_present,
  to_regnamespace('private') is not null as private_schema_present,
  to_regnamespace('extensions') is not null as extensions_schema_present;

-- 6) Sync ledger constraints. This detects whether application is an
-- allowed entity without reading any ledger/business rows.
select
  c.conname,
  pg_get_constraintdef(c.oid) as constraint_definition
from pg_constraint c
join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname = 'v70_sync_operations'
order by c.conname;
