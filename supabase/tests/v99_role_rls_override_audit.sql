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
    WHEN cmd = 'SELECT'
      AND tablename IN ('v67_applications','v67_funds','v67_member_funds','v67_profiles')
      AND (
        (qual ILIKE '%v67_profile_role()%'
         AND qual NOT ILIKE '%v67_has_permission%')
        OR (qual ILIKE '%v67_profile_role()%'
            AND qual ILIKE '% OR %'
            AND qual NOT ILIKE '%v67_has_permission%')
      )
    THEN 'REVIEW: role-based SELECT branch may bypass per-account permission overrides'
    WHEN cmd = 'SELECT' AND tablename = 'v67_members'
      AND qual ILIKE '%v67_has_permission%'
    THEN 'OK-STRUCTURE: staff SELECT branch checks permission helper; verify own-member branch separately'
    ELSE 'REVIEW-MANUALLY'
  END AS review_result
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'v67_applications',
    'v67_funds',
    'v67_member_funds',
    'v67_profiles',
    'v67_members'
  )
ORDER BY tablename, cmd, policyname;
