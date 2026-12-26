-- V103.88: audited, minimized application review DTO.
-- Disposable PostgreSQL fixture only; returns allowlisted fields, never raw applicant_data.
\set ON_ERROR_STOP on

begin;
create schema if not exists v10388_fixture;
alter table v10382_fixture.profiles
 add column if not exists applications_read boolean not null default false;
update v10382_fixture.profiles set applications_read=true
 where user_id in (
  '11111111-1111-4111-8111-111111111111',
  '66666666-6666-4666-8666-666666666666'
 );
-- V103.82 later promotes its original test actor to Admin; restore the
-- independent Registrar fixture before exercising the review permission path.
update v10382_fixture.profiles
set app_role='registrar',is_active=true,tambon_id='33333333-3333-4333-8333-333333333333',applications_read=true
where user_id='11111111-1111-4111-8111-111111111111';
-- The V103.82 fixture seeds a Registrar only; create an independent Admin actor
-- here instead of assuming a profile exists for the Admin test UUID.
insert into v10382_fixture.profiles(user_id,app_role,is_active,tambon_id,applications_read)
values('55555555-5555-4555-8555-555555555555','admin',true,null,true)
on conflict(user_id) do update set app_role='admin',is_active=true,tambon_id=null,applications_read=true;
alter table v10381_fixture.applications
 add column if not exists application_no text,
 add column if not exists applicant_member_id uuid,
 add column if not exists status text not null default 'submitted',
 add column if not exists submitted_at timestamptz,
 add column if not exists decided_at timestamptz,
 add column if not exists decision_note text,
 add column if not exists updated_at timestamptz not null default clock_timestamp();

create table v10388_fixture.application_review_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 request_id uuid not null,
 application_id uuid not null,
 purpose_code text not null check(purpose_code='application_review'),
 decision text not null check(decision in ('allowed','denied','not_found')),
 reason_code text not null,
 created_at timestamptz not null default clock_timestamp()
);

