-- V103.96: audited, minimized application list DTO against the canonical V67 schema.
-- This migration is a branch candidate only; do not deploy until Supabase integration review.
begin;

create table if not exists private.v10396_application_list_requests (
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  request_hash text not null check (char_length(request_hash) = 64),
  created_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, request_id)
);

create table if not exists private.v10396_application_list_audit (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text,
  request_id uuid,
  requested_tambon_id uuid references public.v67_tambons(id),
  page_limit integer,
  page_offset integer,
  decision text not null check (decision in ('allow','deny','conflict')),
  reason_code text not null,
  returned_count integer not null default 0,
  replay boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);

alter table private.v10396_application_list_requests enable row level security;
alter table private.v10396_application_list_audit enable row level security;
revoke all on table private.v10396_application_list_requests from public, anon, authenticated, service_role;
revoke all on table private.v10396_application_list_audit from public, anon, authenticated, service_role;
revoke all on sequence private.v10396_application_list_audit_id_seq from public, anon, authenticated, service_role;

create index if not exists v10396_application_list_audit_actor_time_idx
  on private.v10396_application_list_audit(actor_id, created_at desc);
create index if not exists v10396_application_list_audit_request_idx
  on private.v10396_application_list_audit(actor_id, request_id, created_at desc);

create or replace function public.v10396_read_application_list(
  p_request_id uuid,
  p_tambon_filter uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_tambon_id uuid;
  v_request_hash text;
  v_saved_hash text;
  v_inserted integer := 0;
  v_replay boolean := false;
  v_items jsonb := '[]'::jsonb;
  v_returned_count integer := 0;
  v_has_more boolean := false;
begin
  if v_actor is null then
    insert into private.v10396_application_list_audit(
      actor_id, request_id, requested_tambon_id, page_limit, page_offset,
      decision, reason_code
    ) values (null, p_request_id, p_tambon_filter, p_limit, p_offset, 'deny', 'authentication_required');
    return jsonb_build_object('ok', false, 'error', 'access_denied');
  end if;

  select p.app_role, p.tambon_id
    into v_role, v_tambon_id
  from public.v67_profiles p
  where p.user_id = v_actor and p.is_active is true
  for share;

  if v_role is null then
    insert into private.v10396_application_list_audit(
      actor_id, actor_role, request_id, requested_tambon_id, page_limit, page_offset,
      decision, reason_code
    ) values (v_actor, null, p_request_id, p_tambon_filter, p_limit, p_offset, 'deny', 'active_profile_required');
    return jsonb_build_object('ok', false, 'error', 'access_denied');
  end if;

  if v_role not in ('admin','registrar')
     or (v_role = 'registrar' and not private.v67_has_permission('applications.read')) then
    insert into private.v10396_application_list_audit(
      actor_id, actor_role, request_id, requested_tambon_id, page_limit, page_offset,
      decision, reason_code
    ) values (v_actor, v_role, p_request_id, p_tambon_filter, p_limit, p_offset, 'deny', 'role_or_permission_denied');
    return jsonb_build_object('ok', false, 'error', 'access_denied');
  end if;

  if v_role = 'registrar' and (
       v_tambon_id is null
       or (p_tambon_filter is not null and p_tambon_filter is distinct from v_tambon_id)
     ) then
    insert into private.v10396_application_list_audit(
      actor_id, actor_role, request_id, requested_tambon_id, page_limit, page_offset,
      decision, reason_code
    ) values (v_actor, v_role, p_request_id, p_tambon_filter, p_limit, p_offset, 'deny', 'tambon_scope_denied');
    return jsonb_build_object('ok', false, 'error', 'access_denied');
  end if;

  if p_request_id is null or p_limit is null or p_limit < 1 or p_limit > 100
     or p_offset is null or p_offset < 0 or p_offset > 10000 then
    insert into private.v10396_application_list_audit(
      actor_id, actor_role, request_id, requested_tambon_id, page_limit, page_offset,
      decision, reason_code
    ) values (v_actor, v_role, p_request_id, p_tambon_filter, p_limit, p_offset, 'deny', 'invalid_pagination_or_request');
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;

  v_request_hash := encode(extensions.digest(convert_to(jsonb_build_object(
    'tambon_filter', p_tambon_filter,
    'limit', p_limit,
    'offset', p_offset
  )::text, 'UTF8'), 'sha256'), 'hex');

  insert into private.v10396_application_list_requests(actor_id, request_id, request_hash)
  values (v_actor, p_request_id, v_request_hash)
  on conflict (actor_id, request_id) do nothing;

  get diagnostics v_inserted = row_count;

  select r.request_hash into v_saved_hash
  from private.v10396_application_list_requests r
  where r.actor_id = v_actor and r.request_id = p_request_id
  for update;

  if v_saved_hash is distinct from v_request_hash then
    insert into private.v10396_application_list_audit(
      actor_id, actor_role, request_id, requested_tambon_id, page_limit, page_offset,
      decision, reason_code
    ) values (v_actor, v_role, p_request_id, p_tambon_filter, p_limit, p_offset, 'conflict', 'request_id_payload_mismatch');
    return jsonb_build_object('ok', false, 'error', 'request_id_conflict');
  end if;

  v_replay := (v_inserted = 0);
  update private.v10396_application_list_requests
  set last_seen_at = clock_timestamp()
  where actor_id = v_actor and request_id = p_request_id;

  with page_rows as (
    select
      a.id,
      a.application_no,
      a.status,
      a.submitted_at,
      a.created_at,
      a.updated_at,
      a.tambon_id,
      t.name as tambon_name,
      nullif(btrim(concat_ws(' ',
        nullif(btrim(a.applicant_data->>'prefix'), ''),
        nullif(btrim(a.applicant_data->>'first'), ''),
        nullif(btrim(a.applicant_data->>'last'), '')
      )), '') as applicant_name,
      count(distinct af.fund_id)::integer as fund_count,
      row_number() over (order by a.created_at desc, a.id desc) as row_no
    from public.v67_applications a
    left join public.v67_tambons t on t.id = a.tambon_id
    left join public.v67_application_funds af on af.application_id = a.id
    where (
      (v_role = 'admin' and (p_tambon_filter is null or a.tambon_id = p_tambon_filter))
      or
      (v_role = 'registrar' and a.tambon_id = v_tambon_id)
    )
    group by a.id, t.name
    order by a.created_at desc, a.id desc
    limit (p_limit + 1)
    offset p_offset
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'applicationNo', application_no,
      'status', status,
      'submittedAt', submitted_at,
      'createdAt', created_at,
      'updatedAt', updated_at,
      'tambonId', tambon_id,
      'tambonName', tambon_name,
      'applicantName', applicant_name,
      'fundCount', fund_count
    ) order by row_no) filter (where row_no <= p_limit), '[]'::jsonb),
    count(*) filter (where row_no <= p_limit)::integer,
    coalesce(bool_or(row_no > p_limit), false)
  into v_items, v_returned_count, v_has_more
  from page_rows;

  insert into private.v10396_application_list_audit(
    actor_id, actor_role, request_id, requested_tambon_id, page_limit, page_offset,
    decision, reason_code, returned_count, replay
  ) values (
    v_actor, v_role, p_request_id, p_tambon_filter, p_limit, p_offset,
    'allow', 'authorized_list_read', v_returned_count, v_replay
  );

  return jsonb_build_object(
    'ok', true,
    'items', v_items,
    'limit', p_limit,
    'offset', p_offset,
    'hasMore', v_has_more
  );
end;
$function$;

revoke all on function public.v10396_read_application_list(uuid,uuid,integer,integer)
  from public, anon, service_role;
grant execute on function public.v10396_read_application_list(uuid,uuid,integer,integer)
  to authenticated;

commit;
