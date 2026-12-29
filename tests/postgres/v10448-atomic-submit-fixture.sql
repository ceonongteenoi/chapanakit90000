-- V104.48 disposable PostgreSQL fixture ONLY. Never apply to Supabase or Production.
-- Models atomic application + fund + encrypted-PII + lookup + audit + idempotency persistence.
-- All values are synthetic. The identity token is a dummy HMAC-shaped lookup value.

create extension if not exists pgcrypto;
create schema if not exists auth;
create schema if not exists v10448_fixture;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create table v10448_fixture.applications (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  request_id uuid not null,
  identity_token text not null,
  status text not null check (status in ('submitted','under_review','approved','rejected','cancelled')),
  applicant_data jsonb not null check (jsonb_typeof(applicant_data) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  unique (actor_id, request_id),
  check (not (applicant_data ?| array['idc','national_id','nationalId','id_card','idCard']))
);

create table v10448_fixture.application_funds (
  application_id uuid not null references v10448_fixture.applications(id) on delete cascade,
  fund_id uuid not null,
  primary key (application_id, fund_id)
);

create table v10448_fixture.applicant_pii (
  application_id uuid primary key references v10448_fixture.applications(id) on delete cascade,
  ciphertext_base64 text not null,
  nonce_base64 text not null,
  encryption_key_version text not null,
  last4 text not null check (last4 ~ '^[0-9]{4}$')
);

create table v10448_fixture.lookup_tokens (
  application_id uuid not null references v10448_fixture.applications(id) on delete cascade,
  key_version text not null,
  token_hex text not null check (token_hex ~ '^[a-f0-9]{64}$'),
  primary key (application_id, key_version)
);

create table v10448_fixture.audit_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references v10448_fixture.applications(id) on delete cascade,
  actor_id uuid not null,
  event_type text not null,
  created_at timestamptz not null default clock_timestamp()
);

create table v10448_fixture.idempotency_results (
  actor_id uuid not null,
  request_id uuid not null,
  payload_hash text not null,
  result jsonb not null,
  primary key (actor_id, request_id)
);

create or replace function v10448_fixture.fail_audit_when_requested()
returns trigger
language plpgsql
as $$
begin
  if current_setting('v10448.force_audit_failure', true) = 'on' then
    raise exception 'synthetic audit sink failure' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger v10448_audit_failure
before insert on v10448_fixture.audit_events
for each row execute function v10448_fixture.fail_audit_when_requested();

