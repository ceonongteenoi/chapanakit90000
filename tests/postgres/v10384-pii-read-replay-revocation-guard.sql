-- V103.84: re-authorize every encrypted PII read replay against current role/scope.
-- Disposable PostgreSQL fixture only. Never returns plaintext PII.
\set ON_ERROR_STOP on

begin;
create table if not exists v10383_fixture.pii_access_replay_denials (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 request_id uuid not null,
 application_id uuid not null,
 reason_code text not null,
 created_at timestamptz not null default clock_timestamp()
);

create or replace function v10383_fixture.read_encrypted_applicant_pii_current(
 p_application_id uuid,p_request_id uuid,p_purpose_code text
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_role text;
 v_active boolean;
 v_tambon uuid;
 v_app_tambon uuid;
 v_result jsonb;
 v_reason text;
begin
 if v_actor is null or p_application_id is null or p_request_id is null then
  return jsonb_build_object('status','denied','reason','invalid_request');
 end if;

 -- Re-check current profile on every call, including an idempotent replay.
 select p.app_role,p.is_active,p.tambon_id
 into v_role,v_active,v_tambon
 from v10382_fixture.profiles p
 where p.user_id=v_actor
 for share;

 if not found or not coalesce(v_active,false) then
  v_reason:='inactive_or_missing_profile';
 elsif v_role not in ('admin','registrar') then
  v_reason:='role_not_permitted';
 else
  select a.tambon_id into v_app_tambon
  from v10381_fixture.applications a
  where a.id=p_application_id
  for share;
  if not found then
   v_reason:='application_not_found';
  elsif v_role='registrar' and v_tambon is distinct from v_app_tambon then
   v_reason:='outside_tambon_scope';
  end if;
 end if;

 if v_reason is not null then
  insert into v10383_fixture.pii_access_replay_denials(
   actor_id,request_id,application_id,reason_code
  ) values(v_actor,p_request_id,p_application_id,v_reason);
  return jsonb_build_object(
   'status',case when v_reason='application_not_found' then 'not_found' else 'denied' end,
   'reason',v_reason
  );
 end if;

 -- The legacy RPC is no longer directly executable by authenticated.
 -- This SECURITY DEFINER wrapper has already re-authorized the live caller.
 v_result:=v10383_fixture.read_encrypted_applicant_pii(
  p_application_id,p_request_id,p_purpose_code
 );
 return v_result;
end;
$function$;

revoke all on table v10383_fixture.pii_access_replay_denials
 from public,anon,authenticated,service_role;
revoke all on function v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)
 from public,anon,authenticated,service_role;
revoke all on function v10383_fixture.read_encrypted_applicant_pii_current(uuid,uuid,text)
 from public,anon,service_role;
grant usage on schema v10383_fixture to authenticated;
grant execute on function v10383_fixture.read_encrypted_applicant_pii_current(uuid,uuid,text)
 to authenticated;

-- Keep the public RPC contract used by the Edge Function, but route it through
-- the current-authorization wrapper rather than the revoked legacy function.
create or replace function public.v10383_read_encrypted_applicant_pii(
 p_application_id uuid,p_request_id uuid,p_purpose_code text
) returns jsonb
language sql security invoker set search_path=''
as $wrapper$
 select v10383_fixture.read_encrypted_applicant_pii_current(
  p_application_id,p_request_id,p_purpose_code
 )
$wrapper$;
revoke all on function public.v10383_read_encrypted_applicant_pii(uuid,uuid,text)
 from public,anon,service_role;
grant execute on function public.v10383_read_encrypted_applicant_pii(uuid,uuid,text)
 to authenticated;
commit;

do $assert$
begin
 if has_function_privilege('authenticated',
  'v10383_fixture.read_encrypted_applicant_pii(uuid,uuid,text)','execute') then
  raise exception 'Legacy RPC must not remain directly executable';
 end if;
 if not has_function_privilege('authenticated',
  'v10383_fixture.read_encrypted_applicant_pii_current(uuid,uuid,text)','execute') then
  raise exception 'Current-authorization wrapper is not executable';
 end if;
 if has_table_privilege('authenticated',
  'v10383_fixture.pii_access_replay_denials','select') then
  raise exception 'Authenticated can directly read replay-denial audit';
 end if;
end
$assert$;

create temporary table v10384_context(application_id uuid);
insert into v10384_context select id from v10381_fixture.applications limit 1;
grant select on pg_temp.v10384_context to authenticated;

-- First call succeeds and reserves the idempotency key.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10384_context;
 v_result:=public.v10383_read_encrypted_applicant_pii(
  v_app,'90000000-0000-4000-8000-000000000081','application_review');
 if v_result->>'status'<>'allowed' or v_result->>'ciphertext_base64' is null then
  raise exception 'Initial Admin encrypted read failed';
 end if;
end
$test$;
commit;

-- Revoke the profile between calls. Replaying the same request must not return
-- the previously authorized ciphertext after the actor loses access.
reset role;
update v10382_fixture.profiles set is_active=false
where user_id='55555555-5555-4555-8555-555555555555';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10384_context;
 v_result:=public.v10383_read_encrypted_applicant_pii(
  v_app,'90000000-0000-4000-8000-000000000081','application_review');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'inactive_or_missing_profile'
  or v_result ? 'ciphertext_base64' then
  raise exception 'Revoked Admin replay returned data or was not denied';
 end if;
end
$test$;
commit;

reset role;
do $assert$
declare v_count integer;
begin
 select count(*) into v_count
 from v10383_fixture.pii_access_replay_denials
 where actor_id='55555555-5555-4555-8555-555555555555'
 and request_id='90000000-0000-4000-8000-000000000081'
 and reason_code='inactive_or_missing_profile';
 if v_count<>1 then raise exception 'Revoked replay denial was not durably audited'; end if;
end
$assert$;

-- Registrar replay must also re-check the current tambon assignment.
update v10382_fixture.profiles set is_active=true,tambon_id='33333333-3333-4333-8333-333333333333'
where user_id='11111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10384_context;
 v_result:=public.v10383_read_encrypted_applicant_pii(
  v_app,'90000000-0000-4000-8000-000000000082','application_review');
 if v_result->>'status'<>'allowed' then
  raise exception 'Initial Registrar read should be allowed';
 end if;
end
$test$;
commit;

reset role;
update v10382_fixture.profiles set tambon_id='44444444-4444-4444-8444-444444444444'
where user_id='11111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_app uuid; v_result jsonb;
begin
 select application_id into v_app from pg_temp.v10384_context;
 v_result:=public.v10383_read_encrypted_applicant_pii(
  v_app,'90000000-0000-4000-8000-000000000082','application_review');
 if v_result->>'status'<>'denied' or v_result->>'reason'<>'outside_tambon_scope'
  or v_result ? 'ciphertext_base64' then
  raise exception 'Registrar replay bypassed current tambon assignment';
 end if;
end
$test$;
commit;

reset role;
do $assert$
declare v_count integer;
begin
 select count(*) into v_count
 from v10383_fixture.pii_access_replay_denials
 where actor_id='11111111-1111-4111-8111-111111111111'
 and request_id='90000000-0000-4000-8000-000000000082'
 and reason_code='outside_tambon_scope';
 if v_count<>1 then raise exception 'Out-of-scope replay denial was not durably audited'; end if;
end
$assert$;
