-- V92 Neon preflight: Production table/RLS inventory comparison.
-- Read-only SELECT only. No extensions, DDL, fixture rows, or business data are required.
-- This checks table inventory, RLS flags, FORCE RLS flags, and policy counts.
-- Policy-expression hashes and ACL parity remain separate release gates.

with expected(table_name, expected_policy_count, expected_force_rls) as (
  values
    ('kv',4,true),
    ('v67_app_settings',3,false),
    ('v67_applications',3,false),
    ('v67_approval_requests',3,false),
    ('v67_audit_events',1,false),
    ('v67_claim_beneficiaries',4,false),
    ('v67_claims',3,false),
    ('v67_documents',3,false),
    ('v67_expenses',4,false),
    ('v67_funds',4,false),
    ('v67_levy_items',4,false),
    ('v67_levy_rounds',4,false),
    ('v67_member_beneficiaries',4,false),
    ('v67_member_funds',4,false),
    ('v67_member_portal_credentials',1,false),
    ('v67_member_portal_events',1,false),
    ('v67_member_portal_sessions',2,false),
    ('v67_member_requests',3,false),
    ('v67_members',4,false),
    ('v67_notification_outbox',2,false),
    ('v67_payments',3,false),
    ('v67_profiles',4,false),
    ('v67_tambons',4,false),
    ('v70_donations',4,false),
    ('v70_sync_operations',1,false)
),
actual as (
  select c.relname::text as table_name,
         c.relrowsecurity as rls_enabled,
         c.relforcerowsecurity as force_rls,
         count(p.policyname)::int as policy_count
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  left join pg_policies p
    on p.schemaname=n.nspname and p.tablename=c.relname
  where n.nspname='public' and c.relkind in ('r','p')
  group by c.relname,c.relrowsecurity,c.relforcerowsecurity
),
checks as (
  select e.table_name,
         e.expected_policy_count,
         e.expected_force_rls,
         a.rls_enabled,
         a.force_rls as actual_force_rls,
         a.policy_count,
         case
           when a.table_name is null then 'BLOCKED_MISSING_TABLE'
           when a.rls_enabled is distinct from true then 'BLOCKED_RLS_DISABLED'
           when a.force_rls is distinct from e.expected_force_rls then 'BLOCKED_FORCE_RLS_MISMATCH'
           when a.policy_count is distinct from e.expected_policy_count then 'BLOCKED_POLICY_COUNT_MISMATCH'
           else 'BASELINE_COUNTS_MATCH'
         end as status
  from expected e
  left join actual a using(table_name)

  union all

  select a.table_name,
         null::integer,
         null::boolean,
         a.rls_enabled,
         a.force_rls,
         a.policy_count,
         'EXTRA_TABLE'::text
  from actual a
  left join expected e using(table_name)
  where e.table_name is null
)
select
  (select count(*) from expected) as expected_public_tables,
  (select count(*) from actual) as actual_public_tables,
  c.table_name,
  c.expected_policy_count,
  c.expected_force_rls,
  c.rls_enabled,
  c.actual_force_rls,
  c.policy_count,
  c.status
from checks c
order by c.status, c.table_name;