create or replace function v10448_fixture.submit(
  p_request_id uuid,
  p_applicant_data jsonb,
  p_identity_token text,
  p_fund_ids uuid[],
  p_ciphertext_base64 text,
  p_nonce_base64 text,
  p_encryption_key_version text,
  p_last4 text,
  p_lookup_key_version text,
  p_lookup_token_hex text,
  p_force_audit_failure boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_hash text;
  v_prior v10448_fixture.idempotency_results%rowtype;
  v_app_id uuid;
  v_result jsonb;
  v_cross_fund_warning boolean := false;
  v_fund uuid;
begin
  if v_actor is null then
    raise exception 'authenticated actor required' using errcode = '42501';
  end if;
  if p_request_id is null or p_applicant_data is null
     or jsonb_typeof(p_applicant_data) is distinct from 'object'
     or p_applicant_data ?| array['idc','national_id','nationalId','id_card','idCard']
     or p_identity_token !~ '^[a-f0-9]{64}$'
     or p_fund_ids is null or cardinality(p_fund_ids) < 1 or cardinality(p_fund_ids) > 10
     or cardinality(p_fund_ids) <> (select count(distinct x) from unnest(p_fund_ids) as u(x))
     or p_ciphertext_base64 !~ '^[A-Za-z0-9+/]+={0,2}$'
     or p_nonce_base64 !~ '^[A-Za-z0-9+/]{16}$'
     or p_encryption_key_version !~ '^[A-Za-z0-9_-]{1,24}$'
     or p_last4 !~ '^[0-9]{4}$'
     or p_lookup_key_version !~ '^[A-Za-z0-9_-]{1,24}$'
     or p_lookup_token_hex !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid synthetic submit payload' using errcode = '22023';
  end if;

  -- Serialize retries for the same actor/request before checking the ledger.
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_request_id::text, 10448));
  v_hash := encode(digest(convert_to(p_applicant_data::text || '|' || p_identity_token || '|' ||
    array_to_string(p_fund_ids, ',') || '|' || p_ciphertext_base64 || '|' || p_nonce_base64 ||
    '|' || p_encryption_key_version || '|' || p_last4 || '|' || p_lookup_key_version ||
    '|' || p_lookup_token_hex, 'UTF8'), 'sha256'), 'hex');

  select * into v_prior
  from v10448_fixture.idempotency_results
  where actor_id = v_actor and request_id = p_request_id;
  if found then
    if v_prior.payload_hash <> v_hash then
      raise exception 'idempotency key reused with different payload' using errcode = '23505';
    end if;
    return v_prior.result;
  end if;

  -- Serialize same-identity/fund checks, including simultaneous requests.
  for v_fund in select x from unnest(p_fund_ids) as u(x) order by x loop
    perform pg_advisory_xact_lock(hashtextextended(p_identity_token || ':' || v_fund::text, 20448));
  end loop;
  perform pg_sleep(0.15); -- deterministic overlap window for the two-session CI test

  if exists (
    select 1
    from v10448_fixture.applications a
    join v10448_fixture.application_funds af on af.application_id = a.id
    where a.identity_token = p_identity_token
      and af.fund_id = any(p_fund_ids)
      and a.status in ('submitted','under_review','approved')
  ) then
    raise exception 'same identity already submitted to selected fund' using errcode = '23505';
  end if;

  select exists (
    select 1
    from v10448_fixture.applications a
    where a.identity_token = p_identity_token
      and a.status in ('submitted','under_review','approved')
  ) into v_cross_fund_warning;

  perform set_config('v10448.force_audit_failure',
    case when p_force_audit_failure then 'on' else 'off' end, true);

  insert into v10448_fixture.applications(actor_id, request_id, identity_token, status, applicant_data)
  values (v_actor, p_request_id, p_identity_token, 'submitted', p_applicant_data)
  returning id into v_app_id;

  insert into v10448_fixture.application_funds(application_id, fund_id)
  select v_app_id, x from unnest(p_fund_ids) as u(x);

  insert into v10448_fixture.applicant_pii(
    application_id, ciphertext_base64, nonce_base64, encryption_key_version, last4
  ) values (
    v_app_id, p_ciphertext_base64, p_nonce_base64, p_encryption_key_version, p_last4
  );

  insert into v10448_fixture.lookup_tokens(application_id, key_version, token_hex)
  values (v_app_id, p_lookup_key_version, p_lookup_token_hex);

  insert into v10448_fixture.audit_events(application_id, actor_id, event_type)
  values (v_app_id, v_actor, 'application_submitted');

  v_result := jsonb_build_object(
    'application_id', v_app_id,
    'status', 'submitted',
    'cross_fund_warning', v_cross_fund_warning
  );

  insert into v10448_fixture.idempotency_results(actor_id, request_id, payload_hash, result)
  values (v_actor, p_request_id, v_hash, v_result);

  return v_result;
end;
$$;

-- Deterministic functional assertions: commit, replay, conflict, duplicate,
-- cross-fund warning, PII minimization, and full rollback on audit failure.
do $tests$
declare
  v_actor constant uuid := '11111111-1111-4111-8111-111111111111';
  v_fund_a constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_fund_b constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_req constant uuid := '22222222-2222-4222-8222-222222222222';
  v_payload constant jsonb := '{"first":"Synthetic","last":"Applicant","consent":true}'::jsonb;
  v_result jsonb;
  v_replay jsonb;
  v_count integer;
