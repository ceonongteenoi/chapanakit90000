-- V104.19: audited, bounded application-number search on canonical V67 schema.
-- Application number is the only searchable field in this increment.
-- Never inspect applicant_data, names, national IDs, phone numbers or beneficiary data.

begin;

create index if not exists v10419_applications_number_prefix_idx
  on public.v67_applications (upper(application_no) text_pattern_ops)
  where application_no is not null;

create table if not exists private.v10419_application_search_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  request_id uuid,
  query_prefix text,
  page_limit integer,
  returned_count integer not null default 0,
  outcome text not null check (outcome in ('allow','deny')),
  reason_code text,
  created_at timestamptz not null default clock_timestamp()
);

alter table private.v10419_application_search_audit enable row level security;
revoke all on private.v10419_application_search_audit from public, anon, authenticated, service_role;
revoke all on sequence private.v10419_application_search_audit_id_seq from public, anon, authenticated, service_role;

create or replace function public.v10419_search_applications_by_number(
  p_request_id uuid,
  p_query text,
  p_limit integer default 10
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
  v_query text := upper(btrim(coalesce(p_query, '')));
  v_limit integer := coalesce(p_limit, 10);
  v_items jsonb := '[]'::jsonb;
  v_count integer := 0;
  v_reason text;
begin
  if v_actor is null then
    v_reason := 'authentication_required';
  elsif p_request_id is null then
    v_reason := 'request_id_required';
  elsif char_length(v_query) < 3 or char_length(v_query) > 40
        or position('%' in v_query) > 0
        or position('_' in v_query) > 0
        or position(E'\\' in v_query) > 0
        or v_query ~ '[[:space:]]' then
    v_reason := 'invalid_query';
  elsif v_limit < 1 or v_limit > 20 then
    v_reason := 'limit_out_of_range';
  else
    select p.app_role, p.tambon_id
      into v_role, v_actor_tambon
    from public.v67_profiles p
    where p.user_id = v_actor and p.is_active is true
    for share;

    if v_role is null then
      v_reason := 'active_profile_required';
    elsif v_role not in ('admin','registrar') then
      v_reason := 'role_not_allowed';
    elsif not private.v67_has_permission('applications.read') then
      v_reason := 'permission_denied';
    elsif v_role = 'registrar' and v_actor_tambon is null then
      v_reason := 'tambon_scope_denied';
    end if;
  end if;

  if v_reason is not null then
    insert into private.v10419_application_search_audit(
      actor_id, actor_role, request_id, query_prefix, page_limit, outcome, reason_code
    ) values (
      v_actor, v_role, p_request_id, left(v_query, 40), v_limit, 'deny', v_reason
    );
    return jsonb_build_object('ok', false, 'items', '[]'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(q.item order by q.created_at desc, q.id desc),
    '[]'::jsonb
  ), count(*)::integer
  into v_items, v_count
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
        'createdAt', a.created_at
      ) as item
    from public.v67_applications a
    where upper(a.application_no) like v_query || '%'
      and (v_role = 'admin' or a.tambon_id = v_actor_tambon)
    order by a.created_at desc, a.id desc
    limit v_limit
  ) q;

  insert into private.v10419_application_search_audit(
    actor_id, actor_role, request_id, query_prefix, page_limit,
    returned_count, outcome, reason_code
  ) values (
    v_actor, v_role, p_request_id, left(v_query, 40), v_limit,
    v_count, 'allow', null
  );

  return jsonb_build_object('ok', true, 'items', v_items, 'limit', v_limit);
end;
$function$;

revoke all on function public.v10419_search_applications_by_number(uuid,text,integer)
  from public, anon, service_role;
grant execute on function public.v10419_search_applications_by_number(uuid,text,integer)
  to authenticated;

commit;
