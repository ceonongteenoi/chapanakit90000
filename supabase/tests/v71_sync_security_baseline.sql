-- V71 sync security baseline. Run read-only in staging before any CRUD enablement.
-- These assertions verify the intended boundary around the idempotency ledger.
-- They do not replace authenticated role/tambon integration tests.

do $$
declare
  v_rls boolean;
  v_deny_policy boolean;
  v_service_grant boolean;
  v_client_grant boolean;
begin
  select c.relrowsecurity into v_rls
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='v70_sync_operations';

  if coalesce(v_rls,false) is not true then
    raise exception 'RLS must remain enabled on v70_sync_operations';
  end if;

  select exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='v70_sync_operations'
      and policyname='v70_sync_operations_client_deny'
      and roles @> array['authenticated']::name[]
      and cmd='ALL'
      and coalesce(qual,'')='false'
      and coalesce(with_check,'')='false'
  ) into v_deny_policy;

  if not v_deny_policy then
    raise exception 'Expected deny-all policy for authenticated clients is missing';
  end if;

  select has_table_privilege('service_role','public.v70_sync_operations','SELECT,INSERT,UPDATE,DELETE')
    into v_service_grant;

  if not coalesce(v_service_grant,false) then
    raise exception 'service_role must retain required ledger privileges';
  end if;

  select has_table_privilege('authenticated','public.v70_sync_operations','SELECT,INSERT,UPDATE,DELETE')
    into v_client_grant;

  if coalesce(v_client_grant,false) then
    raise exception 'authenticated must not have direct ledger privileges';
  end if;
end
$$;

-- Snapshot the RLS status of the business tables used by the current sync API.
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       count(p.policyname) as policy_count,
       string_agg(p.cmd, ', ' order by p.cmd) as policy_commands
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
left join pg_policies p on p.schemaname=n.nspname and p.tablename=c.relname
where n.nspname='public'
  and c.relname in (
    'v67_members','v67_payments','v67_expenses','v67_claims',
    'v67_member_funds','v67_member_beneficiaries','v70_donations'
  )
group by c.relname,c.relrowsecurity
order by c.relname;
