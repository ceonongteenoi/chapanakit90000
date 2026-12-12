-- V99 read-only document authorization policy inspection.
-- Catalog metadata only. No business rows, Storage object names, or member data.
-- Safe to run with a read-only SQL role that can inspect these catalogs.

with target_tables as (
  select c.oid, n.nspname as schema_name, c.relname as table_name,
         c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where (n.nspname = 'public' and c.relname = 'v67_documents')
     or (n.nspname = 'storage' and c.relname = 'objects')
),
policies as (
  select p.schemaname, p.tablename, p.policyname, p.permissive,
         p.roles, p.cmd, p.qual, p.with_check
  from pg_policies p
  where (p.schemaname = 'public' and p.tablename = 'v67_documents')
     or (p.schemaname = 'storage' and p.tablename = 'objects')
),
grants as (
  select table_schema, table_name, grantee, privilege_type, is_grantable
  from information_schema.role_table_grants
  where (table_schema = 'public' and table_name = 'v67_documents')
     or (table_schema = 'storage' and table_name = 'objects')
)
select jsonb_build_object(
  'inspection', 'V99_DOCUMENT_AUTHORIZATION_CATALOG_ONLY',
  'tables', coalesce((
    select jsonb_agg(jsonb_build_object(
      'schema', schema_name, 'table', table_name,
      'rls_enabled', rls_enabled, 'force_rls', force_rls
    ) order by schema_name, table_name)
    from target_tables
  ), '[]'::jsonb),
  'policies', coalesce((
    select jsonb_agg(jsonb_build_object(
      'schema', schemaname, 'table', tablename,
      'name', policyname, 'permissive', permissive,
      'roles', roles, 'command', cmd,
      'using_expression', qual, 'check_expression', with_check
    ) order by schemaname, tablename, policyname)
    from policies
  ), '[]'::jsonb),
  'grants', coalesce((
    select jsonb_agg(jsonb_build_object(
      'schema', table_schema, 'table', table_name,
      'grantee', grantee, 'privilege', privilege_type,
      'grantable', is_grantable
    ) order by table_schema, table_name, grantee, privilege_type)
    from grants
  ), '[]'::jsonb)
) as document_authorization_catalog_report;
