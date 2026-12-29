-- V104.10: audited, PII-free dashboard aggregate RPC on canonical V67 schema.
-- Candidate only. This migration is exercised only in disposable PostgreSQL CI.
-- No applicant_data, per-application identifiers, or individual applicant fields are read or returned.

begin;

create table if not exists private.v10410_dashboard_aggregate_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text,
  request_id uuid,
  month_start date,
  timezone_name text,
  tambon_filter uuid,
  outcome text not null check (outcome in ('allow','deny')),
  reason_code text,
  total_count integer,
  monthly_count integer,
  created_at timestamptz not null default clock_timestamp()
);

alter table private.v10410_dashboard_aggregate_audit enable row level security;
revoke all on private.v10410_dashboard_aggregate_audit from public, anon, authenticated, service_role;
revoke all on sequence private.v10410_dashboard_aggregate_audit_id_seq from public, anon, authenticated, service_role;

create or replace function public.v10410_read_dashboard_aggregate(
  p_request_id uuid,
  p_month date,
  p_timezone text default 'Asia/Bangkok',
  p_tambon_filter uuid default null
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
  v_filter_tambon uuid := p_tambon_filter;
  v_month_start timestamptz;
  v_month_end timestamptz;
  v_total integer := 0;
  v_monthly integer := 0;
  v_submitted integer := 0;
  v_under_review integer := 0;
  v_approved integer := 0;
  v_rejected integer := 0;
  v_cancelled integer := 0;
  v_draft integer := 0;
  v_unassigned integer := 0;
  v_by_tambon jsonb := '[]'::jsonb;
  v_result jsonb;
  v_reason text;
begin
  if v_actor is null then
    v_reason := 'authentication_required';
  elsif p_request_id is null then
    v_reason := 'request_id_required';
  elsif p_month is null or p_month < date '2000-01-01' or p_month > date '2100-12-01' then
    v_reason := 'month_out_of_range';
  elsif p_timezone is null or length(p_timezone) > 64
        or not exists (
          select 1 from pg_catalog.pg_timezone_names z where z.name = p_timezone
        ) then
    v_reason := 'invalid_timezone';
  else
    select p.app_role, p.tambon_id
      into v_role, v_actor_tambon
    from public.v67_profiles p
    where p.user_id = v_actor and p.is_active is true
    for share;

    if v_role is null then
      v_reason := 'active_profile_required';
    elsif v_role = 'admin' then
      null;
    elsif v_role = 'registrar' then
      if not private.v67_has_permission('applications.read') then
        v_reason := 'permission_denied';
      elsif v_actor_tambon is null then
        v_reason := 'tambon_scope_denied';
      elsif v_filter_tambon is not null and v_filter_tambon <> v_actor_tambon then
        v_reason := 'tambon_scope_denied';
      else
        v_filter_tambon := v_actor_tambon;
      end if;
    else
      v_reason := 'role_not_allowed';
    end if;
  end if;

  if v_reason is not null then
    insert into private.v10410_dashboard_aggregate_audit(
      actor_id, actor_role, request_id, month_start, timezone_name,
      tambon_filter, outcome, reason_code
    ) values (
      v_actor, v_role, p_request_id, p_month, p_timezone,
      v_filter_tambon, 'deny', v_reason
    );
    return jsonb_build_object('ok', false);
  end if;

  v_month_start := pg_catalog.date_trunc('month', p_month::timestamp) at time zone p_timezone;
  v_month_end := (pg_catalog.date_trunc('month', p_month::timestamp) + interval '1 month') at time zone p_timezone;

  select
    count(*)::integer,
    count(*) filter (where a.created_at >= v_month_start and a.created_at < v_month_end)::integer,
    count(*) filter (where a.status = 'submitted')::integer,
    count(*) filter (where a.status = 'under_review')::integer,
    count(*) filter (where a.status = 'approved')::integer,
    count(*) filter (where a.status = 'rejected')::integer,
    count(*) filter (where a.status = 'cancelled')::integer,
    count(*) filter (where a.status = 'draft')::integer,
    count(*) filter (where a.tambon_id is null)::integer
  into
    v_total, v_monthly, v_submitted, v_under_review, v_approved,
    v_rejected, v_cancelled, v_draft, v_unassigned
  from public.v67_applications a
  where (v_filter_tambon is null or a.tambon_id = v_filter_tambon);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'tambonId', q.tambon_id,
        'tambonName', left(q.tambon_name, 120),
        'totalCount', q.total_count,
        'submittedCount', q.submitted_count,
        'underReviewCount', q.under_review_count,
        'approvedCount', q.approved_count,
        'rejectedCount', q.rejected_count,
        'cancelledCount', q.cancelled_count,
        'draftCount', q.draft_count
      ) order by q.tambon_name, q.tambon_id
    ),
    '[]'::jsonb
  )
  into v_by_tambon
  from (
    select
      t.id as tambon_id,
      t.name as tambon_name,
      count(a.id)::integer as total_count,
      count(a.id) filter (where a.status='submitted')::integer as submitted_count,
      count(a.id) filter (where a.status='under_review')::integer as under_review_count,
      count(a.id) filter (where a.status='approved')::integer as approved_count,
      count(a.id) filter (where a.status='rejected')::integer as rejected_count,
      count(a.id) filter (where a.status='cancelled')::integer as cancelled_count,
      count(a.id) filter (where a.status='draft')::integer as draft_count
    from public.v67_tambons t
    join public.v67_applications a on a.tambon_id = t.id
    where (v_filter_tambon is null or a.tambon_id = v_filter_tambon)
    group by t.id, t.name
  ) q;

  v_result := jsonb_build_object(
    'ok', true,
    'monthStart', p_month,
    'timezone', p_timezone,
    'totalCount', v_total,
    'monthlyCount', v_monthly,
    'submittedCount', v_submitted,
    'underReviewCount', v_under_review,
    'approvedCount', v_approved,
    'rejectedCount', v_rejected,
    'cancelledCount', v_cancelled,
    'draftCount', v_draft,
    'unassignedCount', v_unassigned,
    'byTambon', v_by_tambon
  );

  insert into private.v10410_dashboard_aggregate_audit(
    actor_id, actor_role, request_id, month_start, timezone_name,
    tambon_filter, outcome, total_count, monthly_count
  ) values (
    v_actor, v_role, p_request_id, p_month, p_timezone,
    v_filter_tambon, 'allow', v_total, v_monthly
  );

  return v_result;
end;
$function$;

revoke all on function public.v10410_read_dashboard_aggregate(uuid,date,text,uuid)
  from public, anon, service_role;
grant execute on function public.v10410_read_dashboard_aggregate(uuid,date,text,uuid)
  to authenticated;

commit;
