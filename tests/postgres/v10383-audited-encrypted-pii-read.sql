-- V103.83: audited access to encrypted applicant identity metadata.
-- Disposable PostgreSQL fixture only; no plaintext decryption or live key access.
\set ON_ERROR_STOP on

begin;
create schema if not exists v10383_fixture;
create table v10383_fixture.pii_access_audit (
 actor_id uuid not null,
 request_id uuid not null,
 application_id uuid,
 purpose_code text not null,
 decision text not null check(decision in ('pending','allowed','denied','not_found')),
 reason_code text not null,
 created_at timestamptz not null default clock_timestamp(),
 completed_at timestamptz,
 primary key(actor_id,request_id)
);

insert into v10382_fixture.profiles(user_id,app_role,is_active,tambon_id)
values
 ('55555555-5555-4555-8555-555555555555','admin',true,null),
 ('66666666-6666-4666-8666-666666666666','registrar',true,'44444444-4444-4444-8444-444444444444'),
 ('77777777-7777-4777-8777-777777777777','treasurer',true,'33333333-3333-4333-8333-333333333333'),
 ('88888888-8888-4888-8888-888888888888','registrar',false,'33333333-3333-4333-8333-333333333333')
on conflict(user_id) do update set app_role=excluded.app_role,is_active=excluded.is_active,tambon_id=excluded.tambon_id;
update v10382_fixture.profiles set app_role='registrar',is_active=true,tambon_id='33333333-3333-4333-8333-333333333333'
where user_id='11111111-1111-4111-8111-111111111111';

create or replace function v10383_fixture.read_encrypted_applicant_pii(
 p_application_id uuid,p_request_id uuid,p_purpose_code text
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_audit v10383_fixture.pii_access_audit%rowtype;
 v_role text;
 v_active boolean;
 v_profile_tambon uuid;
 v_app v10381_fixture.applications%rowtype;
 v_reason text;
 v_decision text;
 v_purpose text;
 v_inserted integer;
begin
 if v_actor is null or p_request_id is null or p_application_id is null then
  return jsonb_build_object('status','denied','reason','invalid_request');
 end if;

 v_purpose:=case when p_purpose_code in
  ('application_review','correction_review','member_request')
  then p_purpose_code else 'invalid_purpose' end;

 insert into v10383_fixture.pii_access_audit(
  actor_id,request_id,application_id,purpose_code,decision,reason_code
 ) values(v_actor,p_request_id,p_application_id,v_purpose,'pending','pending')
 on conflict(actor_id,request_id) do nothing;
 get diagnostics v_inserted = row_count;

 select a.* into v_audit
 from v10383_fixture.pii_access_audit a
 where a.actor_id=v_actor and a.request_id=p_request_id
 for update;

 if v_audit.application_id is distinct from p_application_id
    or v_audit.purpose_code is distinct from v_purpose then
  return jsonb_build_object('status','request_conflict');
 end if;

 if v_inserted=0 and v_audit.decision<>'pending' then
  if v_audit.decision='allowed' then
   select a.* into v_app from v10381_fixture.applications a
   where a.id=p_application_id for share;
   if not found then
    return jsonb_build_object('status','not_found','audit_id',v_audit.request_id);
   end if;
   return jsonb_build_object(
    'status','allowed','replayed',true,'audit_request_id',v_audit.request_id,
    'application_id',v_app.id,'encryption_aad_request_id',v_app.request_id,
    'ciphertext_base64',encode(v_app.applicant_id_ciphertext,'base64'),
    'nonce_base64',encode(v_app.applicant_id_nonce,'base64'),
    'encryption_key_version',v_app.encryption_key_version,'last4',v_app.applicant_id_last4
   );
  end if;
  return jsonb_build_object('status',v_audit.decision,'reason',v_audit.reason_code,
   'replayed',true,'audit_request_id',v_audit.request_id);
 end if;

 if v_purpose='invalid_purpose' then
  v_decision:='denied'; v_reason:='invalid_purpose';
 else
  select p.app_role,p.is_active,p.tambon_id
   into v_role,v_active,v_profile_tambon
  from v10382_fixture.profiles p
  where p.user_id=v_actor
  for share;

  if not found or not coalesce(v_active,false) then
   v_decision:='denied'; v_reason:='inactive_or_missing_profile';
  elsif v_role not in ('admin','registrar') then
   v_decision:='denied'; v_reason:='role_not_permitted';
  else
   select a.* into v_app
   from v10381_fixture.applications a
   where a.id=p_application_id
   for share;

   if not found then
    v_decision:='not_found'; v_reason:='application_not_found';
   elsif v_role='registrar' and v_profile_tambon is distinct from v_app.tambon_id then
    v_decision:='denied'; v_reason:='outside_tambon_scope';
   else
    v_decision:='allowed'; v_reason:='authorized';
   end if;
  end if;
 end if;

 update v10383_fixture.pii_access_audit
 set decision=v_decision,reason_code=v_reason,completed_at=clock_timestamp()
 where actor_id=v_actor and request_id=p_request_id;

 if v_decision='allowed' then
  return jsonb_build_object(
   'status','allowed','replayed',false,'audit_request_id',p_request_id,
   'application_id',v_app.id,'encryption_aad_request_id',v_app.request_id,
    'ciphertext_base64',encode(v_app.applicant_id_ciphertext,'base64'),
   'nonce_base64',encode(v_app.applicant_id_nonce,'base64'),
   'encryption_key_version',v_app.encryption_key_version,'last4',v_app.applicant_id_last4
  );
 end if;
 return jsonb_build_object('status',v_decision,'reason',v_reason,
  'replayed',false,'audit_request_id',p_request_id);
end;
$function$;

revoke all on schema v10383_fixture from public,anon,authenticated,service_role;
revoke all on all tables in schema v10383_fixture from public,anon,authenticated,service_role;
grant usage on schema v10383_fixture to authenticated;
revoke all on function v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)
 from public,anon,service_role;
