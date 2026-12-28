-- V103.96: exercise audited application list RPC after full V103.94 replay and V103.95 RLS fixture.
-- All rows and identities are synthetic and exist only in disposable PostgreSQL CI.

insert into public.v67_applications(id, application_no, applicant_data, tambon_id, status, submitted_at)
values (
  'a0396000-0000-4000-8000-000000000001',
  'V10396-REDACTION',
  '{"prefix":"นาย","first":"Synthetic","last":"Redaction","idc":"SYNTHETIC-DO-NOT-USE"}'::jsonb,
  (select id from public.v67_tambons where code='BAN_LAO'),
  'submitted',
  now()
)
on conflict (id) do nothing;

insert into public.v67_application_funds(application_id, fund_id, source_fund_key)
select
  'a0396000-0000-4000-8000-000000000001',
  f.id,
  coalesce(f.legacy_id, f.fund_code, 'V10396-SYNTHETIC')
from public.v67_funds f
where f.is_active is true and f.accepts_applications is true and f.is_central is true
order by f.id
limit 1
on conflict (application_id, fund_id) do nothing;

-- Admin: cross-tambon list, bounded result, safe DTO, and normalized fund join.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare
  v jsonb;
  v_text text;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000101', null, 'submitted', 100, 0
  );
  if v->>'ok' <> 'true' then raise exception 'Admin list should be allowed: %', v; end if;
  if (v->>'totalCount')::integer <> 5 then
    raise exception 'Admin should see five synthetic submitted rows, got %', v->>'totalCount';
  end if;
  v_text := v::text;
  if position('SYNTHETIC-DO-NOT-USE' in v_text) > 0
     or position('"idc"' in v_text) > 0
     or position('applicant_data' in v_text) > 0 then
    raise exception 'List DTO leaked raw applicant ID or applicant_data';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v->'items') item
    where item->>'id' = 'a0396000-0000-4000-8000-000000000001'
      and item->>'applicantName' = 'นาย Synthetic Redaction'
  ) then
    raise exception 'Expected minimized applicant name was not returned';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v->'items') item
    where item->>'id' = 'a0396000-0000-4000-8000-000000000001'
      and jsonb_array_length(item->'funds') = 1
  ) then
    raise exception 'Expected fund details from canonical application_funds junction';
  end if;
end $$;
commit;

-- Registrar: always scoped to current assigned tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000102', null, null, 50, 0
  );
  if v->>'ok' <> 'true' or (v->>'totalCount')::integer <> 2 then
    raise exception 'Registrar should see only two Ban Lao synthetic rows: %', v;
  end if;
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000103',
    (select id from public.v67_tambons where code='NONG_BUA'),
    null, 50, 0
  );
  if v->>'ok' <> 'false' then
    raise exception 'Registrar must not widen scope with a different tambon filter';
  end if;
end $$;
commit;

-- Admin permission overrides are also honored by the audited DTO.
update public.v67_profiles
set permission_overrides='{"applications.read":false}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000001';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $v10396$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000109', null, null, 50, 0
  );
  if v->>'ok' <> 'true' then
    raise exception 'Admin must remain allowed by the canonical Admin-first permission helper';
  end if;
end $v10396$;
commit;

update public.v67_profiles
set permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000001';

-- Explicit permission override false is honored, including for list RPC.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000003',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000104', null, null, 50, 0
  );
  if v->>'ok' <> 'false' then
    raise exception 'Explicit applications.read=false must deny list access';
  end if;
end $$;
commit;

-- Treasurer, inactive profile and unknown actor are denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000007',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000105', null, null, 50, 0
  );
  if v->>'ok' <> 'false' then raise exception 'Treasurer must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000008',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000106', null, null, 50, 0
  );
  if v->>'ok' <> 'false' then raise exception 'Inactive Registrar must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000099',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000107', null, null, 50, 0
  );
  if v->>'ok' <> 'false' then raise exception 'Unknown actor must be denied'; end if;
end $$;
commit;

-- Replay authorization: same request ID is re-evaluated after profile deactivation.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000108', null, null, 50, 0
  );
  if v->>'ok' <> 'true' then raise exception 'First Registrar read should succeed'; end if;
end $$;
commit;

update public.v67_profiles
set is_active=false
where user_id='a0395000-0000-4000-8000-000000000002';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare v jsonb;
begin
  v := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000108', null, null, 50, 0
  );
  if v->>'ok' <> 'false' then
    raise exception 'Same request replay after deactivation must be denied';
  end if;
end $$;
commit;

-- The audit trail is private; callers cannot read or mutate it directly.
do $$
begin
  if has_table_privilege('authenticated','private.v10396_application_list_audit','SELECT')
     or has_table_privilege('authenticated','private.v10396_application_list_audit','INSERT')
     or has_table_privilege('authenticated','private.v10396_application_list_audit','UPDATE')
     or has_table_privilege('authenticated','private.v10396_application_list_audit','DELETE') then
    raise exception 'Authenticated role unexpectedly has direct audit table access';
  end if;
  if (select count(*) from private.v10396_application_list_audit where outcome='deny') < 6 then
    raise exception 'Expected denied reads to be audited';
  end if;
  if not exists (
    select 1 from private.v10396_application_list_audit
    where request_id='a0396000-0000-4000-8000-000000000108'
      and outcome='allow'
  ) or not exists (
    select 1 from private.v10396_application_list_audit
    where request_id='a0396000-0000-4000-8000-000000000108'
      and outcome='deny' and reason_code='active_profile_required'
  ) then
    raise exception 'Same request must have a fresh allow then deny audit after revocation';
  end if;
end $$;
