-- V103.68 candidate: create an application and its selected fund links atomically.
-- Server/API must call this RPC with the caller's JWT. SECURITY DEFINER is paired
-- with explicit auth.uid(), active profile, permission, tambon and fund checks.
-- This migration is not deployed to Supabase Production.

begin;

create table if not exists private.v67_application_submit_requests (
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  payload_hash text not null check (char_length(payload_hash) = 64),
  result jsonb,
  created_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, request_id)
);
alter table private.v67_application_submit_requests enable row level security;
revoke all on private.v67_application_submit_requests from public, anon, authenticated, service_role;

create or replace function public.v67_submit_application_atomic(
  p_request_id uuid,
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
  v_payload_hash text;
  v_saved_hash text;
  v_saved_result jsonb;
  v_fund_ids_json jsonb;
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

  if p_request_id is null or p_tambon_id is null or p_applicant_data is null
     or jsonb_typeof(p_applicant_data) <> 'object'
     or p_fund_ids is null or cardinality(p_fund_ids) = 0 then
    raise exception 'Request ID, tambon, applicant data object and at least one fund are required'
      using errcode = '22023';
  end if;

  select count(*), count(distinct x.fund_id)
    into v_fund_count, v_unique_fund_count
  from unnest(p_fund_ids) as x(fund_id);

  if v_fund_count <> v_unique_fund_count or v_unique_fund_count <> cardinality(p_fund_ids) then
    raise exception 'Duplicate fund selections are not allowed' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(x.fund_id order by x.fund_id), '[]'::jsonb)
    into v_fund_ids_json
  from unnest(p_fund_ids) as x(fund_id);

  v_payload_hash := encode(extensions.digest(convert_to(jsonb_build_object(
    'application_no', nullif(btrim(coalesce(p_application_no,'')), ''),
    'applicant_member_id', p_applicant_member_id,
    'applicant_data', p_applicant_data - 'funds',
    'tambon_id', p_tambon_id,
    'fund_ids', v_fund_ids_json
  )::text, 'UTF8'), 'sha256'), 'hex');

  insert into private.v67_application_submit_requests(actor_id, request_id, payload_hash)
  values (v_actor, p_request_id, v_payload_hash)
  on conflict (actor_id, request_id) do nothing;

  select r.payload_hash, r.result
    into v_saved_hash, v_saved_result
  from private.v67_application_submit_requests r
  where r.actor_id = v_actor and r.request_id = p_request_id
  for update;

  if v_saved_hash is distinct from v_payload_hash then
    raise exception 'Application request ID was already used with a different payload'
      using errcode = '23505';
  end if;

  if v_saved_result is not null then
    return v_saved_result;
  end if;

  if v_role = 'registrar' and p_tambon_id is distinct from v_profile_tambon then
    raise exception 'Registrar may submit applications only in own tambon'
      using errcode = '42501';
  end if;

  select count(*) into v_invalid_fund_count
  from unnest(p_fund_ids) as x(fund_id)
  left join public.v67_funds f on f.id = x.fund_id
  where f.id is null
     or f.is_active is distinct from true
     or f.accepts_applications is distinct from true
     or not (
       (f.is_central is true and f.tambon_id is null)
       or (f.is_central is false and f.tambon_id = p_tambon_id)
     );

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

  v_saved_result := jsonb_build_object(
    'application_id', v_application_id,
    'status', 'submitted',
    'fund_ids', v_fund_ids_json,
    'request_id', p_request_id
  );

  update private.v67_application_submit_requests
  set result = v_saved_result
  where actor_id = v_actor and request_id = p_request_id;

  return v_saved_result;
end;
$function$;

revoke all on function public.v67_submit_application_atomic(uuid,text,uuid,jsonb,uuid,uuid[])
  from public, anon, service_role;
grant execute on function public.v67_submit_application_atomic(uuid,text,uuid,jsonb,uuid,uuid[])
  to authenticated;

commit;