grant execute on function v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)
 to authenticated;

-- Public-schema RPC adapter expected by PostgREST clients. Fixture only.
create or replace function public.v10383_read_encrypted_applicant_pii(
 p_application_id uuid,p_request_id uuid,p_purpose_code text
) returns jsonb language sql security invoker set search_path=''
as $wrapper$
 select v10383_fixture.read_encrypted_applicant_pii(p_application_id,p_request_id,p_purpose_code)
$wrapper$;
revoke all on function public.v10383_read_encrypted_applicant_pii(uuid,uuid,text) from public,anon,service_role;
grant execute on function public.v10383_read_encrypted_applicant_pii(uuid,uuid,text) to authenticated;
commit;

do $assert$
begin
 if has_table_privilege('authenticated','v10381_fixture.applications','select')
  or has_table_privilege('authenticated','v10383_fixture.pii_access_audit','select') then
  raise exception 'Authenticated unexpectedly has direct table read access';
 end if;
 if not has_function_privilege('authenticated',
  'v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)','execute') then
  raise exception 'Authenticated cannot execute audited PII read RPC';
 end if;
 if has_function_privilege('anon',
  'v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)','execute')
  or has_function_privilege('service_role',
  'v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)','execute') then
  raise exception 'Unexpected role can execute audited PII read RPC';
 end if;
end
$assert$;

-- Exercise the API only as authenticated callers. All IDs and PII are synthetic.
create temporary table v10383_test_context(application_id uuid);
insert into v10383_test_context select id from v10381_fixture.applications limit 1;
grant select on pg_temp.v10383_test_context to authenticated;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $test$
declare
 v_app_id uuid; v_result jsonb; v_again jsonb; v_audit_id uuid; v_count integer;
