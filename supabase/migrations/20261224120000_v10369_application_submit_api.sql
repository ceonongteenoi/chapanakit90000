-- V103.69: canonical mapping API for the current browser form.
-- Exact legacy fund keys and exact tambon names are resolved server-side.
-- The underlying submit RPC remains the authority for role, permission and fund eligibility.

begin;

create sequence if not exists private.v67_application_no_seq;
revoke all on sequence private.v67_application_no_seq from public, anon, authenticated, service_role;

do $$
declare
  v_year text := (extract(year from current_date)::integer + 543)::text;
  v_max bigint;
begin
  select max((regexp_match(a.application_no, '^APP-' || v_year || '-([0-9]+)$'))[1]::bigint)
    into v_max
  from public.v67_applications a;
  if v_max is not null then
    perform setval('private.v67_application_no_seq', v_max, true);
  end if;
end;
$$;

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
  v_application_no text;
  v_applicant_data jsonb;
  v_idc text;
  v_idc_sum integer := 0;
  v_i integer;
  v_dob date;
  v_id_expiry date;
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

  if nullif(btrim(p_applicant_data->>'first'), '') is null
     or nullif(btrim(p_applicant_data->>'last'), '') is null then
    raise exception 'Applicant first and last names are required' using errcode = '22023';
  end if;

  v_idc := regexp_replace(coalesce(p_applicant_data->>'idc',''), '[^0-9]', '', 'g');
  if length(v_idc) <> 13 then
    raise exception 'Applicant national ID must contain 13 digits' using errcode = '22023';
  end if;
  for v_i in 1..12 loop
    v_idc_sum := v_idc_sum + substring(v_idc, v_i, 1)::integer * (13 - v_i);
  end loop;
  if ((11 - (v_idc_sum % 11)) % 10) <> substring(v_idc, 13, 1)::integer then
    raise exception 'Applicant national ID checksum is invalid' using errcode = '22023';
  end if;

  if coalesce(p_applicant_data->>'dob','') !~ '^\\d{4}-\\d{2}-\\d{2}  select count(*), count(distinct x.fund_id)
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
    'applicant_data', v_applicant_data,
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

  -- Serialize same-person submissions so concurrent requests cannot bypass same-fund duplicate checks.
  perform pg_advisory_xact_lock(hashtextextended(v_idc, 0));

  if exists (
    select 1
    from public.v67_applications a
    join public.v67_application_funds af on af.application_id = a.id
    where regexp_replace(coalesce(a.applicant_data->>'idc',''), '[^0-9]', '', 'g') = v_idc
      and a.status not in ('rejected','cancelled')
      and af.fund_id = any(p_fund_ids)
  ) then
    raise exception 'Applicant already has an application for one or more selected funds'
      using errcode = '23505';
  end if;

  if p_applicant_member_id is not null and exists (
    select 1 from public.v67_member_funds mf
    where mf.member_id = p_applicant_member_id
      and mf.status = 'active'
      and mf.fund_id = any(p_fund_ids)
  ) then
    raise exception 'Applicant is already an active member of one or more selected funds'
      using errcode = '23505';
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
    raise exception 'One or more funds are inactive, collection-only or outside application tambon'
      using errcode = '42501';
  end if;

  if p_applicant_member_id is not null and not exists (
    select 1 from public.v67_members m
    where m.id = p_applicant_member_id and m.tambon_id = p_tambon_id
  ) then
    raise exception 'Applicant member does not belong to the selected tambon'
      using errcode = '42501';
  end if;

  v_application_no := coalesce(
    nullif(btrim(coalesce(p_application_no,'')), ''),
    'APP-' || (extract(year from current_date)::integer + 543)::text || '-' ||
      lpad(nextval('private.v67_application_no_seq')::text, 4, '0')
  );

  insert into public.v67_applications(
    application_no, applicant_member_id, applicant_data, tambon_id,
    status, submitted_at, created_by, updated_by
  ) values (
    v_application_no,
    p_applicant_member_id,
    v_applicant_data,
    p_tambon_id,
    'submitted',
    clock_timestamp(),
    v_actor,
    v_actor
  )
  returning id into v_application_id;

  insert into public.v67_application_funds(application_id, fund_id, source_fund_key)
  select v_application_id, f.id, f.legacy_id
  from unnest(p_fund_ids) as x(fund_id)
  join public.v67_funds f on f.id = x.fund_id;

  v_saved_result := jsonb_build_object(
    'application_id', v_application_id,
    'application_no', v_application_no,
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



create or replace function public.v67_submit_application_by_legacy_keys(
  p_request_id uuid,
  p_applicant_member_id uuid,
  p_applicant_data jsonb,
  p_tambon_name text,
  p_fund_keys text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
  v_tambon_id uuid;
  v_fund_ids uuid[];
  v_input_count integer;
  v_distinct_count integer;
  v_match_count integer;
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

  if p_tambon_name is null or btrim(p_tambon_name) = ''
     or p_fund_keys is null or cardinality(p_fund_keys) < 1
     or cardinality(p_fund_keys) > 10 then
    raise exception 'Exact tambon name and one to ten fund keys are required'
      using errcode = '22023';
  end if;

  select count(*), count(distinct x.fund_key)
    into v_input_count, v_distinct_count
  from unnest(p_fund_keys) as x(fund_key);

  if v_input_count <> v_distinct_count then
    raise exception 'Duplicate fund keys are not allowed' using errcode = '22023';
  end if;

  select t.id into v_tambon_id
  from public.v67_tambons t
  where t.name = btrim(p_tambon_name) and t.active is true;

  if v_tambon_id is null then
    raise exception 'Tambon name did not resolve to one active canonical record'
      using errcode = '22023';
  end if;

  select count(*), count(distinct f.id)
    into v_match_count, v_distinct_count
  from unnest(p_fund_keys) as x(fund_key)
  join public.v67_funds f on f.legacy_id = x.fund_key;

  if v_match_count <> cardinality(p_fund_keys)
     or v_distinct_count <> cardinality(p_fund_keys) then
    raise exception 'One or more exact legacy fund keys are unmapped or ambiguous'
      using errcode = '22023';
  end if;

  select array_agg(f.id order by x.ordinality)
    into v_fund_ids
  from unnest(p_fund_keys) with ordinality as x(fund_key, ordinality)
  join public.v67_funds f on f.legacy_id = x.fund_key;

  return public.v67_submit_application_atomic(
    p_request_id,
    null,
    p_applicant_member_id,
    p_applicant_data,
    v_tambon_id,
    v_fund_ids
  );
end;
$function$;

revoke all on function public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])
  from public, anon, service_role;