create or replace function v10388_fixture.read_application_review_dto(
 p_application_id uuid,p_request_id uuid
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_role text;
 v_active boolean;
 v_can_read boolean;
 v_profile_tambon uuid;
 v_app v10381_fixture.applications%rowtype;
 v_data jsonb;
 v_reason text;
 v_decision text;
 v_funds jsonb;
 v_beneficiaries jsonb;
 v_address text;
 v_applicant jsonb;
 v_dto jsonb;
begin
 if v_actor is null or p_application_id is null or p_request_id is null then
  return jsonb_build_object('status','denied','reason','invalid_request');
 end if;

 select p.app_role,p.is_active,p.tambon_id,p.applications_read
 into v_role,v_active,v_profile_tambon,v_can_read
 from v10382_fixture.profiles p
 where p.user_id=v_actor
 for share;

 if not found or not coalesce(v_active,false) then
  v_reason:='inactive_or_missing_profile';
 elsif v_role='admin' then
  null;
 elsif v_role='registrar' and coalesce(v_can_read,false) then
  null;
 else
  v_reason:='role_or_permission_not_permitted';
 end if;

 if v_reason is null then
  select a.* into v_app
  from v10381_fixture.applications a
  where a.id=p_application_id
  for share;

  if not found then
   v_reason:='application_not_found';
  elsif v_role='registrar' and v_profile_tambon is distinct from v_app.tambon_id then
   v_reason:='outside_tambon_scope';
  end if;
 end if;

 v_decision:=case when v_reason is null then 'allowed'
                  when v_reason='application_not_found' then 'not_found'
                  else 'denied' end;
 insert into v10388_fixture.application_review_audit(
  actor_id,request_id,application_id,purpose_code,decision,reason_code
 ) values(v_actor,p_request_id,p_application_id,'application_review',v_decision,
          coalesce(v_reason,'authorized'));

 if v_decision<>'allowed' then
  return jsonb_build_object('status',v_decision,'reason',coalesce(v_reason,'denied'));
 end if;

 v_data:=case when jsonb_typeof(v_app.applicant_data)='object'
              then v_app.applicant_data else '{}'::jsonb end;

 select coalesce(jsonb_agg(value order by ord),'[]'::jsonb)
 into v_funds
 from (
  select value,ord
  from jsonb_array_elements(
   case when jsonb_typeof(v_data->'funds')='array' then v_data->'funds' else '[]'::jsonb end
  ) with ordinality as x(value,ord)
  where jsonb_typeof(value)='string'
  order by ord
  limit 20
 ) f;

 select coalesce(jsonb_agg(
  jsonb_build_object(
   'fullName',nullif(concat_ws(' ',nullif(b->>'prefix',''),nullif(b->>'name','')),''),
   'relationship',nullif(b->>'rel',''),
   'address',nullif(b->>'addr',''),
   'age',nullif(b->>'age',''),
   'idCardLast4',case
     when length(regexp_replace(coalesce(b->>'idc',''),'[^0-9]','','g'))>=4
     then right(regexp_replace(coalesce(b->>'idc',''),'[^0-9]','','g'),4)
     else null end,
   'phone',nullif(b->>'phone',''),
   'pairApplicant',case when b->>'pairApplicant' in ('true','false') then (b->>'pairApplicant')::boolean else false end
  ) order by ord
 ),'[]'::jsonb)
 into v_beneficiaries
 from (
  select value as b,ord
  from jsonb_array_elements(
   case when jsonb_typeof(v_data->'beneficiaries')='array'
        then v_data->'beneficiaries' else '[]'::jsonb end
  ) with ordinality as x(value,ord)
  where jsonb_typeof(value)='object'
    and nullif(concat_ws(' ',nullif(value->>'prefix',''),nullif(value->>'name','')),'') is not null
  order by ord
  limit 10
 ) b_rows;

 v_address:=nullif(concat_ws(' ',
  nullif(v_data->>'houseNo',''),
  case when nullif(v_data->>'moo','') is not null then 'หมู่ '||(v_data->>'moo') end,
  nullif(v_data->>'soi',''),
  nullif(v_data->>'road',''),
  nullif(v_data->>'addr',''),
  nullif(v_data->>'district',''),
  nullif(v_data->>'province','')
 ),'');

 v_applicant:=jsonb_build_object(
  'prefix',nullif(v_data->>'prefix',''),
  'firstName',nullif(v_data->>'first',''),
  'lastName',nullif(v_data->>'last',''),
  'birthDate',nullif(v_data->>'dob',''),
  'phone',nullif(v_data->>'phone',''),
  'tambon',nullif(v_data->>'tambon',''),
  'addressLine',v_address,
  'nationality',nullif(v_data->>'nationality',''),
  'spouse',nullif(v_data->>'spouse',''),
  'idCardExpiry',nullif(v_data->>'idExpiry',''),
  'idCardLast4',case
    when length(regexp_replace(coalesce(v_data->>'idc',''),'[^0-9]','','g'))>=4
    then right(regexp_replace(coalesce(v_data->>'idc',''),'[^0-9]','','g'),4)
    else null end
 );

 v_dto:=jsonb_build_object(
  'id',v_app.id,
  'applicationNo',v_app.application_no,
  'status',v_app.status,
  'submittedAt',v_app.submitted_at,
  'decidedAt',v_app.decided_at,
  'createdAt',v_app.created_at,
  'updatedAt',v_app.updated_at,
  'applicant',v_applicant,
  'funds',v_funds,
  'beneficiaries',v_beneficiaries
 );

 return jsonb_build_object('status','allowed','dto',v_dto);
end;
$function$;

revoke all on schema v10388_fixture from public,anon,authenticated,service_role;
revoke all on all tables in schema v10388_fixture from public,anon,authenticated,service_role;
revoke all on function v10388_fixture.read_application_review_dto(uuid,uuid)
 from public,anon,service_role;
grant usage on schema v10388_fixture to authenticated;
grant execute on function v10388_fixture.read_application_review_dto(uuid,uuid)
 to authenticated;

create or replace function public.v10388_read_application_review_dto(
 p_application_id uuid,p_request_id uuid
) returns jsonb
language sql security invoker set search_path=''
as $wrapper$
 select v10388_fixture.read_application_review_dto(p_application_id,p_request_id)
$wrapper$;
revoke all on function public.v10388_read_application_review_dto(uuid,uuid)
 from public,anon,service_role;
grant execute on function public.v10388_read_application_review_dto(uuid,uuid)
 to authenticated;
commit;

update v10381_fixture.applications
set application_no='SYNTH-APP-0001',
 status='submitted',
 submitted_at=clock_timestamp(),
 updated_at=clock_timestamp(),
 applicant_data=jsonb_build_object(
  'prefix','นาย','first','ตัวอย่าง','last','ทดสอบ','dob','2520-01-15',
  'phone','0800000000','tambon','ตำบลตัวอย่าง','houseNo','99/9','moo',2,
  'soi','สุขใจ','road','ถนนหลัก','addr','ใกล้วัด','district','อำเภอตัวอย่าง',
  'province','จังหวัดตัวอย่าง','nationality','ไทย','spouse','นางตัวอย่าง',
  'idExpiry','2030-01-01','idc','3700501101568',
  'funds',jsonb_build_array('fund-local'),
  'health',jsonb_build_object('allergy',true),
  'card',jsonb_build_object('dataUrl','SYNTHETIC-CARD'),
  'docs',jsonb_build_array(jsonb_build_object('dataUrl','SYNTHETIC-DOC')),
  'signature','SYNTHETIC-SIGNATURE','ocrRaw','SYNTHETIC-OCR',
  'arbitrarySecret','MUST-NOT-RETURN',
  'beneficiaries',jsonb_build_array(jsonb_build_object(
   'prefix','นาง','name','ผู้รับทดสอบ','rel','บุตร','phone','0811111111',
   'addr','บ้านเลขที่ตัวอย่าง','age',24,'idc','1101700203456','pairApplicant',true
  ))
 )
where id=(select id from v10381_fixture.applications limit 1);

create temporary table v10388_test_context(application_id uuid);
insert into v10388_test_context select id from v10381_fixture.applications limit 1;
grant select on pg_temp.v10388_test_context to authenticated;

-- Admin receives only the allowlisted review DTO and never raw applicant_data.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $test$
declare v_app uuid; v_result jsonb; v_dto jsonb; v_serialized text;
begin
 select application_id into v_app from pg_temp.v10388_test_context;
 v_result:=public.v10388_read_application_review_dto(v_app,'90000000-0000-4000-8000-000000000088');
 if v_result->>'status'<>'allowed' then raise exception 'Admin review DTO was not allowed'; end if;
 v_dto:=v_result->'dto';
 if v_dto->'applicant'->>'firstName'<>'ตัวอย่าง'
  or v_dto->'applicant'->>'idCardLast4'<>'1568'
  or v_dto->'beneficiaries'->0->>'idCardLast4'<>'3456' then
  raise exception 'Review DTO omitted required fields or masking';
 end if;
 v_serialized:=v_dto::text;
 if position('3700501101568' in v_serialized)>0
  or position('1101700203456' in v_serialized)>0
  or position('SYNTHETIC-CARD' in v_serialized)>0
  or position('SYNTHETIC-DOC' in v_serialized)>0
  or position('SYNTHETIC-SIGNATURE' in v_serialized)>0
  or position('SYNTHETIC-OCR' in v_serialized)>0
  or position('MUST-NOT-RETURN' in v_serialized)>0
  or position('health' in v_serialized)>0 then
  raise exception 'Review DTO leaked raw identity or excluded applicant data';
 end if;
end
$test$;
commit;

-- Registrar with permission and same tambon is allowed.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10388_test_context;
 v_result:=public.v10388_read_application_review_dto(v_app,'90000000-0000-4000-8000-000000000089');
 if v_result->>'status'<>'allowed' then raise exception 'Scoped Registrar review was not allowed'; end if;
end
$test$;
commit;

-- Registrar with a different tambon is denied and audited.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10388_test_context;
 v_result:=public.v10388_read_application_review_dto(v_app,'90000000-0000-4000-8000-000000000090');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'outside_tambon_scope'
  or v_result ? 'dto' then
  raise exception 'Out-of-scope Registrar received application review DTO';
 end if;
end
$test$;
commit;

-- Treasurer is denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10388_test_context;
 v_result:=public.v10388_read_application_review_dto(v_app,'90000000-0000-4000-8000-000000000091');
 if v_result->>'status'<>'denied' or v_result ? 'dto' then
  raise exception 'Treasurer received application review DTO';
 end if;
end
$test$;
commit;

reset role;
do $assert$
begin
 if has_table_privilege('authenticated','v10388_fixture.application_review_audit','select')
  or has_table_privilege('authenticated','v10388_fixture.application_review_audit','insert')
  or has_table_privilege('anon','v10388_fixture.application_review_audit','select') then
  raise exception 'Direct application review audit table access is exposed';
 end if;
 if not has_function_privilege('authenticated',
  'public.v10388_read_application_review_dto(uuid,uuid)','execute') then
  raise exception 'Authenticated caller cannot execute DTO RPC';
 end if;
 if has_function_privilege('anon',
  'public.v10388_read_application_review_dto(uuid,uuid)','execute')
  or has_function_privilege('service_role',
  'public.v10388_read_application_review_dto(uuid,uuid)','execute') then
  raise exception 'Unexpected role can execute application review DTO RPC';
 end if;
end
$assert$;

do $assert$
declare v_count integer;
begin
 select count(*) into v_count
 from v10388_fixture.application_review_audit
 where decision='allowed';
 if v_count<>2 then raise exception 'Expected Admin and Registrar allowed audit events'; end if;
 select count(*) into v_count
 from v10388_fixture.application_review_audit
 where decision='denied';
 if v_count<>2 then raise exception 'Expected out-of-scope Registrar and Treasurer denial audit events'; end if;
end
$assert$;
