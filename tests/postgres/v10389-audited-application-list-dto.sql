-- V103.89: audited, minimized application list/summary DTO.
-- Disposable PostgreSQL fixture only. Never returns raw applicant_data.
\set ON_ERROR_STOP on
begin;
create schema if not exists v10389_fixture;

create table v10389_fixture.application_list_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 request_id uuid not null,
 requested_tambon_id uuid,
 effective_tambon_id uuid,
 decision text not null check(decision in ('allowed','denied')),
 reason_code text not null,
 returned_count integer not null default 0 check(returned_count between 0 and 100),
 created_at timestamptz not null default clock_timestamp()
);

create or replace function v10389_fixture.read_application_list_dto(
 p_request_id uuid,
 p_tambon_filter uuid default null,
 p_limit integer default 50
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_role text;
 v_active boolean;
 v_can_read boolean;
 v_profile_tambon uuid;
 v_effective_tambon uuid;
 v_reason text;
 v_rows jsonb:='[]'::jsonb;
 v_count integer:=0;
 v_limit integer;
begin
 if v_actor is null or p_request_id is null then
  return jsonb_build_object('status','denied','reason','invalid_request');
 end if;
 if p_limit is null or p_limit<1 or p_limit>100 then
  v_reason:='invalid_limit';
 end if;

 select p.app_role,p.is_active,p.tambon_id,p.applications_read
 into v_role,v_active,v_profile_tambon,v_can_read
 from v10382_fixture.profiles p
 where p.user_id=v_actor
 for share;

 if v_reason is null then
  if not found or not coalesce(v_active,false) then
   v_reason:='inactive_or_missing_profile';
  elsif v_role='admin' then
   v_effective_tambon:=p_tambon_filter;
  elsif v_role='registrar' and coalesce(v_can_read,false) then
   if p_tambon_filter is not null and p_tambon_filter is distinct from v_profile_tambon then
    v_reason:='outside_tambon_scope';
   else
    v_effective_tambon:=v_profile_tambon;
   end if;
  else
   v_reason:='role_or_permission_not_permitted';
  end if;
 end if;

 if v_reason is null then
  v_limit:=p_limit;
  select coalesce(jsonb_agg(q.item order by q.sort_submitted desc nulls last,q.sort_created desc,q.sort_id), '[]'::jsonb)
  into v_rows
  from (
   select
    jsonb_build_object(
     'id',a.id,
     'applicationNo',a.application_no,
     'status',a.status,
     'tambonId',a.tambon_id,
     'submittedAt',a.submitted_at,
     'createdAt',a.created_at,
     'updatedAt',a.updated_at,
     'applicantName',nullif(concat_ws(' ',
       nullif(a.applicant_data->>'prefix',''),
       nullif(a.applicant_data->>'first',''),
       nullif(a.applicant_data->>'last','')),''),
     'applicantIdLast4',a.applicant_id_last4,
     'fundCount',coalesce(cardinality(a.fund_ids),0),
     'beneficiaryCount',case
       when jsonb_typeof(a.applicant_data->'beneficiaries')='array'
       then jsonb_array_length(a.applicant_data->'beneficiaries') else 0 end
    ) as item,
    a.submitted_at as sort_submitted,
    a.created_at as sort_created,
    a.id as sort_id
   from v10381_fixture.applications a
   where v_effective_tambon is null or a.tambon_id=v_effective_tambon
   order by a.submitted_at desc nulls last,a.created_at desc,a.id
   limit v_limit
  ) q;
  v_count:=jsonb_array_length(v_rows);
 end if;

 insert into v10389_fixture.application_list_audit(
  actor_id,request_id,requested_tambon_id,effective_tambon_id,
  decision,reason_code,returned_count
 ) values(
  v_actor,p_request_id,p_tambon_filter,v_effective_tambon,
  case when v_reason is null then 'allowed' else 'denied' end,
  coalesce(v_reason,'authorized'),v_count
 );

 if v_reason is not null then
  return jsonb_build_object('status','denied','reason',v_reason);
 end if;
 return jsonb_build_object('status','allowed','items',v_rows,'count',v_count);
end;
$function$;

revoke all on schema v10389_fixture from public,anon,authenticated,service_role;
revoke all on all tables in schema v10389_fixture from public,anon,authenticated,service_role;
revoke all on function v10389_fixture.read_application_list_dto(uuid,uuid,integer)
 from public,anon,service_role;
grant usage on schema v10389_fixture to authenticated;
grant execute on function v10389_fixture.read_application_list_dto(uuid,uuid,integer)
 to authenticated;

create or replace function public.v10389_read_application_list_dto(
 p_request_id uuid,p_tambon_filter uuid default null,p_limit integer default 50
) returns jsonb
language sql security invoker set search_path=''
as $wrapper$
 select v10389_fixture.read_application_list_dto(p_request_id,p_tambon_filter,p_limit)
$wrapper$;
revoke all on function public.v10389_read_application_list_dto(uuid,uuid,integer)
 from public,anon,service_role;
grant execute on function public.v10389_read_application_list_dto(uuid,uuid,integer)
 to authenticated;
commit;

-- Admin may request the all-tambon list, but receives only the summary allowlist.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $test$
declare v_result jsonb; v_item jsonb; v_text text;
begin
 v_result:=public.v10389_read_application_list_dto(
  '90000000-0000-4000-8000-000000000189',null,50
 );
 if v_result->>'status'<>'allowed' or coalesce((v_result->>'count')::integer,0)<1 then
  raise exception 'Admin application list was not returned';
 end if;
 v_item:=v_result->'items'->0;
 if not (v_item ? 'id' and v_item ? 'applicationNo' and v_item ? 'status'
   and v_item ? 'applicantName' and v_item ? 'fundCount'
   and v_item ? 'beneficiaryCount' and v_item ? 'applicantIdLast4') then
  raise exception 'Application list DTO is missing required summary fields';
 end if;
 v_text:=v_result::text;
 if position('3700501101568' in v_text)>0
  or position('1101700203456' in v_text)>0
  or position('applicant_data' in v_text)>0
  or position('0800000000' in v_text)>0
  or position('SYNTHETIC-CARD' in v_text)>0
  or position('SYNTHETIC-DOC' in v_text)>0
  or position('SYNTHETIC-SIGNATURE' in v_text)>0
  or position('SYNTHETIC-OCR' in v_text)>0 then
  raise exception 'Application list DTO leaked full ID, contact or arbitrary payload';
 end if;
end
$test$;
commit;

-- Same-tambon Registrar is automatically scoped to their own tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_result jsonb;
begin
 v_result:=public.v10389_read_application_list_dto(
  '90000000-0000-4000-8000-000000000190',null,25
 );
 if v_result->>'status'<>'allowed' then
  raise exception 'Scoped Registrar application list was not allowed';
 end if;
 if exists (
  select 1 from jsonb_array_elements(v_result->'items') x
  where x->>'tambonId'<>'33333333-3333-4333-8333-333333333333'
 ) then
  raise exception 'Registrar application list crossed tambon boundary';
 end if;
end
$test$;
commit;

-- Registrar cannot override their scope with another tambon filter.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_result jsonb;
begin
 v_result:=public.v10389_read_application_list_dto(
  '90000000-0000-4000-8000-000000000191',
  '44444444-4444-4444-8444-444444444444',25
 );
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'outside_tambon_scope'
  or v_result ? 'items' then
  raise exception 'Registrar overrode tambon scope';
 end if;
end
$test$;
commit;

-- Treasurer remains excluded from application list access.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
do $test$
declare v_result jsonb;
begin
 v_result:=public.v10389_read_application_list_dto(
  '90000000-0000-4000-8000-000000000192',null,25
 );
 if v_result->>'status'<>'denied' or v_result ? 'items' then
  raise exception 'Treasurer received application list';
 end if;
end
$test$;
commit;

reset role;
do $assert$
declare v_count integer;
begin
 if has_table_privilege('authenticated','v10389_fixture.application_list_audit','select')
  or has_table_privilege('authenticated','v10389_fixture.application_list_audit','insert')
  or has_table_privilege('anon','v10389_fixture.application_list_audit','select') then
  raise exception 'Direct application list audit table access is exposed';
 end if;
 if has_function_privilege('anon',
  'public.v10389_read_application_list_dto(uuid,uuid,integer)','execute') then
  raise exception 'Anon can execute application list DTO RPC';
 end if;
 select count(*) into v_count from v10389_fixture.application_list_audit where decision='allowed';
 if v_count<>2 then raise exception 'Expected two allowed application list audit events'; end if;
 select count(*) into v_count from v10389_fixture.application_list_audit where decision='denied';
 if v_count<>2 then raise exception 'Expected two denied application list audit events'; end if;
end
$assert$;