grant execute on function public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])
  to authenticated;

commit;
 then
    raise exception 'Applicant date of birth must use YYYY-MM-DD' using errcode = '22023';
  end if;
  v_dob := (p_applicant_data->>'dob')::date;
  if v_dob > current_date then
    raise exception 'Applicant date of birth cannot be in the future' using errcode = '22023';
  end if;

  if p_applicant_data->>'consent' is distinct from 'true'
     or p_applicant_data->>'readAck' is distinct from 'true' then
    raise exception 'PDPA consent and application read acknowledgement are required'
      using errcode = '22023';
  end if;

  if jsonb_typeof(p_applicant_data->'beneficiaries') is distinct from 'array' then
    raise exception 'Beneficiaries must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_applicant_data->'beneficiaries') < 1 then
    raise exception 'At least one named beneficiary is required' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_applicant_data->'beneficiaries'->0->>'name','')), '') is null then
    raise exception 'The first beneficiary must have a name' using errcode = '22023';
  end if;

  if nullif(btrim(p_applicant_data->>'idExpiry'),'') is not null then
    if p_applicant_data->>'idExpiry' !~ '^\\d{4}-\\d{2}-\\d{2}  select count(*), count(distinct x.fund_id)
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
    raise exception 'One or more funds are inactive, collection-only or outside application tambon'
      using errcode = '42501';
  end if;

  if p_applicant_member_id is not null and not exists (
    select 1 from public.v67_members m
    where m.id = p_applicant_member_id and m.tambon_id = p_tambon_id
  ) then
    raise exception 'Applicant member does not belong to the selected tambon'
      using errcode = '42501';
  end if;

  v_application_no := coalesce(
    nullif(btrim(coalesce(p_application_no,'')), ''),
    'APP-' || (extract(year from current_date)::integer + 543)::text || '-' ||
      lpad(nextval('private.v67_application_no_seq')::text, 4, '0')
  );

  insert into public.v67_applications(
    application_no, applicant_member_id, applicant_data, tambon_id,
    status, submitted_at, created_by, updated_by
  ) values (
    v_application_no,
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
  select v_application_id, f.id, f.legacy_id
  from unnest(p_fund_ids) as x(fund_id)
  join public.v67_funds f on f.id = x.fund_id;

  v_saved_result := jsonb_build_object(
    'application_id', v_application_id,
    'application_no', v_application_no,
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



create or replace function public.v67_submit_application_by_legacy_keys(
  p_request_id uuid,
  p_applicant_member_id uuid,
  p_applicant_data jsonb,
  p_tambon_name text,
  p_fund_keys text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
  v_tambon_id uuid;
  v_fund_ids uuid[];
  v_input_count integer;
  v_distinct_count integer;
  v_match_count integer;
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

  if p_tambon_name is null or btrim(p_tambon_name) = ''
     or p_fund_keys is null or cardinality(p_fund_keys) < 1
     or cardinality(p_fund_keys) > 10 then
    raise exception 'Exact tambon name and one to ten fund keys are required'
      using errcode = '22023';
  end if;

  select count(*), count(distinct x.fund_key)
    into v_input_count, v_distinct_count
  from unnest(p_fund_keys) as x(fund_key);

  if v_input_count <> v_distinct_count then
    raise exception 'Duplicate fund keys are not allowed' using errcode = '22023';
  end if;

  select t.id into v_tambon_id
  from public.v67_tambons t
  where t.name = btrim(p_tambon_name) and t.active is true;

  if v_tambon_id is null then
    raise exception 'Tambon name did not resolve to one active canonical record'
      using errcode = '22023';
  end if;

  select count(*), count(distinct f.id)
    into v_match_count, v_distinct_count
  from unnest(p_fund_keys) as x(fund_key)
  join public.v67_funds f on f.legacy_id = x.fund_key;

  if v_match_count <> cardinality(p_fund_keys)
     or v_distinct_count <> cardinality(p_fund_keys) then
    raise exception 'One or more exact legacy fund keys are unmapped or ambiguous'
      using errcode = '22023';
  end if;

  select array_agg(f.id order by x.ordinality)
    into v_fund_ids
  from unnest(p_fund_keys) with ordinality as x(fund_key, ordinality)
  join public.v67_funds f on f.legacy_id = x.fund_key;

  return public.v67_submit_application_atomic(
    p_request_id,
    null,
    p_applicant_member_id,
    p_applicant_data,
    v_tambon_id,
    v_fund_ids
  );
end;
$function$;

revoke all on function public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])
  from public, anon, service_role;
grant execute on function public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])
  to authenticated;

