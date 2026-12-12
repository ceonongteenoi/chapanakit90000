-- V100.32 Storage authorization inventory (READ ONLY)
-- Run only against an isolated/staging project or reviewed schema clone.
-- Does not read object names, paths, metadata rows, or file contents.
-- No DDL, DML, grants, policy changes, or bucket changes.

-- 1) Bucket visibility and upload constraints.
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
ORDER BY id;

-- 2) Storage object RLS state and owner (catalog only).
SELECT n.nspname AS schema_name, c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls,
       pg_catalog.pg_get_userbyid(c.relowner) AS table_owner
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'storage' AND c.relname IN ('objects','buckets');

-- 3) Object and bucket policies (policy expressions, not object records).
SELECT schemaname, tablename, policyname, permissive, roles, cmd,
       qual AS using_expression, with_check AS check_expression
FROM pg_catalog.pg_policies
WHERE schemaname = 'storage' AND tablename IN ('objects','buckets')
ORDER BY tablename, policyname;

-- 4) Explicit grants for storage.objects and storage.buckets.
SELECT table_schema, table_name, grantee, privilege_type, is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'storage' AND table_name IN ('objects','buckets')
ORDER BY table_name, grantee, privilege_type;
