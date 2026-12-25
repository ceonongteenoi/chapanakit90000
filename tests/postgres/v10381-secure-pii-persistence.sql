-- V103.81 isolated PostgreSQL integration fixture. Disposable PostgreSQL only.
-- Synthetic signing key and payload; depends on the V103.73 verifier fixture.
begin;
create schema if not exists v10381_fixture;
create table v10381_fixture.applications (
 id uuid primary key default gen_random_uuid(), created_by uuid not null, request_id uuid not null,
 applicant_data jsonb not null check(jsonb_typeof(applicant_data)='object'),
 applicant_id_ciphertext bytea not null, applicant_id_nonce bytea not null check(octet_length(applicant_id_nonce)=12),
 encryption_key_version text not null, applicant_id_last4 text not null check(applicant_id_last4 ~ '^[0-9]{4}$'),
 tambon_id uuid not null, fund_ids uuid[] not null, created_at timestamptz not null default clock_timestamp(),
 unique(created_by,request_id)
);
create table v10381_fixture.lookup_tokens (
 application_id uuid not null references v10381_fixture.applications(id) on delete cascade,
 key_version text not null, token_hex text not null check(token_hex ~ '^[a-f0-9]{64}$'),
 primary key(application_id,key_version)
);
create table v10381_fixture.submit_requests (
 actor_id uuid not null, request_id uuid not null, payload_hash text not null check(payload_hash ~ '^[a-f0-9]{64}$'),
 application_id uuid references v10381_fixture.applications(id), primary key(actor_id,request_id)
);
create or replace function v10381_fixture.submit_secure(
 p_canonical_payload text,p_signature_hex text,p_signing_key_version text,
 p_actor_id uuid,p_request_id uuid,p_tambon_id uuid,p_fund_ids uuid[],
 p_applicant_data jsonb,p_test_now_seconds bigint
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 v_actor uuid:=auth.uid(); v_payload jsonb; v_hash text; v_saved_hash text;
 v_application_id uuid; v_ciphertext bytea; v_nonce bytea;
 v_encryption_version text; v_last4 text; v_item jsonb;
begin
 if v_actor is null or p_actor_id is distinct from v_actor then
  raise exception 'Authenticated actor mismatch' using errcode='42501';
 end if;
 if not private.v10373_verify_submission_envelope(
  p_canonical_payload,p_signature_hex,p_signing_key_version,v_actor,
  p_request_id,p_tambon_id,p_fund_ids,p_applicant_data,p_test_now_seconds
 ) then
  raise exception 'Signed secure submission envelope is invalid' using errcode='42501';
 end if;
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
revoke all on schema v10381_fixture from public,anon,authenticated,service_role;
revoke all on all tables in schema v10381_fixture from public,anon,authenticated,service_role;
revoke all on function v10381_fixture.submit_secure(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
 from public,anon,service_role;
grant usage on schema v10381_fixture to authenticated;
grant execute on function v10381_fixture.submit_secure(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;
do $$
begin
 if has_table_privilege('authenticated','v10381_fixture.applications','select')
 or has_table_privilege('authenticated','v10381_fixture.lookup_tokens','select')
 or has_table_privilege('authenticated','v10381_fixture.submit_requests','select') then
  raise exception 'Authenticated role unexpectedly has direct access to secure PII persistence tables';
 end if;
 if has_function_privilege('authenticated',
 'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
  raise exception 'Authenticated role unexpectedly has direct verifier execution';
 end if;
end $$;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select v10381_fixture.submit_secure($payload${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$payload$,
'fee5448c11b9bc1605d2cfd33f867f6069ca1eef63f6efaf268143256633f90a8','sign-v1',
'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
'33333333-3333-4333-8333-333333333333',array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
'{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
select v10381_fixture.submit_secure($payload${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$payload$,
'fee5448c11b9bc1605d2cfd33f867f6069ca1eef63f6efaf268143256633f90a8','sign-v1',
'11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
'33333333-3333-4333-8333-333333333333',array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
'{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
do $test$
begin
 begin
  perform v10381_fixture.submit_secure($payload${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Different","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$payload$,
  'e7446e7641e2e411a6363e732d86594be6a7d81f302d65262c55940097e5775b','sign-v1',
  '11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
  '{"consent":true,"first":"Synthetic","last":"Different","readAck":true}'::jsonb,1800000000);
  raise exception 'Conflicting replay was unexpectedly accepted';
 exception when unique_violation then null;
 end;
 begin
  perform v10381_fixture.submit_secure($payload${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$payload$,
  'reaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','sign-v1',
  '11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
  '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Invalid signature was unexpectedly accepted';
 exception when insufficient_privilege then null;
 end;
 begin
  perform v10381_fixture.submit_secure($payload${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"c3ludGhldGljLWNpcGhlcnRleHQtYW5kLXRhZw==","encryptionKeyVersion":"enc-v1","last4":"0000","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$payload$,
  'fee5448c11b9bc1605d2cfd33f867f6069ca1eef63f6efaf268143256633f90a8','sign-v1',
  '99999999-9999-4999-8999-999999999999','22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
  '{"consent":true,"first":"Synthetic","last":"Applicant","readAck":true}'::jsonb,1800000000);
  raise exception 'Actor substitution was unexpectedly accepted';
 exception when insufficient_privilege then null;
 end;
end
$test$;
commit;
do $assert$
declare v_count integer; v_app record; v_request_count integer;
begin
 select count(*) into v_count from v10381_fixture.applications;
 if v_count<>1 then raise exception 'Expected exactly one encrypted application row'; end if;
 select * into v_app from v10381_fixture.applications limit 1;
 if v_app.applicant_data ?| array['idc','national_id','nationalId','id_card','idCard'] then
  raise exception 'Plaintext identity field persisted in applicant_data';
 end if;
 if octet_length(v_app.applicant_id_ciphertext)<16 or octet_length(v_app.applicant_id_nonce)<>12
 or v_app.applicant_id_last4<>'0000' then
  raise exception 'Encrypted applicant PII columns were not persisted correctly';
 end if;
 select count(*) into v_count from v10381_fixture.lookup_tokens;
 if v_count<>1 then raise exception 'Expected one versioned HMAC lookup token'; end if;
 select count(*) into v_request_count from v10381_fixture.submit_requests where application_id=v_app.id;
 if v_request_count<>1 then raise exception 'Expected one completed idempotency record'; end if;
end
$assert$;
