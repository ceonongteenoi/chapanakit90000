-- V71: immutable catalog baseline captured from Supabase Production on 2026-12-04.
-- Read-only assertion test. Run only against a Supabase-compatible staging clone.
-- This verifies the exact RLS-enabled table inventory and canonical policy expressions.
-- It does not create, alter, or delete any database objects or business data.

do $$
declare
  v_mismatches text;
  v_table_count integer;
begin
  with expected(tablename, force_rls, policy_count, policy_sha256) as (
    values
      ('kv', true, 4, '7011ae27e4eae07d84dfb8f9c0702d39390fd663442c6cfd78e81777afebfa8d'),
      ('v67_app_settings', false, 3, 'b799c9a8f26d30734d8a2b228e3637571fcba065eef2ff87544bdd3cd69da6a0'),
      ('v67_applications', false, 3, '14b32c6ce27233b217883de3205b7a78014c7e7ca38b8a9f843dc7696a0cde51'),
      ('v67_approval_requests', false, 3, '289303708fab07ebfc65413242870ede2ca85719889f8c35565b64b5e2fc86bc'),
      ('v67_audit_events', false, 1, '2eaa22c0d8b0961891dae5fbb433a5f8146a8e9231c867ab846b3719e746f86f'),
      ('v67_claim_beneficiaries', false, 4, '06a72b43573e5b146fe80c649a1fb87bdee12bc6944697e72937582437029ae7'),
      ('v67_claims', false, 3, '821928ce094e79d25290e46b7bfdd88e63368a4b3fada0c95c42025786442144'),
      ('v67_documents', false, 3, 'b96f269ee35611d83f3e0734a9e031e507a8852499d9be9e26a7a760a017b949'),
      ('v67_expenses', false, 4, '6cc3040566d7c4809c0658ec94591c746e40e54498aac86cdc9577f3d27c854d'),
      ('v67_funds', false, 4, 'c1c297faa370190bceaa7aed57aaff3b891c9522f0b4084261bc815fa4281c12'),
      ('v67_levy_items', false, 4, '9708667e1d0e1cc770dbdbe6693a377c3c85c90823000f6a1436b15b6d424502'),
      ('v67_levy_rounds', false, 4, '2a318803959b620ab7bc528b2f5e7d59f74b4c02221408acf9bbec2f32d98bbf'),
      ('v67_member_beneficiaries', false, 4, 'b5f3793bf7471509c6c7fd601dad3c39b368a7271e40137c77f482b36b547ab0'),
      ('v67_member_funds', false, 4, 'ac22db3fcf1f778062f70bab9b328daa0ce5c503e9f55311e3741281dca9807b'),
      ('v67_member_portal_credentials', false, 1, '5e8825cdb62ab0a31773fbb0d75ce11afece342d506f5dabc7fbb3d38d8b1c39'),
      ('v67_member_portal_events', false, 1, 'da04b57fad93145165338ea0345d48a6ca338447a4be651d14e417e979079e50'),
      ('v67_member_portal_sessions', false, 2, 'ccd1e0ac7275d666b5ad9cce777546ec1d866f1b768fc54bef391789c59b36b6'),
      ('v67_member_requests', false, 3, '437c7e719f1e9467cadbec44aef9241e3b76d677e99835be1f0c6357679635db'),
      ('v67_members', false, 4, '039c9aad627878e2e3a287a43c063fb358641076df565f22653c15bd2c3508a9'),
      ('v67_notification_outbox', false, 2, 'e9f5b019c5d446c226814f5d36538134c5ca5104ce3d16540bf3f5ed1de0235e'),
      ('v67_payments', false, 3, 'be64d271f58d2a87affd5da45784913da9acf1a4f61d223847dfafddb10fbadf'),
      ('v67_profiles', false, 4, 'f4af592a15af1d814ba3d50aa03515ca0c885d052b8d014d88c3d4fa97fd2046'),
      ('v67_tambons', false, 4, 'bb402fb7ee770f23911bbab53fa464b2993fc2437af794c6bb24d96d6a26694d'),
      ('v70_donations', false, 4, '25d5451a1999a4a3775ce04b73d6ae3173b5856eb0d7e6b73aa8a6203988d139'),
      ('v70_sync_operations', false, 1, '6df63ea16a47f1686749827f62fc51d34353b76b3d7d818e9bacae81dd76a329')
  ),
  actual as (
    select c.relname::text as tablename,
           c.relforcerowsecurity as force_rls,
           count(p.policyname)::integer as policy_count,
           encode(extensions.digest(string_agg(
             concat_ws('|', p.policyname, p.permissive,
               array_to_string(p.roles, ','), p.cmd,
               coalesce(p.qual, ''), coalesce(p.with_check, '')),
             E'\\n' order by p.policyname
           ), 'sha256'), 'hex') as policy_sha256,
           c.relrowsecurity as rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_policies p
      on p.schemaname = 'public' and p.tablename = c.relname
    where n.nspname = 'public' and c.relkind in ('r', 'p')
    group by c.relname, c.relforcerowsecurity, c.relrowsecurity
  ),
  differences as (
    select coalesce(e.tablename, a.tablename) as tablename,
           e.force_rls as expected_force_rls,
           a.force_rls as actual_force_rls,
           e.policy_count as expected_policy_count,
           a.policy_count as actual_policy_count,
           e.policy_sha256 as expected_policy_sha256,
           a.policy_sha256 as actual_policy_sha256,
           a.rls_enabled
    from expected e
    full outer join actual a using (tablename)
    where e.tablename is null
       or a.tablename is null
       or a.rls_enabled is distinct from true
       or e.force_rls is distinct from a.force_rls
       or e.policy_count is distinct from a.policy_count
       or e.policy_sha256 is distinct from a.policy_sha256
  )
  select string_agg(
    format('%s [expected force_rls=%s policies=%s hash=%s; actual force_rls=%s policies=%s hash=%s rls=%s]',
      tablename, expected_force_rls, expected_policy_count, expected_policy_sha256,
      actual_force_rls, actual_policy_count, actual_policy_sha256, rls_enabled),
    E'\\n'
  ) into v_mismatches
  from differences;

  select count(*) into v_table_count
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p');

  if v_table_count <> 25 then
    raise exception 'V71 RLS parity failed: expected 25 public tables, found %', v_table_count;
  end if;
  if v_mismatches is not null then
    raise exception 'V71 RLS policy parity mismatch:%', E'\\n' || v_mismatches;
  end if;
end;
$$;
