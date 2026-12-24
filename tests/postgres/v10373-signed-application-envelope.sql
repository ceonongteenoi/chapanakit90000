-- V103.73 isolated verifier prototype. Disposable PostgreSQL only; never apply to Supabase.
-- Uses a synthetic local key table as a Vault stand-in. No production secrets are used.
begin;

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
create schema if not exists v10373_fixture;
grant usage on schema v10373_fixture to authenticated;

create table v10373_fixture.signing_keys (
  key_version text primary key,
  secret bytea not null check (octet_length(secret) = 32)
);
insert into v10373_fixture.signing_keys(key_version, secret)
values ('sign-v1', decode(repeat('5a', 32), 'hex'));

create or replace function private.v10373_constant_time_equal(a bytea, b bytea)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_diff integer := 0;
  v_i integer;
begin
  if a is null or b is null or octet_length(a) <> octet_length(b) then
    return false;
  end if;
  for v_i in 0..octet_length(a)-1 loop
    v_diff := v_diff | (get_byte(a, v_i) # get_byte(b, v_i));
  end loop;
  return v_diff = 0;
end;
$function$;

create or replace function private.v10373_verify_submission_envelope(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_key bytea;
  v_expected bytea;
  v_supplied bytea;
  v_payload jsonb;
  v_funds uuid[];
  v_now bigint := p_test_now_seconds;
  v_issued bigint;
  v_expires bigint;
  v_token_count integer;
  v_token_version_count integer;
begin
  if p_canonical_payload is null or octet_length(p_canonical_payload) > 131072
     or p_signature_hex is null or p_signature_hex !~ '^[a-f0-9]{64}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' is distinct from 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' is distinct from p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') is distinct from 'array'
     or jsonb_typeof(v_payload->'applicantPii') is distinct from 'object'
     or jsonb_typeof(v_payload->'lookupTokens') is distinct from 'array'
     or p_applicant_data ?| array['idc','national_id','nationalId','id_card','idCard'] then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;

  if coalesce(v_payload->'applicantPii'->>'ciphertextBase64','') !~ '^[A-Za-z0-9+/]+={0,2}  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued is null or v_expires is null then
    return false;
  end if;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or length(v_payload->'applicantPii'->>'ciphertextBase64') < 24
     or coalesce(v_payload->'applicantPii'->>'nonceBase64','') !~ '^[A-Za-z0-9+/]{16}  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or coalesce(v_payload->'applicantPii'->>'encryptionKeyVersion','') !~ '^[A-Za-z0-9_-]{1,24}  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or coalesce(v_payload->'applicantPii'->>'last4','') !~ '^[0-9]{4}  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;
 then
    return false;
  end if;

  select count(*), count(distinct item.value->>'keyVersion')
    into v_token_count, v_token_version_count
  from jsonb_array_elements(v_payload->'lookupTokens') as item(value);
  if v_token_count < 1 or v_token_count > 5 or v_token_count <> v_token_version_count then
    return false;
  end if;
  if exists (
    select 1
    from jsonb_array_elements(v_payload->'lookupTokens') as item(value)
    where jsonb_typeof(item.value) is distinct from 'object'
       or coalesce(item.value->>'keyVersion','') !~ '^[A-Za-z0-9_-]{1,24}  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

       or coalesce(item.value->>'tokenHex','') !~ '^[a-f0-9]{64}  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

  ) then
    return false;
  end if;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_signing_key_version is null or p_signing_key_version !~ '^[A-Za-z0-9_-]{1,24}
     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;

     or p_actor_id is null or p_request_id is null or p_tambon_id is null
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or p_applicant_data is null or jsonb_typeof(p_applicant_data) <> 'object'
     or p_test_now_seconds is null then
    return false;
  end if;

  select k.secret into v_key
  from v10373_fixture.signing_keys k
  where k.key_version = p_signing_key_version;
  if v_key is null then return false; end if;

  begin
    v_payload := p_canonical_payload::jsonb;
  exception when others then
    return false;
  end;

  if v_payload->>'protocol' <> 'chapanakit.application-submit.v1'
     or v_payload->>'signingKeyVersion' <> p_signing_key_version
     or (v_payload->>'actorId')::uuid is distinct from p_actor_id
     or (v_payload->>'requestId')::uuid is distinct from p_request_id
     or (v_payload->>'tambonId')::uuid is distinct from p_tambon_id
     or v_payload->'applicantData' is distinct from p_applicant_data
     or jsonb_typeof(v_payload->'fundIds') <> 'array'
     or jsonb_typeof(v_payload->'applicantPii') <> 'object'
     or jsonb_typeof(v_payload->'lookupTokens') <> 'array' then
    return false;
  end if;

  begin
    v_issued := (v_payload->>'issuedAt')::bigint;
    v_expires := (v_payload->>'expiresAt')::bigint;
  exception when others then
    return false;
  end;
  if v_issued > v_now + 30 or v_expires < v_now or
     v_expires <= v_issued or v_expires - v_issued > 300 then
    return false;
  end if;

  select array_agg(x.fund_id order by x.fund_id)
    into v_funds
  from (
    select value::uuid as fund_id
    from jsonb_array_elements_text(v_payload->'fundIds')
  ) x;
  if v_funds is distinct from (
    select array_agg(fund_id order by fund_id) from unnest(p_fund_ids) as f(fund_id)
  ) then
    return false;
  end if;
  if cardinality(v_funds) <> (select count(distinct x) from unnest(v_funds) as u(x)) then
    return false;
  end if;

  v_expected := extensions.hmac(
    convert_to('chapanakit:application-submit:signature:v1:' || p_canonical_payload, 'UTF8'),
    v_key,
    'sha256'
  );
  v_supplied := decode(p_signature_hex, 'hex');
  return private.v10373_constant_time_equal(v_expected, v_supplied);
exception when others then
  return false;
end;
$function$;

-- Mirror the intended boundary: an authenticated entry point runs as postgres,
-- verifies the signed envelope, and never exposes the signing key or verifier.
create or replace function v10373_fixture.submit_gate(
  p_canonical_payload text,
  p_signature_hex text,
  p_signing_key_version text,
  p_actor_id uuid,
  p_request_id uuid,
  p_tambon_id uuid,
  p_fund_ids uuid[],
  p_applicant_data jsonb,
  p_test_now_seconds bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_actor_id is distinct from auth.uid() then
    raise exception 'Signed actor does not match authenticated actor' using errcode = '42501';
  end if;
  if not private.v10373_verify_submission_envelope(
    p_canonical_payload, p_signature_hex, p_signing_key_version,
    auth.uid(), p_request_id, p_tambon_id, p_fund_ids, p_applicant_data, p_test_now_seconds
  ) then
    raise exception 'Invalid or expired signed application envelope' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on v10373_fixture.signing_keys from public, anon, authenticated, service_role;
revoke all on function private.v10373_constant_time_equal(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
revoke all on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)
  from public, anon, authenticated, service_role;
grant execute on function v10373_fixture.submit_gate(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint) to authenticated;

-- The verifier and key table are not directly callable/readable by API roles.
do $assert$
begin
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly has signing-key table access';
  end if;
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly has verifier execution';
  end if;
end;
$assert$;

commit;
