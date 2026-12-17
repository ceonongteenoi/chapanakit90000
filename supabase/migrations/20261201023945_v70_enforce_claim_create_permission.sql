
create or replace function private.v67_has_permission(permission_key text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
 select coalesce(
   case when p.permission_overrides ? permission_key
     then case when p.permission_overrides->>permission_key in ('true','false')
       then (p.permission_overrides->>permission_key)::boolean else false end
     else case p.app_role
       when 'admin' then true
       when 'executive' then permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','reports.read','approvals.decide','audit.read')
       when 'treasurer' then permission_key in ('dashboard.read','members.read','payments.read','payments.create','payments.update','claims.read','expenses.read','expenses.create','expenses.update','funds.read','reports.read','approvals.read')
       when 'registrar' then permission_key in ('dashboard.read','members.read','members.create','members.update','applications.read','applications.create','applications.update','documents.read','documents.create','claims.create','reports.read')
       when 'collector' then permission_key in ('dashboard.read','members.read','payments.read','payments.create','reports.read')
       when 'auditor' then permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','funds.read','reports.read','audit.read')
       when 'member' then permission_key in ('member_portal.read','member_requests.create')
       else false end
   end,false)
 from public.v67_profiles p
 where p.user_id=(select auth.uid()) and p.is_active=true
$function$;

drop policy if exists v67_claims_insert on public.v67_claims;
create policy v67_claims_insert
on public.v67_claims
for insert
to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('claims.create')
    and tambon_id = private.v67_profile_tambon()
  )
);
