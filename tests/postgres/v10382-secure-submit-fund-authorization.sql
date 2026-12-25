-- V103.82: compose signed-envelope verification with canonical role/fund authorization.
-- Disposable PostgreSQL fixture only. Runs after V103.73 and V103.81 fixtures.
\set ON_ERROR_STOP on
begin;
delete from v10381_fixture.submit_requests;
delete from v10381_fixture.lookup_tokens;
delete from v10381_fixture.applications;

create schema if not exists v10382_fixture;
create table v10382_fixture.profiles(
 user_id uuid primary key, app_role text not null check(app_role in ('admin','registrar','treasurer')),
 is_active boolean not null default true, tambon_id uuid
);
create table v10382_fixture.funds(
 id uuid primary key, is_active boolean not null, accepts_applications boolean not null,
 is_central boolean not null default false, tambon_id uuid,
 check ((is_central and tambon_id is null) or (not is_central and tambon_id is not null))
);
insert into v10382_fixture.profiles(user_id,app_role,is_active,tambon_id)
values('11111111-1111-4111-8111-111111111111','registrar',true,'33333333-3333-4333-8333-333333333333');
insert into v10382_fixture.funds(id,is_active,accepts_applications,is_central,tambon_id)
values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,true,false,'33333333-3333-4333-8333-333333333333');

