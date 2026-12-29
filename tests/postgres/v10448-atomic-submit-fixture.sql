-- Disposable PostgreSQL fixture only. Never apply to Supabase or Production.
create extension if not exists pgcrypto with schema public;
create schema auth;
create schema v10448_fixture;

create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table v10448_fixture.applications (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  request_id uuid not null,
  identity_token text not null,
  status text not null,
  applicant_data jsonb not null check (
    jsonb_typeof(applicant_data) = 'object'
    and not (applicant_data ?| array['idc','national_id','nationalId','id_card','idCard'])
  ),
  unique(actor_id, request_id)
);
create table v10448_fixture.application_funds (
  application_id uuid references v10448_fixture.applications(id) on delete cascade,
  fund_id uuid not null,
  primary key(application_id, fund_id)
);
create table v10448_fixture.applicant_pii (
  application_id uuid primary key references v10448_fixture.applications(id) on delete cascade,
  ciphertext_base64 text not null, nonce_base64 text not null,
  encryption_key_version text not null, last4 text not null
);
create table v10448_fixture.lookup_tokens (
  application_id uuid references v10448_fixture.applications(id) on delete cascade,
  key_version text not null, token_hex text not null,
  primary key(application_id, key_version)
);
create table v10448_fixture.audit_events (
  id bigint generated always as identity primary key,
  application_id uuid references v10448_fixture.applications(id) on delete cascade,
  actor_id uuid not null, event_type text not null
);
create table v10448_fixture.idempotency_results (
  actor_id uuid not null, request_id uuid not null,
  payload_hash text not null, result jsonb not null,
  primary key(actor_id, request_id)
);

create function v10448_fixture.audit_guard() returns trigger language plpgsql as $$
begin
  if current_setting('v10448.fail_audit', true) = 'on' then
    raise exception 'synthetic audit failure';
  end if;
  return new;
end $$;
create trigger audit_guard before insert on v10448_fixture.audit_events
for each row execute function v10448_fixture.audit_guard();

create function v10448_fixture.submit(
  p_request uuid, p_data jsonb, p_identity_token text, p_funds uuid[],
  p_cipher text, p_nonce text, p_enc_version text, p_last4 text,
  p_lookup_version text, p_lookup_token text, p_fail_audit boolean default false
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_prior v10448_fixture.idempotency_results%rowtype;
  v_app uuid;
  v_result jsonb;
  v_warning boolean;
  v_fund uuid;
begin
  if v_actor is null then raise exception 'actor required' using errcode='42501'; end if;
  if p_request is null or p_data is null or jsonb_typeof(p_data) <> 'object'
     or p_data ?| array['idc','national_id','nationalId','id_card','idCard']
     or p_identity_token is null or p_identity_token !~ '^[a-f0-9]{64}$'
     or p_funds is null or cardinality(p_funds) not between 1 and 10
     or cardinality(p_funds) <> (select count(distinct x) from unnest(p_funds) u(x))
     or p_cipher is null or p_nonce is null or p_enc_version is null
     or p_last4 is null or p_last4 !~ '^[0-9]{4}
    raise exception 'invalid fixture payload' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_request::text, 10448));
  v_hash := encode(public.digest(convert_to(
    p_data::text || p_identity_token || array_to_string(p_funds, ',') ||
    p_cipher || p_nonce || p_enc_version || p_last4 || p_lookup_version || p_lookup_token, 'UTF8'
  ), 'sha256'), 'hex');

  select * into v_prior from v10448_fixture.idempotency_results
  where actor_id=v_actor and request_id=p_request;
  if found then
    if v_prior.payload_hash <> v_hash then
      raise exception 'idempotency conflict' using errcode='23505';
    end if;
    return v_prior.result;
  end if;

  for v_fund in select x from unnest(p_funds) u(x) order by x loop
    perform pg_advisory_xact_lock(hashtextextended(p_identity_token || ':' || v_fund::text, 20448));
  end loop;
  perform pg_sleep(0.25);

  if exists (
    select 1 from v10448_fixture.applications a
    join v10448_fixture.application_funds f on f.application_id=a.id
    where a.identity_token=p_identity_token and f.fund_id=any(p_funds)
      and a.status in ('submitted','under_review','approved')
  ) then
    raise exception 'same-fund duplicate' using errcode='23505';
  end if;

  select exists(select 1 from v10448_fixture.applications
    where identity_token=p_identity_token and status in ('submitted','under_review','approved'))
    into v_warning;

  perform set_config('v10448.fail_audit', case when p_fail_audit then 'on' else 'off' end, true);
  insert into v10448_fixture.applications(actor_id,request_id,identity_token,status,applicant_data)
  values(v_actor,p_request,p_identity_token,'submitted',p_data) returning id into v_app;
  insert into v10448_fixture.application_funds select v_app,x from unnest(p_funds) u(x);
  insert into v10448_fixture.applicant_pii values(v_app,p_cipher,p_nonce,p_enc_version,p_last4);
  insert into v10448_fixture.lookup_tokens values(v_app,p_lookup_version,p_lookup_token);
  insert into v10448_fixture.audit_events(application_id,actor_id,event_type)
    values(v_app,v_actor,'application_submitted');

  v_result := jsonb_build_object('application_id',v_app,'status','submitted','cross_fund_warning',v_warning);
  insert into v10448_fixture.idempotency_results values(v_actor,p_request,v_hash,v_result);
  return v_result;