commit;
 then
      raise exception 'ID card expiry must use YYYY-MM-DD' using errcode = '22023';
    end if;
    v_id_expiry := (p_applicant_data->>'idExpiry')::date;
    if v_id_expiry < current_date then
      raise exception 'Applicant ID card has expired' using errcode = '22023';
    end if;
  end if;

  v_applicant_data := jsonb_set(p_applicant_data - 'funds', '{idc}', to_jsonb(v_idc), true);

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
    raise exception 'One or more funds are inactive, collection-only or outside application tambon'
      using errcode = '42501';
  end if;

  if p_applicant_member_id is not null and not exists (
    select 1 from public.v67_members m
    where m.id = p_applicant_member_id and m.tambon_id = p_tambon_id
  ) then
    raise exception 'Applicant member does not belong to the selected tambon'
      using errcode = '42501';
  end if;

  v_application_no := coalesce(
    nullif(btrim(coalesce(p_application_no,'')), ''),
    'APP-' || (extract(year from current_date)::integer + 543)::text || '-' ||
      lpad(nextval('private.v67_application_no_seq')::text, 4, '0')
  );

  insert into public.v67_applications(
    application_no, applicant_member_id, applicant_data, tambon_id,
    status, submitted_at, created_by, updated_by
  ) values (
    v_application_no,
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
  select v_application_id, f.id, f.legacy_id
  from unnest(p_fund_ids) as x(fund_id)
  join public.v67_funds f on f.id = x.fund_id;

  v_saved_result := jsonb_build_object(
    'application_id', v_application_id,
    'application_no', v_application_no,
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



create or replace function public.v67_submit_application_by_legacy_keys(
  p_request_id uuid,
  p_applicant_member_id uuid,
  p_applicant_data jsonb,
  p_tambon_name text,
  p_fund_keys text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
  v_tambon_id uuid;
  v_fund_ids uuid[];
  v_input_count integer;
  v_distinct_count integer;
  v_match_count integer;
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

  if p_tambon_name is null or btrim(p_tambon_name) = ''
     or p_fund_keys is null or cardinality(p_fund_keys) < 1
     or cardinality(p_fund_keys) > 10 then
    raise exception 'Exact tambon name and one to ten fund keys are required'
      using errcode = '22023';
  end if;

  select count(*), count(distinct x.fund_key)
    into v_input_count, v_distinct_count
  from unnest(p_fund_keys) as x(fund_key);

  if v_input_count <> v_distinct_count then
    raise exception 'Duplicate fund keys are not allowed' using errcode = '22023';
  end if;

  select t.id into v_tambon_id
  from public.v67_tambons t
  where t.name = btrim(p_tambon_name) and t.active is true;

  if v_tambon_id is null then
    raise exception 'Tambon name did not resolve to one active canonical record'
      using errcode = '22023';
  end if;

  select count(*), count(distinct f.id)
    into v_match_count, v_distinct_count
  from unnest(p_fund_keys) as x(fund_key)
  join public.v67_funds f on f.legacy_id = x.fund_key;

  if v_match_count <> cardinality(p_fund_keys)
     or v_distinct_count <> cardinality(p_fund_keys) then
    raise exception 'One or more exact legacy fund keys are unmapped or ambiguous'
      using errcode = '22023';
  end if;

  select array_agg(f.id order by x.ordinality)
    into v_fund_ids
  from unnest(p_fund_keys) with ordinality as x(fund_key, ordinality)
  join public.v67_funds f on f.legacy_id = x.fund_key;

  return public.v67_submit_application_atomic(
    p_request_id,
    null,
    p_applicant_member_id,
    p_applicant_data,
    v_tambon_id,
    v_fund_ids
  );
end;
$function$;

revoke all on function public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])
  from public, anon, service_role;
grant execute on function public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])
  to authenticated;

commit;
