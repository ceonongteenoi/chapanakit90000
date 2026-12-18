-- V101.52 — Read-only PostgREST privilege and RLS inventory.
-- SELECT-only diagnostic. Run manually in a trusted SQL Editor session if approved.
-- Do not treat this report as proof of endpoint exposure or exploitability.
-- It inventories effective table privileges, explicit column grants, RLS policies,
-- schema usage, and the PostgREST exposed-schema setting separately.
-- No schema, role, policy, grant, or application data is modified.

-- A. Effective privileges and RLS flags for exposed public relations.
-- Roles absent from this database are naturally omitted.
select
  r.rolname as database_role,
  c.oid::regclass::text as relation_name,
  c.relkind as relation_kind,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced,
  r.rolbypassrls as role_bypasses_rls,
  has_schema_privilege(r.rolname, n.oid, 'USAGE') as schema_usage,
  has_table_privilege(r.rolname, c.oid, 'SELECT') as can_select,
  has_table_privilege(r.rolname, c.oid, 'INSERT') as can_insert,
  has_table_privilege(r.rolname, c.oid, 'UPDATE') as can_update,
  has_table_privilege(r.rolname, c.oid, 'DELETE') as can_delete,
  has_table_privilege(r.rolname, c.oid, 'TRUNCATE') as can_truncate
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
cross join pg_catalog.pg_roles r
where n.nspname = 'public'
  and c.relkind in ('r', 'p', 'v', 'm', 'f')
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by c.relname, r.rolname;

-- B. Explicit column-level grants (separate from effective table-level privileges).
select
  grantee as database_role,
  table_name as relation_name,
  column_name,
  privilege_type,
  is_grantable
from information_schema.column_privileges
where table_schema = 'public'
  and grantee in ('anon', 'authenticated', 'service_role')
order by table_name, grantee, column_name, privilege_type;

-- C. RLS policy inventory, including command, role targets, and predicates.
-- A policy listing alone does not prove that a role has the underlying table grant.
select
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual as using_expression,
  with_check as with_check_expression
from pg_catalog.pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- D. Schema exposure context. A NULL setting means it was not visible/set here;
-- verify the deployed PostgREST configuration separately when needed.
select
  current_setting('pgrst.db_schemas', true) as postgrest_db_schemas,
  r.rolname as database_role,
  has_schema_privilege(r.rolname, n.oid, 'USAGE') as has_public_schema_usage
from pg_catalog.pg_roles r
cross join pg_catalog.pg_namespace n
where n.nspname = 'public'
  and r.rolname in ('anon', 'authenticated', 'service_role')
order by r.rolname;
