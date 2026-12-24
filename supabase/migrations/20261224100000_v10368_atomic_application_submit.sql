-- V103.68 candidate: create an application and its selected fund links atomically.
-- Server/API must call this RPC with the caller's JWT. SECURITY DEFINER is paired
-- with explicit auth.uid(), active profile, permission, tambon and fund checks.
-- This migration is not deployed to Supabase Production.

begin;

create or replace function public.v67_submit_application_atomic(
  p_application_no text,
  p_applicant_member_id uuid,
  p_applicant_data jsonb,
  p_tambon_id uuid,
  p_fund_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
  v_profile_tambon uuid := private.v67_profile_tambon();
  v_application_id uuid;
  v_fund_count integer;
  v_unique_fund_count integer;
  v_invalid_fund_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.v67_profiles p
    where p.user_id = v_actor and p.is_active = true
  ) then
    raise exception 'Active profile required' using errcode = '42501';
  end if;

  if v_role not in ('admin','registrar')
     or not private.v67_has_permission('applications.create') then
    raise exception 'Application create permission required' using errcode = '42501';
  end if;

  if p_tambon_id is null or p_applicant_data is null
     or jsonb_typeof(p_applicant_data) <> 'object'
     or p_fund_ids is null or cardinality(p_fund_ids) = 0 then
    raise exception 'Tambon, applicant data object and at least one fund are required'
      using errcode = '22023';
  end if;

  if v_role = 'registrar' and p_tambon_id is distinct from v_profile_tambon then
    raise exception 'Registrar may submit applications only in own tambon'
      using errcode = '42501';
  end if;

  select count(*), count(distinct x.fund_id)
    into v_fund_count, v_unique_fund_count
  from unnest(p_fund_ids) as x(fund_id);

  if v_fund_count <> v_unique_fund_count or v_unique_fund_count <> cardinality(p_fund_ids) then
    raise exception 'Duplicate fund selections are not allowed' using errcode = '22023';
  end if;

  select count(*) into v_invalid_fund_count
  from unnest(p_fund_ids) as x(fund_id)
  left join public.v67_funds f on f.id = x.fund_id
  where f.id is null
     or f.is_active is distinct from true
     or f.is_central is distinct from false
     or f.accepts_applications is distinct from true
     or f.tambon_id is distinct from p_tambon_id;

  if v_invalid_fund_count <> 0 then
    raise exception 'One or more funds are inactive, collection-only, central or outside application tambon'
      using errcode = '42501';
  end if;

  if p_applicant_member_id is not null and not exists (
    select 1 from public.v67_members m
    where m.id = p_applicant_member_id and m.tambon_id = p_tambon_id
  ) then
    raise exception 'Applicant member does not belong to the selected tambon'
      using errcode = '42501';
  end if;

  insert into public.v67_applications(
    application_no, applicant_member_id, applicant_data, tambon_id,
    status, submitted_at, created_by, updated_by
  ) values (
    nullif(btrim(coalesce(p_application_no,'')), ''),
    p_applicant_member_id,
    p_applicant_data - 'funds',
    p_tambon_id,
    'submitted',
    clock_timestamp(),
    v_actor,
    v_actor
  )
  returning id into v_application_id;

  insert into public.v67_application_funds(application_id, fund_id, source_fund_key)
  select v_application_id, x.fund_id, x.fund_id::text
  from unnest(p_fund_ids) as x(fund_id);

  return jsonb_build_object(
    'application_id', v_application_id,
    'status', 'submitted',
    'fund_ids', to_jsonb(p_fund_ids)
  );
end;
$function$;

revoke all on function public.v67_submit_application_atomic(text,uuid,jsonb,uuid,uuid[])
  from public, anon, service_role;
grant execute on function public.v67_submit_application_atomic(text,uuid,jsonb,uuid,uuid[])
  to authenticated;

commit;
