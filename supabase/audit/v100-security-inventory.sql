-- V100.27 Supabase security inventory (READ ONLY)
-- Run only against an isolated/staging project or a reviewed schema clone.
-- This script reads PostgreSQL catalogs; it does not inspect member/payment rows.
-- No DDL, DML, role changes, policy changes, or extension changes are performed.

-- 1) Tables, RLS flags, and FORCE RLS.
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls,
  pg_catalog.pg_get_userbyid(c.relowner) AS table_owner
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r','p')
  AND n.nspname IN ('public','storage')
ORDER BY n.nspname, c.relname;

-- 2) Row-level security policies and their expressions.
SELECT
  schemaname, tablename, policyname, permissive, roles,
  cmd, qual AS using_expression, with_check AS check_expression
FROM pg_catalog.pg_policies
WHERE schemaname IN ('public','storage')
ORDER BY schemaname, tablename, policyname;

-- 3) Explicit table/view grants (catalog metadata only).
SELECT
  table_schema, table_name, grantee, privilege_type, is_grantable
FROM information_schema.role_table_grants
WHERE table_schema IN ('public','storage')
ORDER BY table_schema, table_name, grantee, privilege_type;

-- 4) Security-definer routines (review search_path and function body separately).
SELECT
  n.nspname AS schema_name,
  p.proname AS routine_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  pg_catalog.pg_get_userbyid(p.proowner) AS routine_owner,
  p.prosecdef AS security_definer,
  p.proconfig AS routine_settings,
  pg_catalog.pg_get_function_result(p.oid) AS result_type
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public','storage')
ORDER BY n.nspname, p.proname;

-- 5) Triggers on application/storage tables.
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  t.tgname AS trigger_name,
  pg_catalog.pg_get_triggerdef(t.oid, true) AS trigger_definition
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND n.nspname IN ('public','storage')
ORDER BY n.nspname, c.relname, t.tgname;

-- 6) Storage buckets metadata only (no object names or file contents).
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY id;
