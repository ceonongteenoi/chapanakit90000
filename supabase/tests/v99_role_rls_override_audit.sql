-- V99 read-only RLS authorization audit.
-- Run only in a non-production/staging database first.
-- This query does not change policies or data.
SELECT
  schemaname,
  tablename,
  policyname,
  cmd,
  qual,
  with_check,
  CASE
    WHEN schemaname = 'storage' AND tablename = 'objects'
    THEN 'REVIEW-STORAGE: bucket/role policy; verify object ownership, tambon, and record-level authorization'
    WHEN cmd = 'SELECT'
      AND tablename IN ('v67_applications','v67_funds','v67_member_funds','v67_profiles','v67_payments','v67_levy_rounds','v67_levy_items','v67_expenses','v67_claims','v67_claim_beneficiaries','v67_documents','v67_audit_events','v67_approval_requests')
      AND qual ILIKE '%v67_profile_role()%'
      AND qual NOT ILIKE '%v67_has_permission%'
    THEN 'REVIEW: role-based SELECT branch may bypass per-account permission overrides'
    WHEN cmd = 'SELECT'
      AND tablename IN ('v67_applications','v67_funds','v67_member_funds','v67_payments','v67_levy_rounds','v67_levy_items','v67_expenses','v67_claims','v67_claim_beneficiaries')
      AND qual ILIKE '%v67_profile_role()%'
      AND qual ILIKE '%v67_has_permission%'
    THEN 'REVIEW-MIXED: role bypass may coexist with permission-checked branch'
    WHEN cmd IN ('INSERT','UPDATE','DELETE')
      AND tablename IN ('v67_claims','v67_claim_beneficiaries','v67_documents','v67_approval_requests')
      AND (COALESCE(qual,'') || ' ' || COALESCE(with_check,'')) ILIKE '%v67_profile_role()%'
      AND (COALESCE(qual,'') || ' ' || COALESCE(with_check,'')) NOT ILIKE '%v67_has_permission%'
    THEN 'REVIEW-WRITE: role-based write path has no permission-helper check'
    WHEN cmd = 'SELECT' AND tablename = 'v67_members'
      AND qual ILIKE '%v67_has_permission%'
    THEN 'OK-STRUCTURE: staff SELECT branch checks permission helper; verify own-member branch separately'
    ELSE 'REVIEW-MANUALLY'
  END AS review_result
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN (
    'v67_applications',
    'v67_funds',
    'v67_member_funds',
    'v67_profiles',
    'v67_members',
    'v67_payments',
    'v67_levy_rounds',
    'v67_levy_items',
    'v67_expenses',
    'v67_claims',
    'v67_claim_beneficiaries',
    'v67_documents',
    'v67_audit_events',
    'v67_approval_requests'
  ))
  OR (schemaname = 'storage' AND tablename = 'objects')
ORDER BY tablename, cmd, policyname;


-- Aggregate-only comparison of V67 profile state and trusted Auth app metadata.
-- Does not return user IDs, email addresses, or per-user rows.
-- Expected after a future synchronization fix: mismatch counts should be zero.
SELECT
  count(*) FILTER (WHERE p.user_id IS NOT NULL) AS profile_count,
  count(*) FILTER (
    WHERE p.user_id IS NOT NULL
      AND coalesce(u.raw_app_meta_data->>'app_role','') <> p.app_role
  ) AS role_metadata_mismatch_count,
  count(*) FILTER (
    WHERE p.user_id IS NOT NULL AND p.is_active = true
      AND coalesce(u.raw_app_meta_data->>'app_active','') <> 'true'
  ) AS active_profile_without_storage_active_flag,
  count(*) FILTER (
    WHERE p.user_id IS NOT NULL AND p.is_active = false
      AND coalesce(u.raw_app_meta_data->>'app_active','') = 'true'
  ) AS inactive_profile_with_storage_active_flag
FROM public.v67_profiles p
JOIN auth.users u ON u.id = p.user_id;
