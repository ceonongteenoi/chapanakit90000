-- V71: ACL manifest captured from Supabase Production on 2026-12-04.
-- Read-only assertion test for a Supabase-compatible staging clone.
-- This intentionally records current Production grants exactly; it is not an
-- endorsement of every grant. Audit-table DML hardening is a separate change.

do $$
declare
  v_mismatches text;
begin
  with expected(table_name, grant_count, acl_sha256) as (
    values
      ('kv', 14, 'fd99cb0474b2d7e5f42f84d80e2a4c27dc68bea27bb2faf3251dad9456586a6c'),
      ('v67_app_settings', 10, '88ae0a6620bbb3d53803beccd5256b8f7f0c84f79249dc29c939a88da04e0ea5'),
      ('v67_applications', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_approval_requests', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_audit_events', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_claim_beneficiaries', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_claims', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_documents', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_expenses', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_funds', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_levy_items', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_levy_rounds', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_member_beneficiaries', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_member_funds', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_member_portal_credentials', 7, '8bc32bec5b515c8c63f27038a7422ea06b00651289b327c206f6b900a7734eb7'),
      ('v67_member_portal_events', 7, '8bc32bec5b515c8c63f27038a7422ea06b00651289b327c206f6b900a7734eb7'),
      ('v67_member_portal_sessions', 7, '8bc32bec5b515c8c63f27038a7422ea06b00651289b327c206f6b900a7734eb7'),
      ('v67_member_requests', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_members', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_notification_outbox', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_payments', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_profiles', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v67_tambons', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v70_donations', 11, '05a367d6f3045ffed88196f34dbe3a5f325f8d1d8e7d6c11d6b380914713b88d'),
      ('v70_sync_operations', 7, '8bc32bec5b515c8c63f27038a7422ea06b00651289b327c206f6b900a7734eb7')
  ),
  actual as (
    select table_name,
           count(*)::integer as grant_count,
           encode(extensions.digest(string_agg(
             concat_ws('|', grantee, privilege_type, is_grantable),
             E'\\n' order by grantee, privilege_type, is_grantable
           ), 'sha256'), 'hex') as acl_sha256
    from information_schema.role_table_grants
    where table_schema = 'public'
      and grantee in ('anon', 'authenticated', 'service_role')
    group by table_name
  ),
  differences as (
    select coalesce(e.table_name, a.table_name) as table_name,
           e.grant_count as expected_grant_count,
           a.grant_count as actual_grant_count,
           e.acl_sha256 as expected_acl_sha256,
           a.acl_sha256 as actual_acl_sha256
    from expected e
    full outer join actual a using (table_name)
    where e.table_name is null
       or a.table_name is null
       or e.grant_count is distinct from a.grant_count
       or e.acl_sha256 is distinct from a.acl_sha256
  )
  select string_agg(
    format('%s [expected grants=%s hash=%s; actual grants=%s hash=%s]',
      table_name, expected_grant_count, expected_acl_sha256,
      actual_grant_count, actual_acl_sha256),
    E'\\n'
  ) into v_mismatches
  from differences;

  if v_mismatches is not null then
    raise exception 'V71 ACL parity mismatch:%', E'\\n' || v_mismatches;
  end if;
end;
$$;
