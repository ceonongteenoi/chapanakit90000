-- V104.00: audited, minimized application review RPC on the canonical V67 schema.
-- Branch candidate only. Not applied to Supabase or Production.
-- Never return applicant_data wholesale: V103.69 still retains plaintext idc there.

begin;

create table if not exists private.v10400_application_review_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  request_id uuid,
  application_id uuid,
  purpose text not null,
  outcome text not null check (outcome in ('allow','deny')),
  reason_code text,
  created_at timestamptz not null default clock_timestamp()
);

alter table private.v10400_application_review_audit enable row level security;
revoke all on private.v10400_application_review_audit from public, anon, authenticated, service_role;
revoke all on sequence private.v10400_application_review_audit_id_seq from public, anon, authenticated, service_role;

create or replace function public.v10400_read_application_review(
  p_application_id uuid,
  p_request_id uuid,
  p_purpose text default 'application_review'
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
  v_app public.v67_applications%rowtype;
  v_tambon_name text;
  v_funds jsonb := '[]'::jsonb;
  v_beneficiaries jsonb := '[]'::jsonb;
  v_result jsonb;
  v_reason text;
  v_id_digits text;
begin
  -- Every call/replay is freshly authorized; request_id is audit correlation only.
  if v_actor is null then
    v_reason := 'authentication_required';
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
    elsif v_role = 'registrar' and not private.v67_has_permission('applications.read') then
      v_reason := 'permission_denied';
    elsif p_request_id is null then
      v_reason := 'request_id_required';
    elsif p_application_id is null then
      v_reason := 'application_id_required';
    elsif p_purpose is distinct from 'application_review' then
      v_reason := 'purpose_not_allowed';
    elsif v_role = 'registrar' and v_actor_tambon is null then
      v_reason := 'tambon_scope_denied';
    end if;
  end if;

  if v_reason is null then
    select a.*
      into v_app
    from public.v67_applications a
    where a.id = p_application_id
      and (v_role = 'admin' or a.tambon_id = v_actor_tambon)
    for share;

    if not found then
      -- Same denial for unknown and out-of-scope IDs to avoid application enumeration.
      v_reason := 'application_not_found_or_out_of_scope';
    end if;
  end if;

  if v_reason is not null then
    insert into private.v10400_application_review_audit(
      actor_id, actor_role, request_id, application_id, purpose, outcome, reason_code
    ) values (
      v_actor, v_role, p_request_id, p_application_id,
      coalesce(nullif(left(p_purpose, 80), ''), 'unspecified'),
      'deny', v_reason
    );
    return jsonb_build_object('ok', false);
  end if;

  select t.name
    into v_tambon_name
  from public.v67_tambons t
  where t.id = v_app.tambon_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', q.id, 'name', left(q.name, 120))
      order by q.name, q.id
    ),
    '[]'::jsonb
  )
  into v_funds
  from (
    select f.id, f.name
    from public.v67_application_funds af
    join public.v67_funds f on f.id = af.fund_id
    where af.application_id = v_app.id
    order by f.name, f.id
    limit 10
  ) q;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'position', q.position,
        'name', q.name,
        'relationship', q.relationship,
        'age', q.age
      )
      order by q.position
    ),
    '[]'::jsonb
  )
  into v_beneficiaries
  from (
    select
      x.ordinality::integer as position,
      left(coalesce(nullif(btrim(x.value->>'prefix'), '') || ' ', '') ||
           coalesce(nullif(btrim(x.value->>'name'), ''), 'ไม่ระบุชื่อ'), 160) as name,
      left(coalesce(x.value->>'rel', ''), 80) as relationship,
      left(coalesce(x.value->>'age', ''), 4) as age
    from jsonb_array_elements(
      case
        when jsonb_typeof(v_app.applicant_data->'beneficiaries') = 'array'
          then v_app.applicant_data->'beneficiaries'
        else '[]'::jsonb
      end
    ) with ordinality as x(value, ordinality)
    where x.ordinality <= 10
  ) q;

  v_id_digits := regexp_replace(coalesce(v_app.applicant_data->>'idc', ''), '[^0-9]', '', 'g');

  v_result := jsonb_build_object(
    'id', v_app.id,
    'applicationNo', left(coalesce(v_app.application_no, ''), 80),
    'status', v_app.status,
    'tambonId', v_app.tambon_id,
    'tambonName', left(coalesce(v_tambon_name, ''), 120),
    'submittedAt', v_app.submitted_at,
    'createdAt', v_app.created_at,
    'updatedAt', v_app.updated_at,
    'applicant', jsonb_build_object(
      'prefix', left(coalesce(v_app.applicant_data->>'prefix', ''), 40),
      'firstName', left(coalesce(v_app.applicant_data->>'first', ''), 100),
      'lastName', left(coalesce(v_app.applicant_data->>'last', ''), 100),
      'idLast4', case when length(v_id_digits) >= 4 then right(v_id_digits, 4) else null end,
      'dateOfBirth', left(coalesce(v_app.applicant_data->>'dob', ''), 10),
      'phone', left(coalesce(v_app.applicant_data->>'phone', ''), 32),
      'address', left(coalesce(v_app.applicant_data->>'addr', ''), 300),
      'moo', left(coalesce(v_app.applicant_data->>'moo', ''), 40),
      'tambon', left(coalesce(v_app.applicant_data->>'tambon', v_tambon_name, ''), 120),
      'consent', case
        when jsonb_typeof(v_app.applicant_data->'consent') = 'boolean'
          then (v_app.applicant_data->>'consent')::boolean
        else false
      end
    ),
    'funds', v_funds,
    'beneficiaries', v_beneficiaries
  );

  insert into private.v10400_application_review_audit(
    actor_id, actor_role, request_id, application_id, purpose, outcome, reason_code
  ) values (
    v_actor, v_role, p_request_id, v_app.id, 'application_review', 'allow', null
  );

  return jsonb_build_object('ok', true, 'application', v_result);
end;
$function$;

revoke all on function public.v10400_read_application_review(uuid,uuid,text)
  from public, anon, service_role;
grant execute on function public.v10400_read_application_review(uuid,uuid,text)
  to authenticated;

commit;