end $$;

do $$
declare
  a constant uuid := '11111111-1111-4111-8111-111111111111';
  f1 constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  f2 constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  req constant uuid := '22222222-2222-4222-8222-222222222222';
  data constant jsonb := '{"first":"Synthetic","last":"Applicant"}'::jsonb;
  r jsonb; n integer;
begin
  perform set_config('request.jwt.claim.sub',a::text,true);
  r := v10448_fixture.submit(req,data,repeat('a',64),array[f1],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64));
  if r->>'cross_fund_warning' <> 'false' then raise exception 'unexpected initial warning'; end if;

  if v10448_fixture.submit(req,data,repeat('a',64),array[f1],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64)) <> r
  then raise exception 'idempotent replay mismatch'; end if;

  begin
    perform v10448_fixture.submit(req,data || '{"x":1}',repeat('a',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64));
    raise exception 'idempotency payload conflict was accepted';
  exception when unique_violation then null; end;

  begin
    perform v10448_fixture.submit('33333333-3333-4333-8333-333333333333',data,repeat('a',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('c',64));
    raise exception 'same-fund duplicate was accepted';
  exception when unique_violation then null; end;

  r := v10448_fixture.submit('44444444-4444-4444-8444-444444444444',data,repeat('a',64),array[f2],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('d',64));
  if r->>'cross_fund_warning' <> 'true' then raise exception 'cross-fund warning missing'; end if;

  begin
    perform v10448_fixture.submit('55555555-5555-4555-8555-555555555555',data,repeat('e',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('f',64),true);
    raise exception 'audit failure was not raised';
  exception when raise_exception then
    if sqlerrm <> 'synthetic audit failure' then raise; end if;
  end;

  select count(*) into n from v10448_fixture.applications
    where request_id='55555555-5555-4555-8555-555555555555';
  if n<>0 then raise exception 'application not rolled back'; end if;
  select count(*) into n from v10448_fixture.application_funds;
  if n<>2 then raise exception 'fund links not rolled back'; end if;
  select count(*) into n from v10448_fixture.applicant_pii;
  if n<>2 then raise exception 'PII rows not rolled back'; end if;
  select count(*) into n from v10448_fixture.lookup_tokens;
  if n<>2 then raise exception 'lookup token not rolled back'; end if;
  select count(*) into n from v10448_fixture.idempotency_results;
  if n<>2 then raise exception 'idempotency result not rolled back'; end if;
  select count(*) into n from v10448_fixture.audit_events;
  if n<>2 then raise exception 'unexpected audit count'; end if;
  if exists(select 1 from v10448_fixture.applications where applicant_data::text ~* '(national.?id|idc)')
    then raise exception 'plaintext identity field persisted'; end if;
end $$;
 or p_lookup_version is null
     or p_lookup_token is null or p_lookup_token !~ '^[a-f0-9]{64}
    raise exception 'invalid fixture payload' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_request::text, 10448));
  v_hash := encode(public.digest(convert_to(
    p_data::text || p_identity_token || array_to_string(p_funds, ',') ||
    p_cipher || p_nonce || p_enc_version || p_last4 || p_lookup_version || p_lookup_token, 'UTF8'
  ), 'sha256'), 'hex');

  select * into v_prior from v10448_fixture.idempotency_results
  where actor_id=v_actor and request_id=p_request;
  if found then
    if v_prior.payload_hash <> v_hash then
      raise exception 'idempotency conflict' using errcode='23505';
    end if;
    return v_prior.result;
  end if;

  for v_fund in select x from unnest(p_funds) u(x) order by x loop
    perform pg_advisory_xact_lock(hashtextextended(p_identity_token || ':' || v_fund::text, 20448));
  end loop;
  perform pg_sleep(0.25);

  if exists (
    select 1 from v10448_fixture.applications a
    join v10448_fixture.application_funds f on f.application_id=a.id
    where a.identity_token=p_identity_token and f.fund_id=any(p_funds)
      and a.status in ('submitted','under_review','approved')
  ) then
    raise exception 'same-fund duplicate' using errcode='23505';
  end if;

  select exists(select 1 from v10448_fixture.applications
    where identity_token=p_identity_token and status in ('submitted','under_review','approved'))
    into v_warning;

  perform set_config('v10448.fail_audit', case when p_fail_audit then 'on' else 'off' end, true);
  insert into v10448_fixture.applications(actor_id,request_id,identity_token,status,applicant_data)
  values(v_actor,p_request,p_identity_token,'submitted',p_data) returning id into v_app;
  insert into v10448_fixture.application_funds select v_app,x from unnest(p_funds) u(x);
  insert into v10448_fixture.applicant_pii values(v_app,p_cipher,p_nonce,p_enc_version,p_last4);
  insert into v10448_fixture.lookup_tokens values(v_app,p_lookup_version,p_lookup_token);
  insert into v10448_fixture.audit_events(application_id,actor_id,event_type)
    values(v_app,v_actor,'application_submitted');

  v_result := jsonb_build_object('application_id',v_app,'status','submitted','cross_fund_warning',v_warning);
  insert into v10448_fixture.idempotency_results values(v_actor,p_request,v_hash,v_result);
  return v_result;
