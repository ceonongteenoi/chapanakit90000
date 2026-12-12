-- V100.29 Tenant-scope map (READ ONLY catalog inventory)
-- Run against a disposable/staging clone or reviewed catalog connection.
-- This script reads schema metadata only; it never reads business rows.
-- It does not prove RLS behavior and must not be used to infer policy decisions.

-- 1) Tables with a direct tambon_id scope column.
SELECT
  c.table_schema,
  c.table_name,
  c.column_name,
  c.data_type,
  c.is_nullable
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.column_name = 'tambon_id'
ORDER BY c.table_name;

-- 2) Foreign-key graph for likely tenant-scoped business tables.
-- Review whether a child table inherits scope through its parent and whether
-- its RLS policy safely joins through that parent.
SELECT
  src_ns.nspname AS source_schema,
  src.relname AS source_table,
  src_col.attname AS source_column,
  dst_ns.nspname AS target_schema,
  dst.relname AS target_table,
  dst_col.attname AS target_column,
  con.conname AS constraint_name
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class src ON src.oid = con.conrelid
JOIN pg_catalog.pg_namespace src_ns ON src_ns.oid = src.relnamespace
JOIN pg_catalog.pg_class dst ON dst.oid = con.confrelid
JOIN pg_catalog.pg_namespace dst_ns ON dst_ns.oid = dst.relnamespace
JOIN LATERAL unnest(con.conkey) WITH ORDINALITY sk(attnum, ord) ON true
JOIN LATERAL unnest(con.confkey) WITH ORDINALITY dk(attnum, ord)
  ON dk.ord = sk.ord
JOIN pg_catalog.pg_attribute src_col
  ON src_col.attrelid = src.oid AND src_col.attnum = sk.attnum
JOIN pg_catalog.pg_attribute dst_col
  ON dst_col.attrelid = dst.oid AND dst_col.attnum = dk.attnum
WHERE con.contype = 'f'
  AND src_ns.nspname = 'public'
  AND dst_ns.nspname = 'public'
  AND (
    src.relname LIKE 'v67_%'
    OR src.relname LIKE 'v70_%'
    OR dst.relname IN ('v67_members','v67_funds','v67_tambons','v67_profiles')
  )
ORDER BY src.relname, con.conname, sk.ord;

-- 3) Scope-relevant role/profile columns (metadata only).
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'v67_profiles' AND column_name IN
      ('user_id','app_role','tambon_id','member_id','permission_overrides','is_active'))
    OR (table_name = 'v67_members' AND column_name IN ('id','tambon_id'))
    OR (table_name = 'v67_funds' AND column_name IN ('id','tambon_id','is_central'))
    OR (table_name = 'v67_tambons' AND column_name IN ('id','code','name','active'))
  )
ORDER BY table_name, ordinal_position;

-- 4) Policies on scope-critical tables (full expressions; inspect manually).
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'v67_profiles','v67_tambons','v67_members','v67_funds',
    'v67_applications','v67_payments','v67_claims','v67_expenses',
    'v67_documents','v67_member_funds','v67_member_beneficiaries',
    'v67_claim_beneficiaries','v67_levy_rounds','v67_levy_items',
    'v67_approval_requests','v67_audit_events','v70_donations',
    'v70_sync_operations'
  )
ORDER BY tablename, policyname;
