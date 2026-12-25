-- V103.78 isolated PostgreSQL prototype: database-side applicant-ID encryption.
-- TEST FIXTURE ONLY. Not a Supabase migration; no Production objects or secrets are used.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists v10378_vault_fixture;
create schema if not exists v10378_fixture;

create table v10378_vault_fixture.secrets (
  name text primary key,
  decrypted_secret text not null
);
insert into v10378_vault_fixture.secrets(name,decrypted_secret) values
 ('applicant_enc_v1','synthetic-encryption-key-v1-for-tests-only'),
 ('applicant_lookup_v1','synthetic-lookup-key-v1-for-tests-only'),
 ('applicant_lookup_v2','synthetic-lookup-key-v2-for-tests-only')
on conflict (name) do update set decrypted_secret=excluded.decrypted_secret;
create view v10378_vault_fixture.decrypted_secrets as
select name,decrypted_secret from v10378_vault_fixture.secrets;

create table v10378_fixture.profiles (
  user_id uuid primary key,
  app_role text not null,
  is_active boolean not null default true
);
insert into v10378_fixture.profiles(user_id,app_role)
values ('11111111-1111-4111-8111-111111111111','admin');

create table v10378_fixture.applications (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null,
  request_id uuid not null,
  applicant_data jsonb not null,
  applicant_id_ciphertext bytea not null,
  applicant_id_encryption_key_version text not null,
  applicant_id_last4 char(4) not null,
  fund_ids uuid[] not null,
  status text not null default 'submitted',
  unique(created_by,request_id)
);
create table v10378_fixture.lookup_tokens (
  application_id uuid not null references v10378_fixture.applications(id) on delete cascade,
  key_version text not null,
  token_hex text not null check (token_hex ~ '^[a-f0-9]{64}$'),
  primary key(application_id,key_version)
);
create index v10378_lookup_token_idx
  on v10378_fixture.lookup_tokens(key_version,token_hex);
create table v10378_fixture.legacy_applications (
  applicant_data jsonb not null, fund_ids uuid[] not null,
  status text not null default 'submitted'
);
create table v10378_fixture.legacy_members (
  id_card_hash text not null, fund_ids uuid[] not null,
  status text not null default 'active'
);
create table v10378_fixture.active_lookup_keys (
  key_version text primary key, vault_secret_name text not null unique
);
insert into v10378_fixture.active_lookup_keys values
 ('lookup_v1','applicant_lookup_v1'),('lookup_v2','applicant_lookup_v2');

-- Legacy fixtures are seeded by the test owner, not by the authenticated caller.
insert into v10378_fixture.legacy_applications(applicant_data,fund_ids)
values('{"idc":"3700501101614"}',array['a0378000-0000-4000-8000-000000000103'::uuid]);
insert into v10378_fixture.legacy_members(id_card_hash,fund_ids)
values(encode(extensions.digest('3700501101622','sha256'),'hex'),
       array['a0378000-0000-4000-8000-000000000104'::uuid]);