create or replace function v10381_fixture.submit_secure(
 p_canonical_payload text,p_signature_hex text,p_signing_key_version text,
 p_actor_id uuid,p_request_id uuid,p_tambon_id uuid,p_fund_ids uuid[],
 p_applicant_data jsonb,p_test_now_seconds bigint
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid(); v_payload jsonb; v_hash text; v_saved_hash text;
 v_application_id uuid; v_ciphertext bytea; v_nonce bytea;
 v_encryption_version text; v_last4 text; v_item jsonb;
 v_role text; v_profile_tambon uuid; v_fund record; v_fund_count integer;
begin
 if v_actor is null or p_actor_id is distinct from v_actor then
  raise exception 'Authenticated actor mismatch' using errcode='42501';
 end if;
 if p_fund_ids is null or cardinality(p_fund_ids)<1 or cardinality(p_fund_ids)>10
    or array_position(p_fund_ids,null) is not null
    or cardinality(p_fund_ids)<>(select count(distinct x) from unnest(p_fund_ids) x) then
  raise exception 'Invalid canonical fund scope' using errcode='22023';
 end if;
 if not private.v10373_verify_submission_envelope(
  p_canonical_payload,p_signature_hex,p_signing_key_version,v_actor,
  p_request_id,p_tambon_id,p_fund_ids,p_applicant_data,p_test_now_seconds
 ) then
  raise exception 'Signed secure submission envelope is invalid' using errcode='42501';
 end if;

 select p.app_role,p.tambon_id into v_role,v_profile_tambon
 from v10382_fixture.profiles p where p.user_id=v_actor and p.is_active for share;
 if v_role is null or v_role not in ('admin','registrar') then
  raise exception 'Admin or Registrar role required' using errcode='42501';
 end if;
 if v_role='registrar' and v_profile_tambon is distinct from p_tambon_id then
  raise exception 'Registrar is outside selected tambon' using errcode='42501';
 end if;

 select count(*) into v_fund_count from v10382_fixture.funds f where f.id=any(p_fund_ids);
 if v_fund_count<>cardinality(p_fund_ids) then
  raise exception 'Unknown fund identifier' using errcode='42501';
 end if;
 for v_fund in select f.* from v10382_fixture.funds f where f.id=any(p_fund_ids) order by f.id for share loop
  if not v_fund.is_active or not v_fund.accepts_applications then
   raise exception 'Fund inactive or application intake disabled' using errcode='42501';
  end if;
  if not v_fund.is_central and v_fund.tambon_id is distinct from p_tambon_id then
   raise exception 'Fund outside selected tambon' using errcode='42501';
  end if;
 end loop;

 v_payload:=p_canonical_payload::jsonb;
 v_ciphertext:=decode(v_payload->'applicantPii'->>'ciphertextBase64','base64');
 v_nonce:=decode(v_payload->'applicantPii'->>'nonceBase64','base64');
 v_encryption_version:=v_payload->'applicantPii'->>'encryptionKeyVersion';
 v_last4:=v_payload->'applicantPii'->>'last4';
 if octet_length(v_ciphertext)<16 or octet_length(v_nonce)<>12 then
  raise exception 'Encrypted applicant PII envelope has invalid binary dimensions' using errcode='22023';
 end if;

 v_hash:=encode(extensions.digest(convert_to(p_canonical_payload,'UTF8'),'sha256'),'hex');
 insert into v10381_fixture.submit_requests(actor_id,request_id,payload_hash)
 values(v_actor,p_request_id,v_hash) on conflict(actor_id,request_id) do nothing;
 select r.payload_hash,r.application_id into v_saved_hash,v_application_id
 from v10381_fixture.submit_requests r
 where r.actor_id=v_actor and r.request_id=p_request_id for update;
 if v_saved_hash is distinct from v_hash then
  raise exception 'Secure submission request replay conflicts with a different payload' using errcode='23505';
 end if;
 if v_application_id is not null then
  return jsonb_build_object('application_id',v_application_id,'replayed',true);
 end if;

 insert into v10381_fixture.applications(
  created_by,request_id,applicant_data,applicant_id_ciphertext,applicant_id_nonce,
  encryption_key_version,applicant_id_last4,tambon_id,fund_ids
 ) values(v_actor,p_request_id,p_applicant_data,v_ciphertext,v_nonce,
  v_encryption_version,v_last4,p_tambon_id,p_fund_ids) returning id into v_application_id;
 for v_item in select value from jsonb_array_elements(v_payload->'lookupTokens') loop
  insert into v10381_fixture.lookup_tokens(application_id,key_version,token_hex)
  values(v_application_id,v_item->>'keyVersion',v_item->>'tokenHex');
 end loop;
 update v10381_fixture.submit_requests set application_id=v_application_id
 where actor_id=v_actor and request_id=p_request_id;
 return jsonb_build_object('application_id',v_application_id,'replayed',false);
end;
$function$;

revoke all on schema v10382_fixture from public,anon,authenticated,service_role;
revoke all on all tables in schema v10382_fixture from public,anon,authenticated,service_role;
revoke all on function v10381_fixture.submit_secure(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
 from public,anon,service_role;
grant execute on function v10381_fixture.submit_secure(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;
do $$
begin
 if has_table_privilege('authenticated','v10382_fixture.profiles','select')
 or has_table_privilege('authenticated','v10382_fixture.funds','select') then
  raise exception 'Authenticated unexpectedly has direct access to authorization tables';
 end if;
 if not has_function_privilege('authenticated',
 'v10381_fixture.submit_secure(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
  raise exception 'Authenticated cannot execute secure submit wrapper';
 end if;
end $$;
commit;

create temporary table v10382_fixture_signed_input(canonical_payload text,signature_hex text);
insert into v10382_fixture_signed_input values($payload${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$payload$,'fee5448c11b9bc1605d2cfd33f867f6069ca1eef63f6efaf268143256633f90a');
grant select on pg_temp.v10382_fixture_signed_input to authenticated;

update v10382_fixture.profiles set is_active=false where user_id='11111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Inactive profile: request unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

update v10382_fixture.profiles set is_active=true,app_role='treasurer' where user_id='11111111-1111-4111-8111-111111111111';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Treasurer role: request unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

update v10382_fixture.profiles set app_role='registrar' where user_id='11111111-1111-4111-8111-111111111111';
update v10382_fixture.profiles set tambon_id='44444444-4444-4444-8444-444444444444' where user_id='11111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,
   '33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Registrar assigned to another tambon unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

update v10382_fixture.profiles set tambon_id='33333333-3333-4333-8333-333333333333' where user_id='11111111-1111-4111-8111-111111111111';
update v10382_fixture.funds set is_active=false where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Inactive fund: request unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

update v10382_fixture.funds set is_active=true,accepts_applications=false where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Collection-only fund: request unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

update v10382_fixture.funds set accepts_applications=true,tambon_id='44444444-4444-4444-8444-444444444444' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Wrong-tambon fund: request unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

update v10382_fixture.funds set tambon_id='33333333-3333-4333-8333-333333333333' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
delete from v10382_fixture.funds where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 begin
  perform v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
   '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
   array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
   '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Unknown fund: request unexpectedly accepted' using errcode='XX000';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;

insert into v10382_fixture.funds(id,is_active,accepts_applications,is_central,tambon_id)
values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true,true,false,'33333333-3333-4333-8333-333333333333');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text; v_result jsonb;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 v_result:=v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
  '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
  array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
  '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
 if coalesce((v_result->>'replayed')::boolean,true) then
  raise exception 'Valid local-fund submission did not create a new application';
 end if;
end
$test$;
commit;

-- Central funds are allowed by explicit canonical is_central=true, not by name inference.
update v10382_fixture.funds set is_central=true,tambon_id=null where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text; v_result jsonb;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 v_result:=v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
  '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,'33333333-3333-4333-8333-333333333333'::uuid,
  array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
  '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
 if not coalesce((v_result->>'replayed')::boolean,false) then
  raise exception 'Central-fund replay did not return original application';
 end if;
end
$test$;
commit;

update v10382_fixture.profiles set app_role='admin' where user_id='11111111-1111-4111-8111-111111111111';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $test$
declare v_payload text; v_sig text; v_result jsonb;
begin
 select canonical_payload,signature_hex into v_payload,v_sig from pg_temp.v10382_fixture_signed_input;
 v_result:=v10381_fixture.submit_secure(v_payload,v_sig,'sign-v1',
  '11111111-1111-4111-8111-111111111111'::uuid,'22222222-2222-4222-8222-222222222222'::uuid,
  '33333333-3333-4333-8333-333333333333'::uuid,
  array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
  '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
 if not coalesce((v_result->>'replayed')::boolean,false) then
  raise exception 'Admin central-fund replay did not return original application';
 end if;
end
$test$;
commit;

do $assert$
declare v_app record; v_count integer;
begin
 select * into v_app from v10381_fixture.applications limit 1;
 if v_app is null then raise exception 'Authorized secure application was not persisted'; end if;
 if v_app.applicant_data ?| array['idc','national_id','nationalId','id_card','idCard'] then
  raise exception 'Plaintext identity field persisted';
 end if;
 select count(*) into v_count from v10381_fixture.lookup_tokens where application_id=v_app.id;
 if v_count<>1 then raise exception 'Expected one lookup token for authorized application'; end if;
 select count(*) into v_count from v10381_fixture.submit_requests where application_id=v_app.id;
 if v_count<>1 then raise exception 'Expected exactly one completed request ledger row'; end if;
end
$assert$;
