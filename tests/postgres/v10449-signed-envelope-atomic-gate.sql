-- V104.49 signed-envelope gate fixture. Disposable PostgreSQL only; not a migration.
create schema v10449_fixture;
create schema v10449_private;

do $roles$
begin
  if not exists(select 1 from pg_roles where rolname='authenticated') then
    execute 'create role authenticated nologin';
  end if;
  if not exists(select 1 from pg_roles where rolname='v10449_executor') then
    execute 'create role v10449_executor nologin';
  end if;
end
$roles$;

create table v10449_fixture.signing_keys (
  key_version text primary key,
  secret bytea not null check(octet_length(secret)=32)
);
insert into v10449_fixture.signing_keys values('sign-test-v1',decode(repeat('5a',32),'hex'));

create function v10449_private.constant_time_equal(a bytea,b bytea)
returns boolean language plpgsql immutable set search_path = '' as $$
declare d integer:=0; i integer;
begin
  if a is null or b is null or octet_length(a)<>octet_length(b) then return false; end if;
  for i in 0..octet_length(a)-1 loop
    d := d | (get_byte(a,i) # get_byte(b,i));
  end loop;
  return d=0;
end $$;


-- Recursively reject plaintext national-ID fields at any depth, including beneficiaries.
create function v10449_private.contains_plaintext_national_id(value jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare item record;
begin
  if jsonb_typeof(value) = 'array' then
    for item in select x from jsonb_array_elements(value) as t(x) loop
      if v10449_private.contains_plaintext_national_id(item.x) then return true; end if;
    end loop;
  elsif jsonb_typeof(value) = 'object' then
    if value ?| array['idc','national_id','nationalId','id_card','idCard'] then return true; end if;
    for item in select v from jsonb_each(value) as t(k,v) loop
      if v10449_private.contains_plaintext_national_id(item.v) then return true; end if;
    end loop;
  end if;
  return false;
end $$;

-- Canonical JSON serializer for the restricted signed-envelope JSON model.
-- Object keys use deterministic C ordering; numeric values must be safe integers.
create function v10449_private.canonical_jsonb(value jsonb, depth integer default 0)
returns text language plpgsql immutable set search_path = '' as $canonical$
declare kind text; result text; n numeric; item record;
begin
  if depth > 32 then raise exception 'canonical JSON nesting exceeds limit'; end if;
  kind:=jsonb_typeof(value);
  if kind='null' then return 'null'; end if;
  if kind='boolean' then return value::text; end if;
  if kind='string' then return to_json(value #>> '{}')::text; end if;
  if kind='number' then
    n:=(value::text)::numeric;
    if n<>trunc(n) or abs(n)>9007199254740991 then
      raise exception 'canonical JSON numbers must be safe integers';
    end if;
    return n::bigint::text;
  end if;
  if kind='array' then
    select '['||coalesce(string_agg(v10449_private.canonical_jsonb(x,depth+1),',' order by ord),'')||']'
      into result
      from jsonb_array_elements(value) with ordinality as a(x,ord);
    return result;
  end if;
  if kind='object' then
    select '{'||coalesce(string_agg(to_json(k)::text||':'||
      v10449_private.canonical_jsonb(v,depth+1),',' order by k collate "C"),'')||'}'
      into result
      from jsonb_each(value) as o(k,v);
    return result;
  end if;
  raise exception 'unsupported canonical JSON value';
end $canonical$;

-- Prove the C-collation ordering used by SQL for BMP and supplementary keys.
do $canonical_order$
declare j jsonb; actual text; expected text;
begin
  j:=jsonb_build_object(chr(65536),2,chr(57344),1);
  actual:=v10449_private.canonical_jsonb(j);
  expected:='{'||to_json(chr(57344))::text||':1,'||to_json(chr(65536))::text||':2}';
  if actual is distinct from expected then
    raise exception 'canonical JSON Unicode key ordering mismatch';
  end if;
end $canonical_order$;

-- Match JavaScript JSON.stringify escaping for quotes, slashes, backslashes and controls.
do $canonical_strings$
declare actual text; expected text;
begin
  actual:=v10449_private.canonical_jsonb(
    jsonb_build_object('value', E'quote" slash/ backslash\\ newline\n tab\t ctrl\x01')
  );
  expected:='{"value":"quote\" slash/ backslash\\ newline\n tab\t ctrl\u0001"}';
  if actual is distinct from expected then
    raise exception 'canonical JSON string escaping mismatch: %', actual;
  end if;
end $canonical_strings$;
-- Match JavaScript safe-integer normalization, including negative zero and exponent notation.
do $canonical_numbers$
declare actual text; expected text;
begin
  actual:=v10449_private.canonical_jsonb(jsonb_build_object(
    'max', '9007199254740991'::jsonb,
    'negativeZero', '-0'::jsonb,
    'positiveExponent', '1e3'::jsonb
  ));
  expected:='{"max":9007199254740991,"negativeZero":0,"positiveExponent":1000}';
  if actual is distinct from expected then
    raise exception 'canonical JSON number normalization mismatch: %', actual;
  end if;
end $canonical_numbers$;

create function v10449_fixture.verify_envelope(
  p_payload text,p_signature_hex text,p_key_version text,p_actor uuid,p_now bigint
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  k bytea; expected bytea; supplied bytea; j jsonb;
  issued bigint; expires bigint; fund_count integer; distinct_funds integer;
  token_count integer; distinct_versions integer;
begin
  if p_payload is null or octet_length(p_payload)>131072
     or p_signature_hex is null or p_signature_hex !~ '^[a-f0-9]{64}$'
     or p_key_version is null or p_key_version !~ '^[A-Za-z0-9_-]{1,24}$'
     or p_actor is null or p_now is null then return false; end if;

  select secret into k from v10449_fixture.signing_keys where key_version=p_key_version;
  if k is null then return false; end if;
  begin j:=p_payload::jsonb; exception when others then return false; end;
  begin
    if v10449_private.canonical_jsonb(j) is distinct from p_payload then return false; end if;
  exception when others then return false; end;

  if j->>'protocol' is distinct from 'chapanakit.application-submit.v1'
     or j->>'signingKeyVersion' is distinct from p_key_version
     or (j->>'actorId')::uuid is distinct from p_actor
     or (j->>'requestId') is null
     or (j->>'tambonId') is null
     or jsonb_typeof(j->'applicantData') is distinct from 'object'
     or v10449_private.contains_plaintext_national_id(j->'applicantData')
     or jsonb_typeof(j->'applicantPii') is distinct from 'object'
     or jsonb_typeof(j->'fundIds') is distinct from 'array'
     or jsonb_typeof(j->'lookupTokens') is distinct from 'array' then return false; end if;

  begin
    perform (j->>'requestId')::uuid;
    perform (j->>'tambonId')::uuid;
    issued:=(j->>'issuedAt')::bigint;
    expires:=(j->>'expiresAt')::bigint;
  exception when others then return false; end;
  if issued is null or expires is null or issued>p_now+30 or expires<p_now
     or expires<=issued or expires-issued>300 then return false; end if;

  if coalesce(j->'applicantPii'->>'ciphertextBase64','') !~ '^[A-Za-z0-9+/]+={0,2}$'
     or length(coalesce(j->'applicantPii'->>'ciphertextBase64',''))<24
     or coalesce(j->'applicantPii'->>'nonceBase64','') !~ '^[A-Za-z0-9+/]{16}$'
     or coalesce(j->'applicantPii'->>'encryptionKeyVersion','') !~ '^[A-Za-z0-9_-]{1,24}$'
     or coalesce(j->'applicantPii'->>'last4','') !~ '^[0-9]{4}$' then return false; end if;

  select count(*),count(distinct value::uuid) into fund_count,distinct_funds
  from jsonb_array_elements_text(j->'fundIds');
  if fund_count<1 or fund_count>10 or fund_count<>distinct_funds then return false; end if;

  select count(*),count(distinct value->>'keyVersion') into token_count,distinct_versions
  from jsonb_array_elements(j->'lookupTokens');
  if token_count<1 or token_count>5 or token_count<>distinct_versions then return false; end if;
  if exists(select 1 from jsonb_array_elements(j->'lookupTokens') x(value)
    where coalesce(value->>'keyVersion','') !~ '^[A-Za-z0-9_-]{1,24}$'
       or coalesce(value->>'tokenHex','') !~ '^[a-f0-9]{64}$') then return false; end if;

  expected:=public.hmac(convert_to(
    'chapanakit:application-submit:signature:v1:'||p_payload,'UTF8'),k,'sha256');
  supplied:=decode(p_signature_hex,'hex');
  return v10449_private.constant_time_equal(expected,supplied);
exception when others then return false;
end $$;

create function v10449_fixture.submit_signed(
  p_payload text,p_signature_hex text,p_key_version text,p_test_now_seconds bigint
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); j jsonb; pii jsonb; token jsonb; funds uuid[];
begin
  if actor is null then raise exception 'authenticated actor required' using errcode='42501'; end if;
  if not v10449_fixture.verify_envelope(p_payload,p_signature_hex,p_key_version,actor,p_test_now_seconds) then
    raise exception 'invalid signed application envelope' using errcode='42501';
  end if;
  j:=p_payload::jsonb;
  pii:=j->'applicantPii';
  token:=j->'lookupTokens'->0;
  select array_agg(value::uuid order by value::uuid) into funds
  from jsonb_array_elements_text(j->'fundIds');
  return v10448_fixture.submit(
    (j->>'requestId')::uuid,j->'applicantData',token->>'tokenHex',funds,
    pii->>'ciphertextBase64',pii->>'nonceBase64',pii->>'encryptionKeyVersion',pii->>'last4',
    token->>'keyVersion',token->>'tokenHex',false
  );
end $$;

-- A narrowly scoped non-login executor models the wrapper owner in this fixture.
grant usage on schema auth,v10448_fixture,v10449_fixture,v10449_private,public to v10449_executor;
grant execute on function auth.uid() to v10449_executor;
grant execute on function v10449_private.constant_time_equal(bytea,bytea) to v10449_executor;
grant execute on function v10449_private.contains_plaintext_national_id(jsonb) to v10449_executor;
grant execute on function v10449_private.canonical_jsonb(jsonb,integer) to v10449_executor;
grant execute on function v10449_fixture.verify_envelope(text,text,text,uuid,bigint) to v10449_executor;
grant select on v10449_fixture.signing_keys to v10449_executor;
grant select,insert on all tables in schema v10448_fixture to v10449_executor;
grant usage,select on all sequences in schema v10448_fixture to v10449_executor;
grant execute on function v10448_fixture.submit(uuid,jsonb,text,uuid[],text,text,text,text,text,text,boolean) to v10449_executor;
grant execute on function public.digest(bytea,text) to v10449_executor;
grant execute on function public.hmac(bytea,bytea,text) to v10449_executor;
grant create on schema v10449_fixture to v10449_executor;
alter function v10449_fixture.submit_signed(text,text,text,bigint) owner to v10449_executor;
revoke create on schema v10449_fixture from v10449_executor;

revoke all on v10449_fixture.signing_keys from public,authenticated;
revoke all on function v10449_private.constant_time_equal(bytea,bytea) from public,authenticated;
revoke all on function v10449_private.contains_plaintext_national_id(jsonb) from public,authenticated;
revoke all on function v10449_private.canonical_jsonb(jsonb,integer) from public,authenticated;
revoke all on function v10449_fixture.verify_envelope(text,text,text,uuid,bigint) from public,authenticated;
revoke all on function v10448_fixture.submit(uuid,jsonb,text,uuid[],text,text,text,text,text,text,boolean) from public,authenticated;
revoke all on function v10449_fixture.submit_signed(text,text,text,bigint) from public;
grant usage on schema v10449_fixture to authenticated;
grant execute on function v10449_fixture.submit_signed(text,text,text,bigint) to authenticated;

create table v10449_fixture.test_vector(payload text not null,signature_hex text not null);
grant select on v10449_fixture.test_vector to authenticated;

do $vector$
declare
  p constant text := '{"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"first":"Signed","last":"Applicant"},"applicantPii":{"ciphertextBase64":"AAECAwQFBgcICQoLDA0ODw==","encryptionKeyVersion":"enc-test-v1","last4":"1568","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1800000120,"fundIds":["dddddddd-dddd-4ddd-8ddd-dddddddddddd"],"issuedAt":1800000000,"lookupTokens":[{"keyVersion":"lookup-test-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"88888888-8888-4888-8888-888888888888","signingKeyVersion":"sign-test-v1","tambonId":"33333333-3333-4333-8333-333333333333"}';
  k bytea; s text;
begin
  select secret into k from v10449_fixture.signing_keys where key_version='sign-test-v1';
  s:=encode(public.hmac(convert_to('chapanakit:application-submit:signature:v1:'||p,'UTF8'),k,'sha256'),'hex');
  insert into v10449_fixture.test_vector values(p,s);
end $vector$;

-- Effective privilege assertions: only the signed wrapper is callable by API role.
do $acl$
begin
  if has_table_privilege('authenticated','v10449_fixture.signing_keys','select') then
    raise exception 'authenticated can read signing keys';
  end if;
  if has_function_privilege('authenticated','v10449_fixture.verify_envelope(text,text,text,uuid,bigint)','execute') then
    raise exception 'authenticated can execute private verifier';
  end if;
  if has_function_privilege('authenticated','v10448_fixture.submit(uuid,jsonb,text,uuid[],text,text,text,text,text,text,boolean)','execute') then
    raise exception 'authenticated can bypass signed wrapper';
  end if;
  if not has_function_privilege('authenticated','v10449_fixture.submit_signed(text,text,text,bigint)','execute') then
    raise exception 'authenticated cannot execute signed wrapper';
  end if;
end $acl$;

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select v10449_fixture.submit_signed(payload,signature_hex,'sign-test-v1',1800000000)
from v10449_fixture.test_vector;
select v10449_fixture.submit_signed(payload,signature_hex,'sign-test-v1',1800000000)
from v10449_fixture.test_vector;

do $negative$
declare p text; s text;
begin
  select payload,signature_hex into p,s from v10449_fixture.test_vector;
  -- A valid signature over non-canonical JSON must be rejected before persistence.
  p:=replace(p,',"applicantPii"',', "applicantPii"');
  s:=encode(public.hmac(convert_to('chapanakit:application-submit:signature:v1:'||p,'UTF8'),
    decode(repeat('5a',32),'hex'),'sha256'),'hex');
  begin
    perform v10449_fixture.submit_signed(p,s,'sign-test-v1',1800000000);
    raise exception 'non-canonical signed payload accepted';
  exception when insufficient_privilege then null; end;

  select payload,signature_hex into p,s from v10449_fixture.test_vector;
  -- A validly signed payload must still be rejected when plaintext ID appears nested.
  p:=replace(p,'"applicantData":{"first":"Signed","last":"Applicant"}',
    '"applicantData":{"first":"Signed","beneficiaries":[{"idc":"synthetic-plaintext"}],"last":"Applicant"}');
  s:=encode(public.hmac(convert_to('chapanakit:application-submit:signature:v1:'||p,'UTF8'),
    decode(repeat('5a',32),'hex'),'sha256'),'hex');
  begin
    perform v10449_fixture.submit_signed(p,s,'sign-test-v1',1800000000);
    raise exception 'nested plaintext national ID accepted';
  exception when insufficient_privilege then null; end;

  select payload,signature_hex into p,s from v10449_fixture.test_vector;
  begin
    perform v10449_fixture.submit_signed(replace(p,'"Signed"','"Tampered"'),s,'sign-test-v1',1800000000);
    raise exception 'tampered payload accepted';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',false);
  begin
    perform v10449_fixture.submit_signed(p,s,'sign-test-v1',1800000000);
    raise exception 'actor substitution accepted';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
  begin
    perform v10449_fixture.submit_signed(p,s,'sign-test-v1',1800000121);
    raise exception 'expired envelope accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform v10449_fixture.submit_signed(p,s,'missing-key-v1',1800000000);
    raise exception 'unknown signing key accepted';
  exception when insufficient_privilege then null; end;

  begin
    perform v10448_fixture.submit(
      '99999999-9999-4999-8999-999999999999','{}'::jsonb,repeat('a',64),
      array['dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568',
      'lookup-test-v1',repeat('a',64),false
    );
    raise exception 'direct low-level submit bypass accepted';
  exception when insufficient_privilege then null; end;
end $negative$;
reset role;

do $counts$
declare n integer;
begin
  select count(*) into n from v10448_fixture.applications
    where request_id='88888888-8888-4888-8888-888888888888';
  if n<>1 then raise exception 'signed submit did not persist exactly one application'; end if;
  select count(*) into n from v10448_fixture.audit_events;
  if n<>3 then raise exception 'signed submit did not append exactly one audit event'; end if;
end $counts$;