begin
  perform set_config('request.jwt.claim.sub', v_actor::text, true);

  v_result := v10448_fixture.submit(
    v_req, v_payload, repeat('a',64), array[v_fund_a],
    'AAECAwQFBgcICQoLDA0ODw==', 'AAECAwQFBgcICQoL',
    'enc-test-v1', '1568', 'lookup-test-v1', repeat('b',64), false
  );
  if v_result->>'status' <> 'submitted' or v_result->>'cross_fund_warning' <> 'false' then
    raise exception 'initial submit returned unexpected result';
  end if;

  v_replay := v10448_fixture.submit(
    v_req, v_payload, repeat('a',64), array[v_fund_a],
    'AAECAwQFBgcICQoLDA0ODw==', 'AAECAwQFBgcICQoL',
    'enc-test-v1', '1568', 'lookup-test-v1', repeat('b',64), false
  );
  if v_replay is distinct from v_result then
    raise exception 'same-payload retry did not replay the exact result';
  end if;

  begin
    perform v10448_fixture.submit(
      v_req, v_payload || '{"changed":true}'::jsonb, repeat('a',64), array[v_fund_a],
      'AAECAwQFBgcICQoLDA0ODw==', 'AAECAwQFBgcICQoL',
      'enc-test-v1', '1568', 'lookup-test-v1', repeat('b',64), false
    );
    raise exception 'different-payload idempotency reuse was accepted';
  exception when unique_violation then
    null;
  end;

  begin
    perform v10448_fixture.submit(
      '33333333-3333-4333-8333-333333333333', v_payload, repeat('a',64), array[v_fund_a],
      'AAECAwQFBgcICQoLDA0ODw==', 'AAECAwQFBgcICQoL',
      'enc-test-v1', '1568', 'lookup-test-v1', repeat('c',64), false
    );
    raise exception 'same-fund duplicate was accepted';
  exception when unique_violation then
    null;
  end;

  v_result := v10448_fixture.submit(
    '44444444-4444-4444-8444-444444444444', v_payload, repeat('a',64), array[v_fund_b],
    'AAECAwQFBgcICQoLDA0ODw==', 'AAECAwQFBgcICQoL',
    'enc-test-v1', '1568', 'lookup-test-v1', repeat('d',64), false
  );
  if v_result->>'cross_fund_warning' <> 'true' then
    raise exception 'different-fund application did not return warning';
  end if;

  begin
    perform v10448_fixture.submit(
      '55555555-5555-4555-8555-555555555555', v_payload, repeat('e',64), array[v_fund_a],
      'AAECAwQFBgcICQoLDA0ODw==', 'AAECAwQFBgcICQoL',
      'enc-test-v1', '1568', 'lookup-test-v1', repeat('f',64), true
    );
    raise exception 'forced audit failure did not fail the submit';
  exception when raise_exception then
    if sqlerrm <> 'synthetic audit sink failure' then raise; end if;
  end;

  select count(*) into v_count from v10448_fixture.applications where request_id = '55555555-5555-4555-8555-555555555555';
  if v_count <> 0 then raise exception 'application row survived failed audit'; end if;
  select count(*) into v_count from v10448_fixture.application_funds af
    join v10448_fixture.applications a on a.id = af.application_id
    where a.request_id = '55555555-5555-4555-8555-555555555555';
  if v_count <> 0 then raise exception 'fund links survived failed audit'; end if;
  select count(*) into v_count from v10448_fixture.applicant_pii p
    join v10448_fixture.applications a on a.id = p.application_id
    where a.request_id = '55555555-5555-4555-8555-555555555555';
  if v_count <> 0 then raise exception 'PII envelope survived failed audit'; end if;
  select count(*) into v_count from v10448_fixture.idempotency_results
    where request_id = '55555555-5555-4555-8555-555555555555';
  if v_count <> 0 then raise exception 'idempotency result survived failed audit'; end if;

  select count(*) into v_count from v10448_fixture.audit_events;
  if v_count <> 2 then raise exception 'unexpected audit row count: %', v_count; end if;
  if exists (
    select 1 from v10448_fixture.applications
    where applicant_data::text ~* '(national.?id|idc)'
  ) then
    raise exception 'plaintext identity field found in applicant JSON';
  end if;
  if exists (
    select 1 from v10448_fixture.audit_events
    where event_type ~* '(1568|ciphertext|token)'
  ) then
    raise exception 'sensitive fixture material leaked into audit';
  end if;
end;
$tests$;
