-- V100.90 read-only Storage metadata audit.
-- Safe to run in SQL Editor. Does not read object names, paths, or file contents.

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'docs';

select policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname like 'docs_%'
order by policyname;

select n.nspname as schema_name, p.proname, p.prosecdef as security_definer,
       p.proconfig, pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname = 'public' and p.proname = 'app_role')
   or (n.nspname = 'private' and p.proname = 'current_app_role')
order by n.nspname;

select
  has_schema_privilege('anon', 'private', 'USAGE') as anon_private_usage,
  has_schema_privilege('authenticated', 'private', 'USAGE') as authenticated_private_usage,
  has_function_privilege('anon', 'private.current_app_role()', 'EXECUTE') as anon_can_execute_current_app_role,
  has_function_privilege('authenticated', 'private.current_app_role()', 'EXECUTE') as authenticated_can_execute_current_app_role,
  has_function_privilege('anon', 'public.app_role()', 'EXECUTE') as anon_can_execute_public_app_role,
  has_function_privilege('authenticated', 'public.app_role()', 'EXECUTE') as authenticated_can_execute_public_app_role;
