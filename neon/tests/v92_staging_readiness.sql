-- V92 Neon staging readiness: READ-ONLY diagnostics.
-- Run on the dedicated Neon v92-sync-staging branch, never on Production.
-- This script intentionally performs no INSERT/UPDATE/DELETE/DDL.

WITH required_tables(table_name) AS (
  VALUES
    ('v67_profiles'),
    ('v67_tambons'),
    ('v67_members'),
    ('v67_member_funds'),
    ('v67_member_beneficiaries'),
    ('v67_applications'),
    ('v67_payments'),
    ('v67_expenses'),
    ('v67_claims'),
    ('v70_donations'),
    ('v70_sync_operations'),
    ('v67_audit_events')
)
SELECT
  r.table_name,
  (c.oid IS NOT NULL) AS exists_in_staging,
  COALESCE(c.relrowsecurity, false) AS rls_enabled,
  COALESCE(p.policy_count, 0) AS policy_count,
  CASE
    WHEN c.oid IS NULL THEN 'BLOCKED: TABLE MISSING'
    WHEN NOT c.relrowsecurity THEN 'BLOCKED: RLS DISABLED'
    WHEN COALESCE(p.policy_count, 0) = 0 THEN 'BLOCKED: NO POLICIES'
    ELSE 'REVIEW POLICY EXPRESSIONS'
  END AS readiness
FROM required_tables r
LEFT JOIN pg_namespace n ON n.nspname = 'public'
LEFT JOIN pg_class c ON c.relnamespace = n.oid
  AND c.relname = r.table_name
  AND c.relkind IN ('r', 'p')
LEFT JOIN LATERAL (
  SELECT count(*)::int AS policy_count
  FROM pg_policies pp
  WHERE pp.schemaname = 'public'
    AND pp.tablename = r.table_name
) p ON true
ORDER BY r.table_name;

-- Idempotency and entity coverage: read-only constraint inspection.
SELECT
  conname,
  pg_get_constraintdef(oid) AS definition,
  CASE
    WHEN conname = 'v70_sync_operations_user_key_unique'
      THEN 'REQUIRED IDEMPOTENCY CONSTRAINT'
    WHEN conname = 'v70_sync_operations_entity_type_check'
      AND position('application' IN pg_get_constraintdef(oid)) = 0
      THEN 'BLOCKER: APPLICATION ENTITY NOT ALLOWED'
    ELSE 'REVIEW'
  END AS assessment
FROM pg_constraint
WHERE conrelid = to_regclass('public.v70_sync_operations')
  AND conname IN (
    'v70_sync_operations_user_key_unique',
    'v70_sync_operations_entity_type_check',
    'v70_sync_operations_status_check'
  )
ORDER BY conname;
