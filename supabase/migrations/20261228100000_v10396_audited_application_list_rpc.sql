-- V103.96: audited, minimized application list RPC on the canonical V67 schema.
-- This migration is a branch candidate only. It is not applied to Supabase or Production.
-- Never return applicant_data wholesale: V103.69 currently retains plaintext idc there.

begin;

create table if not exists private.v10396_application_list_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  request_id uuid,
  outcome text not null check (outcome in ('allow','deny')),
  tambon_filter uuid,
  status_filter text,
  page_limit integer,
  page_offset integer,
  returned_count integer not null default 0,
  total_count integer not null default 0,
  reason_code text,
  created_at timestamptz not null default clock_timestamp()
);

alter table private.v10396_application_list_audit enable row level security;
revoke all on private.v10396_application_list_audit from public, anon, authenticated, service_role;
revoke all on sequence private.v10396_application_list_audit_id_seq from public, anon, authenticated, service_role;

create or replace function public.v10396_read_application_list(
  p_request_id uuid,
  p_tambon_filter uuid default null,
  p_status_filter text default null,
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
  v_actor_tambon uuid;
  v_limit integer := coalesce(p_limit, 50);
  v_offset integer := coalesce(p_offset, 0);
  v_filter_tambon uuid := p_tambon_filter;
  v_items jsonb := '[]'::jsonb;
  v_total integer := 0;
  v_reason text;
begin
  -- Authorization is deliberately re-evaluated on every invocation.
  -- No cached DTO or request replay can bypass current profile/permission/scope.
  if v_actor is null then
    v_reason := 'authentication_required';
  else
    -- Lock the current active profile through the read so a concurrent
    -- deactivation or tambon reassignment cannot race this authorization.
    select p.app_role, p.tambon_id
      into v_role, v_actor_tambon
    from public.v67_profiles p
    where p.user_id = v_actor and p.is_active is true
    for share;

    if v_role is null then
      v_reason := 'active_profile_required';
    elsif v_role not in ('admin','registrar') then
      v_reason := 'role_not_allowed';
    elsif v_role = 'registrar' and not private.v67_has_permission('applications.read') then
      v_reason := 'permission_denied';
    elsif v_role = 'registrar'
          and (v_actor_tambon is null
               or (v_filter_tambon is not null and v_filter_tambon <> v_actor_tambon)) then
      v_reason := 'tambon_scope_denied';
    end if;
  end if;

  if v_reason is null then
    if p_request_id is null then
      v_reason := 'request_id_required';
    elsif v_limit < 1 or v_limit > 100 then
      v_reason := 'limit_out_of_range';
    elsif v_offset < 0 or v_offset > 5000 then
      v_reason := 'offset_out_of_range';
    elsif p_status_filter is not null
          and p_status_filter not in ('draft','submitted','under_review','approved','rejected','cancelled') then
      v_reason := 'invalid_status_filter';
    end if;
  end if;

  if v_reason is not null then
    insert into private.v10396_application_list_audit(
      actor_id, actor_role, request_id, outcome, tambon_filter, status_filter,
      page_limit, page_offset, reason_code
    ) values (
      v_actor, v_role, p_request_id, 'deny', v_filter_tambon, p_status_filter,
      v_limit, v_offset, v_reason
    );
    return jsonb_build_object('ok', false, 'items', '[]'::jsonb);
  end if;

  -- A Registrar is never allowed to widen scope through caller-supplied filters.
  if v_role = 'registrar' then
    v_filter_tambon := v_actor_tambon;
  end if;

  select count(*)::integer
    into v_total
  from public.v67_applications a
  where (v_filter_tambon is null or a.tambon_id = v_filter_tambon)
    and (p_status_filter is null or a.status = p_status_filter);

  select coalesce(jsonb_agg(q.item order by q.created_at desc, q.id desc), '[]'::jsonb)
    into v_items
  from (
    select
      a.id,
      a.created_at,
      jsonb_build_object(
        'id', a.id,
        'applicationNo', left(a.application_no, 80),
        'status', a.status,
        'tambonId', a.tambon_id,
        'submittedAt', a.submitted_at,
        'createdAt', a.created_at,
        'updatedAt', a.updated_at,
        'applicantName', left(coalesce(
          nullif(btrim(concat_ws(' ',
            nullif(btrim(a.applicant_data->>'prefix'), ''),
            nullif(btrim(a.applicant_data->>'first'), ''),
            nullif(btrim(a.applicant_data->>'last'), '')
          )), ''),
          'ไม่ระบุชื่อ'
        ), 160),
        'funds', coalesce(fund_rows.items, '[]'::jsonb)
      ) as item
    from public.v67_applications a
    left join lateral (
      select jsonb_agg(
        jsonb_build_object('id', fund_limit.id, 'name', left(fund_limit.name, 120))
        order by fund_limit.name, fund_limit.id
      ) as items
      from (
        select f.id, f.name
        from public.v67_application_funds af
        join public.v67_funds f on f.id = af.fund_id
        where af.application_id = a.id
        order by f.name, f.id
        limit 10
      ) fund_limit
    ) fund_rows on true
    where (v_filter_tambon is null or a.tambon_id = v_filter_tambon)
      and (p_status_filter is null or a.status = p_status_filter)
    order by a.created_at desc, a.id desc
    limit v_limit offset v_offset
  ) q;

  insert into private.v10396_application_list_audit(
    actor_id, actor_role, request_id, outcome, tambon_filter, status_filter,
    page_limit, page_offset, returned_count, total_count, reason_code
  ) values (
    v_actor, v_role, p_request_id, 'allow', v_filter_tambon, p_status_filter,
    v_limit, v_offset, jsonb_array_length(v_items), v_total, null
  );

  return jsonb_build_object(
    'ok', true,
    'items', v_items,
    'totalCount', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
end;
$function$;

revoke all on function public.v10396_read_application_list(uuid,uuid,text,integer,integer)
  from public, anon, service_role;
grant execute on function public.v10396_read_application_list(uuid,uuid,text,integer,integer)
  to authenticated;

commit;