begin
 select application_id into v_app_id from pg_temp.v10383_test_context;
 if v_app_id is null then raise exception 'V103.82 did not create the fixture application'; end if;

 v_result:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000001','application_review');
 if v_result->>'status'<>'allowed' or v_result->>'ciphertext_base64' is null
  or v_result->>'nonce_base64' is null or v_result->>'encryption_key_version' is null
  or v_result->>'encryption_aad_request_id'<>'22222222-2222-4222-8222-222222222222' then
  raise exception 'Admin encrypted PII read failed';
 end if;
 if v_result ?| array['plaintext_id','idc','national_id','applicant_data'] then
  raise exception 'RPC exposed plaintext identity or full applicant JSON';
 end if;
 v_audit_id:=(v_result->>'audit_request_id')::uuid;

 v_again:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000001','application_review');
 if v_again->>'status'<>'allowed' or coalesce((v_again->>'replayed')::boolean,false) is not true
  or (v_again->>'audit_request_id')::uuid<>v_audit_id then
  raise exception 'Same-request replay did not return original audited result';
 end if;
 v_result:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000001','member_request');
 if v_result->>'status'<>'request_conflict' then
  raise exception 'Changed purpose reused an existing request id';
 end if;
end
$test$;
commit;

do $assert$
declare v_count integer;
begin
 select count(*) into v_count from v10383_fixture.pii_access_audit
 where actor_id='55555555-5555-4555-8555-555555555555'
 and request_id='90000000-0000-4000-8000-000000000001';
 if v_count<>1 then raise exception 'Replay created duplicate audit rows'; end if;
end
$assert$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_app_id uuid; v_result jsonb;
begin
 select application_id into v_app_id from pg_temp.v10383_test_context;
 v_result:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000002','application_review');
 if v_result->>'status'<>'allowed' then raise exception 'Same-tambon Registrar read should be allowed'; end if;
end
$test$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
do $test$
declare v_app_id uuid; v_result jsonb;
begin
 select application_id into v_app_id from pg_temp.v10383_test_context;
 v_result:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000003','application_review');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'outside_tambon_scope' then
  raise exception 'Out-of-scope Registrar was not denied';
 end if;
end
$test$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
do $test$
declare v_app_id uuid; v_result jsonb;
begin
 select application_id into v_app_id from pg_temp.v10383_test_context;
 v_result:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000004','application_review');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'role_not_permitted' then
  raise exception 'Treasurer PII read was not denied';
 end if;
end
$test$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
do $test$
declare v_app_id uuid; v_result jsonb;
begin
 select application_id into v_app_id from pg_temp.v10383_test_context;
 v_result:=v10383_fixture.read_encrypted_applicant_pii(v_app_id,
  '90000000-0000-4000-8000-000000000005','application_review');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'inactive_or_missing_profile' then
  raise exception 'Inactive profile PII read was not denied';
 end if;
end
$test$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $test$
declare v_result jsonb;
begin
 v_result:=v10383_fixture.read_encrypted_applicant_pii(
  '99999999-9999-4999-8999-999999999999',
  '90000000-0000-4000-8000-000000000006','application_review');
 if v_result->>'status'<>'not_found' then raise exception 'Unknown application was not logged as not_found'; end if;
 v_result:=v10383_fixture.read_encrypted_applicant_pii(
  (select application_id from pg_temp.v10383_test_context),
  '90000000-0000-4000-8000-000000000007','not_an_allowed_purpose');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'invalid_purpose' then
  raise exception 'Invalid purpose was not denied';
 end if;
end
$test$;
commit;

do $assert$
declare v_count integer;
begin
 select count(*) into v_count from v10383_fixture.pii_access_audit
 where decision='denied';
 if v_count<3 then raise exception 'Expected persisted deny audit records'; end if;
 select count(*) into v_count from v10383_fixture.pii_access_audit
 where decision='not_found';
 if v_count<>1 then raise exception 'Expected exactly one persisted not-found audit record'; end if;
 if exists(select 1 from v10383_fixture.pii_access_audit where decision='pending') then
  raise exception 'An audit reservation remained pending after completion';
 end if;
end
$assert$;