create or replace function v10378_fixture.submit(
  p_request_id uuid,p_applicant_data jsonb,p_fund_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_id text;
  v_sum integer := 0;
  v_i integer;
  v_enc_key text;
  v_cipher bytea;
  v_applicant_data jsonb;
  v_app_id uuid;
  v_key record;
  v_lookup_secret text;
  v_token text;
  v_legacy_hash text;
begin
  if v_actor is null or not exists (
    select 1 from v10378_fixture.profiles p
    where p.user_id=v_actor and p.is_active and p.app_role in ('admin','registrar')
  ) then
    raise exception 'Authorized active staff profile required' using errcode='42501';
  end if;
  if p_request_id is null or jsonb_typeof(p_applicant_data) is distinct from 'object'
     or p_fund_ids is null or cardinality(p_fund_ids)=0 then
    raise exception 'Invalid request' using errcode='22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_applicant_data->'beneficiaries','[]'::jsonb)) as x(value)
    where x.value ? 'idc'
  ) then
    raise exception 'Beneficiary ID requires its own encrypted storage path' using errcode='22023';
  end if;

  -- Fail closed before parsing applicant identity if encryption is unavailable.
  select s.decrypted_secret into v_enc_key
  from v10378_vault_fixture.decrypted_secrets s
  where s.name='applicant_enc_v1';
  if v_enc_key is null or length(v_enc_key)<32 then
    raise exception 'Applicant encryption key is unavailable' using errcode='55000';
  end if;

  v_id := regexp_replace(coalesce(p_applicant_data->>'idc',''),'[^0-9]','','g');
  if length(v_id)<>13 then
    raise exception 'Applicant ID must contain 13 digits' using errcode='22023';
  end if;
  for v_i in 1..12 loop
    v_sum := v_sum + substring(v_id,v_i,1)::integer*(14-v_i);
  end loop;
  if ((11-(v_sum%11))%10)<>substring(v_id,13,1)::integer then
    raise exception 'Applicant ID checksum is invalid' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_id,0));

  if exists (
    select 1 from v10378_fixture.legacy_applications a
    where regexp_replace(coalesce(a.applicant_data->>'idc',''),'[^0-9]','','g')=v_id
      and a.status not in ('rejected','cancelled') and a.fund_ids && p_fund_ids
  ) then
    raise exception 'Same-person same-fund legacy application exists' using errcode='23505';
  end if;
  v_legacy_hash := encode(extensions.digest(convert_to(v_id,'UTF8'),'sha256'),'hex');
  if exists (
    select 1 from v10378_fixture.legacy_members m
    where m.id_card_hash=v_legacy_hash and m.status='active' and m.fund_ids && p_fund_ids
  ) then
    raise exception 'Same-person same-fund legacy membership exists' using errcode='23505';
  end if;

  for v_key in
    select k.key_version,k.vault_secret_name
    from v10378_fixture.active_lookup_keys k order by k.key_version
  loop
    select s.decrypted_secret into v_lookup_secret
    from v10378_vault_fixture.decrypted_secrets s
    where s.name=v_key.vault_secret_name;
    if v_lookup_secret is null or length(v_lookup_secret)<32 then
      raise exception 'Applicant lookup key is unavailable' using errcode='55000';
    end if;
    v_token := encode(extensions.hmac(convert_to(v_id,'UTF8'),
                                      convert_to(v_lookup_secret,'UTF8'),'sha256'),'hex');
    if exists (
      select 1 from v10378_fixture.lookup_tokens t
      join v10378_fixture.applications a on a.id=t.application_id
      where t.key_version=v_key.key_version and t.token_hex=v_token
        and a.status not in ('rejected','cancelled') and a.fund_ids && p_fund_ids
    ) then
      raise exception 'Same-person same-fund application exists' using errcode='23505';
    end if;
  end loop;

  v_cipher := extensions.pgp_sym_encrypt(v_id,v_enc_key,'cipher-algo=aes256,compress-algo=0');
  v_applicant_data := (p_applicant_data-'idc'-'funds')
    || jsonb_build_object('idCardLast4',right(v_id,4));
  insert into v10378_fixture.applications(
    created_by,request_id,applicant_data,applicant_id_ciphertext,
    applicant_id_encryption_key_version,applicant_id_last4,fund_ids
  ) values (
    v_actor,p_request_id,v_applicant_data,v_cipher,'enc_v1',right(v_id,4),p_fund_ids
  ) returning id into v_app_id;

  for v_key in
    select k.key_version,k.vault_secret_name
    from v10378_fixture.active_lookup_keys k order by k.key_version
  loop
    select s.decrypted_secret into v_lookup_secret
    from v10378_vault_fixture.decrypted_secrets s
    where s.name=v_key.vault_secret_name;
    v_token := encode(extensions.hmac(convert_to(v_id,'UTF8'),
                                      convert_to(v_lookup_secret,'UTF8'),'sha256'),'hex');
    insert into v10378_fixture.lookup_tokens(application_id,key_version,token_hex)
    values(v_app_id,v_key.key_version,v_token);
  end loop;
  return v_app_id;
end;
$function$;