end $$;

do $$
declare
  a constant uuid := '11111111-1111-4111-8111-111111111111';
  f1 constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  f2 constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  req constant uuid := '22222222-2222-4222-8222-222222222222';
  data constant jsonb := '{"first":"Synthetic","last":"Applicant"}'::jsonb;
  r jsonb; n integer;
begin
  perform set_config('request.jwt.claim.sub',a::text,true);
  r := v10448_fixture.submit(req,data,repeat('a',64),array[f1],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64));
  if r->>'cross_fund_warning' <> 'false' then raise exception 'unexpected initial warning'; end if;

  if v10448_fixture.submit(req,data,repeat('a',64),array[f1],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64)) <> r
  then raise exception 'idempotent replay mismatch'; end if;

  begin
    perform v10448_fixture.submit(req,data || '{"x":1}',repeat('a',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64));
    raise exception 'idempotency payload conflict was accepted';
  exception when unique_violation then null; end;

  begin
    perform v10448_fixture.submit('33333333-3333-4333-8333-333333333333',data,repeat('a',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('c',64));
    raise exception 'same-fund duplicate was accepted';
  exception when unique_violation then null; end;

  r := v10448_fixture.submit('44444444-4444-4444-8444-444444444444',data,repeat('a',64),array[f2],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('d',64));
  if r->>'cross_fund_warning' <> 'true' then raise exception 'cross-fund warning missing'; end if;

  begin
    perform v10448_fixture.submit('55555555-5555-4555-8555-555555555555',data,repeat('e',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('f',64),true);
    raise exception 'audit failure was not raised';
  exception when raise_exception then
    if sqlerrm <> 'synthetic audit failure' then raise; end if;
  end;

  select count(*) into n from v10448_fixture.applications
    where request_id='55555555-5555-4555-8555-555555555555';
  if n<>0 then raise exception 'application not rolled back'; end if;
  select count(*) into n from v10448_fixture.idempotency_results
    where request_id='55555555-5555-4555-8555-555555555555';
  if n<>0 then raise exception 'idempotency result not rolled back'; end if;
  select count(*) into n from v10448_fixture.audit_events;
  if n<>2 then raise exception 'unexpected audit count'; end if;
  if exists(select 1 from v10448_fixture.applications where applicant_data::text ~* '(national.?id|idc)')
    then raise exception 'plaintext identity field persisted'; end if;
end $$;
 then
    raise exception 'invalid fixture payload' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_request::text, 10448));
  v_hash := encode(public.digest(convert_to(
    p_data::text || p_identity_token || array_to_string(p_funds, ',') ||
    p_cipher || p_nonce || p_enc_version || p_last4 || p_lookup_version || p_lookup_token, 'UTF8'
  ), 'sha256'), 'hex');

  select * into v_prior from v10448_fixture.idempotency_results
  where actor_id=v_actor and request_id=p_request;
  if found then
    if v_prior.payload_hash <> v_hash then
      raise exception 'idempotency conflict' using errcode='23505';
    end if;
    return v_prior.result;
  end if;

  for v_fund in select x from unnest(p_funds) u(x) order by x loop
    perform pg_advisory_xact_lock(hashtextextended(p_identity_token || ':' || v_fund::text, 20448));
  end loop;
  perform pg_sleep(0.25);

  if exists (
    select 1 from v10448_fixture.applications a
    join v10448_fixture.application_funds f on f.application_id=a.id
    where a.identity_token=p_identity_token and f.fund_id=any(p_funds)
      and a.status in ('submitted','under_review','approved')
  ) then
    raise exception 'same-fund duplicate' using errcode='23505';
  end if;

  select exists(select 1 from v10448_fixture.applications
    where identity_token=p_identity_token and status in ('submitted','under_review','approved'))
    into v_warning;

  perform set_config('v10448.fail_audit', case when p_fail_audit then 'on' else 'off' end, true);
  insert into v10448_fixture.applications(actor_id,request_id,identity_token,status,applicant_data)
  values(v_actor,p_request,p_identity_token,'submitted',p_data) returning id into v_app;
  insert into v10448_fixture.application_funds select v_app,x from unnest(p_funds) u(x);
  insert into v10448_fixture.applicant_pii values(v_app,p_cipher,p_nonce,p_enc_version,p_last4);
  insert into v10448_fixture.lookup_tokens values(v_app,p_lookup_version,p_lookup_token);
  insert into v10448_fixture.audit_events(application_id,actor_id,event_type)
    values(v_app,v_actor,'application_submitted');

  v_result := jsonb_build_object('application_id',v_app,'status','submitted','cross_fund_warning',v_warning);
  insert into v10448_fixture.idempotency_results values(v_actor,p_request,v_hash,v_result);
  return v_result;
end $$;

do $$
declare
  a constant uuid := '11111111-1111-4111-8111-111111111111';
  f1 constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  f2 constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  req constant uuid := '22222222-2222-4222-8222-222222222222';
  data constant jsonb := '{"first":"Synthetic","last":"Applicant"}'::jsonb;
  r jsonb; n integer;
begin
  perform set_config('request.jwt.claim.sub',a::text,true);
  r := v10448_fixture.submit(req,data,repeat('a',64),array[f1],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64));
  if r->>'cross_fund_warning' <> 'false' then raise exception 'unexpected initial warning'; end if;

  if v10448_fixture.submit(req,data,repeat('a',64),array[f1],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64)) <> r
  then raise exception 'idempotent replay mismatch'; end if;

  begin
    perform v10448_fixture.submit(req,data || '{"x":1}',repeat('a',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('b',64));
    raise exception 'idempotency payload conflict was accepted';
  exception when unique_violation then null; end;

  begin
    perform v10448_fixture.submit('33333333-3333-4333-8333-333333333333',data,repeat('a',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('c',64));
    raise exception 'same-fund duplicate was accepted';
  exception when unique_violation then null; end;

  r := v10448_fixture.submit('44444444-4444-4444-8444-444444444444',data,repeat('a',64),array[f2],
    'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('d',64));
  if r->>'cross_fund_warning' <> 'true' then raise exception 'cross-fund warning missing'; end if;

  begin
    perform v10448_fixture.submit('55555555-5555-4555-8555-555555555555',data,repeat('e',64),array[f1],
      'AAECAwQFBgcICQoLDA0ODw==','AAECAwQFBgcICQoL','enc-test-v1','1568','lookup-test-v1',repeat('f',64),true);
    raise exception 'audit failure was not raised';
  exception when raise_exception then
    if sqlerrm <> 'synthetic audit failure' then raise; end if;
  end;

  select count(*) into n from v10448_fixture.applications
    where request_id='55555555-5555-4555-8555-555555555555';
  if n<>0 then raise exception 'application not rolled back'; end if;
  select count(*) into n from v10448_fixture.idempotency_results
    where request_id='55555555-5555-4555-8555-555555555555';
  if n<>0 then raise exception 'idempotency result not rolled back'; end if;
  select count(*) into n from v10448_fixture.audit_events;
  if n<>2 then raise exception 'unexpected audit count'; end if;
  if exists(select 1 from v10448_fixture.applications where applicant_data::text ~* '(national.?id|idc)')
    then raise exception 'plaintext identity field persisted'; end if;
end $$;