revoke all on schema v10378_fixture,v10378_vault_fixture from public,anon,authenticated;
revoke all on all tables in schema v10378_fixture,v10378_vault_fixture from public,anon,authenticated;
revoke all on function v10378_fixture.submit(uuid,jsonb,uuid[]) from public,anon,service_role;
grant usage on schema v10378_fixture to authenticated;
grant execute on function v10378_fixture.submit(uuid,jsonb,uuid[]) to authenticated;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
declare v_second uuid;
begin
  perform v10378_fixture.submit(
    'a0378000-0000-4000-8000-000000000001',
    '{"first":"V10378","last":"Applicant","idc":"3700501101568","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}]}',
    array['a0378000-0000-4000-8000-000000000101'::uuid]
  );
  begin
    perform v10378_fixture.submit(
      'a0378000-0000-4000-8000-000000000002',
      '{"first":"V10378","last":"Duplicate","idc":"3700501101568","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}]}',
      array['a0378000-0000-4000-8000-000000000101'::uuid]
    );
    raise exception 'Same-fund duplicate unexpectedly accepted';
  exception when unique_violation then null;
  end;
  v_second := v10378_fixture.submit(
    'a0378000-0000-4000-8000-000000000003',
    '{"first":"V10378","last":"DifferentFund","idc":"3700501101568","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}]}',
    array['a0378000-0000-4000-8000-000000000102'::uuid]
  );
  if v_second is null then raise exception 'Different-fund application should be allowed'; end if;

  begin
    perform v10378_fixture.submit(
      'a0378000-0000-4000-8000-000000000004',
      '{"first":"LegacyApp","last":"Duplicate","idc":"3700501101614","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}]}',
      array['a0378000-0000-4000-8000-000000000103'::uuid]
    );
    raise exception 'Legacy application duplicate unexpectedly accepted';
  exception when unique_violation then null;
  end;
  begin
    perform v10378_fixture.submit(
      'a0378000-0000-4000-8000-000000000005',
      '{"first":"LegacyMember","last":"Duplicate","idc":"3700501101622","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}]}',
      array['a0378000-0000-4000-8000-000000000104'::uuid]
    );
    raise exception 'Legacy member duplicate unexpectedly accepted';
  exception when unique_violation then null;
  end;
  begin
    perform v10378_fixture.submit(
      'a0378000-0000-4000-8000-000000000006',
      '{"first":"Beneficiary","last":"PII","idc":"3700501101630","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary","idc":"3700501101648"}]}',
      array['a0378000-0000-4000-8000-000000000105'::uuid]
    );
    raise exception 'Nested beneficiary ID unexpectedly accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    execute 'select count(*) from v10378_fixture.lookup_tokens';
    raise exception 'Authenticated unexpectedly read private lookup tokens';
  exception when insufficient_privilege then null;
  end;
  begin
    execute 'select count(*) from v10378_vault_fixture.decrypted_secrets';
    raise exception 'Authenticated unexpectedly read synthetic Vault secrets';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- Assertions run as the fixture owner, not as the authenticated API role.
do $$
declare v_app record; v_secret text; v_count integer;
begin
  select * into v_app from v10378_fixture.applications
  where request_id='a0378000-0000-4000-8000-000000000001';
  if v_app.id is null then raise exception 'Application fixture was not persisted'; end if;
  if v_app.applicant_data ? 'idc' or v_app.applicant_data->>'idCardLast4'<>'1568'
     or v_app.applicant_id_last4<>'1568' then
    raise exception 'Plaintext ID must be absent; only last four digits may remain';
  end if;
  select decrypted_secret into v_secret from v10378_vault_fixture.decrypted_secrets
  where name='applicant_enc_v1';
  if extensions.pgp_sym_decrypt(v_app.applicant_id_ciphertext,v_secret)<>'3700501101568' then
    raise exception 'Encrypted ID could not be decrypted by trusted fixture owner';
  end if;
  select count(*) into v_count from v10378_fixture.lookup_tokens
  where application_id=v_app.id;
  if v_count<>2 then raise exception 'All retained lookup-key versions must be indexed'; end if;
end $$;

-- Missing encryption key must fail closed.
delete from v10378_vault_fixture.secrets where name='applicant_enc_v1';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
begin
  perform v10378_fixture.submit(
    'a0378000-0000-4000-8000-000000000007',
    '{"first":"MissingKey","last":"Rejected","idc":"3700501101630","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}]}',
    array['a0378000-0000-4000-8000-000000000106'::uuid]
  );
  raise exception 'Missing encryption key unexpectedly accepted';
exception when sqlstate '55000' then null;
end $$;
rollback;

-- The failed request must leave neither an application nor lookup tokens.
do $$
declare v_app_count integer; v_token_count integer;
begin
  select count(*) into v_app_count
  from v10378_fixture.applications
  where request_id='a0378000-0000-4000-8000-000000000007';
  select count(*) into v_token_count
  from v10378_fixture.lookup_tokens t
  join v10378_fixture.applications a on a.id=t.application_id
  where a.request_id='a0378000-0000-4000-8000-000000000007';
  if v_app_count<>0 or v_token_count<>0 then
    raise exception 'Missing-key request persisted application or lookup rows';
  end if;
end $$;
