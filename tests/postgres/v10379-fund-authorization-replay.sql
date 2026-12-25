-- V103.79 disposable extension to the V103.78 PostgreSQL fixture.
-- Test-only; never run against Supabase or Production.
-- CI additionally runs identical and conflicting replay requests in two independent sessions.
-- Both concurrency cases assert a single persisted application and completed replay row.
\set ON_ERROR_STOP on

-- V103.78 deliberately removes this key in its fail-closed test; restore the
-- disposable fixture key before exercising the authorized submit wrapper.
insert into v10378_vault_fixture.secrets(name,decrypted_secret)
values ('applicant_enc_v1','synthetic-encryption-key-v1-for-tests-only')
on conflict (name) do update set decrypted_secret=excluded.decrypted_secret;

create table v10378_fixture.funds (
  id uuid primary key,
  is_active boolean not null,
  accepts_applications boolean not null,
  is_central boolean not null default false,
  tambon_id uuid,
  check ((is_central and tambon_id is null) or (not is_central and tambon_id is not null))
);
create table v10378_fixture.submit_replay (
  actor_id uuid not null, request_id uuid not null,
  payload_sha256 text not null check(payload_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null check(status in ('reserved','completed')),
  application_id uuid references v10378_fixture.applications(id),
  primary key(actor_id,request_id),
  check ((status='reserved' and application_id is null) or
         (status='completed' and application_id is not null))
);
insert into v10378_fixture.funds values
 ('a0378000-0000-4000-8000-000000000201',true,true,false,'a0378000-0000-4000-8000-000000000211'),
 ('a0378000-0000-4000-8000-000000000202',true,true,true,null),
 ('a0378000-0000-4000-8000-000000000203',true,false,false,'a0378000-0000-4000-8000-000000000211'),
 ('a0378000-0000-4000-8000-000000000204',false,true,false,'a0378000-0000-4000-8000-000000000211'),
 ('a0378000-0000-4000-8000-000000000205',true,true,false,'a0378000-0000-4000-8000-000000000212');
insert into v10378_fixture.profiles(user_id,app_role,is_active) values
 ('22222222-2222-4222-8222-222222222222','registrar',true),
 ('33333333-3333-4333-8333-333333333333','treasurer',true)
on conflict(user_id) do update set app_role=excluded.app_role,is_active=excluded.is_active;

create or replace function v10378_fixture.submit_authorized(
  p_request_id uuid,p_applicant_data jsonb,p_fund_ids uuid[],p_selected_tambon_id uuid
) returns uuid
language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_fingerprint text;
  v_existing v10378_fixture.submit_replay%rowtype;
  v_app_id uuid;
  v_count integer;
  v_fund record;
  v_key text;
  v_cipher bytea;
begin
  select p.app_role into v_role from v10378_fixture.profiles p
  where p.user_id=v_actor and p.is_active;
  if v_actor is null or v_role is null or v_role not in ('admin','registrar') then
    raise exception 'Authorized application submitter required' using errcode='42501';
  end if;
  if p_request_id is null or p_selected_tambon_id is null
     or jsonb_typeof(p_applicant_data) is distinct from 'object'
     or p_fund_ids is null or cardinality(p_fund_ids)=0
     or array_position(p_fund_ids,null) is not null then
    raise exception 'Invalid request' using errcode='22023';
  end if;
  if cardinality(p_fund_ids)<>(select count(distinct x) from unnest(p_fund_ids) x) then
    raise exception 'Duplicate fund identifier' using errcode='22023';
  end if;
  select count(*) into v_count from v10378_fixture.funds f where f.id=any(p_fund_ids);
  if v_count<>cardinality(p_fund_ids) then
    raise exception 'Unknown fund identifier' using errcode='42501';
  end if;
  for v_fund in select f.* from v10378_fixture.funds f where f.id=any(p_fund_ids) loop
    if not v_fund.is_active or not v_fund.accepts_applications then
      raise exception 'Fund inactive or intake disabled' using errcode='42501';
    end if;
    if not v_fund.is_central and v_fund.tambon_id<>p_selected_tambon_id then
      raise exception 'Fund outside selected tambon' using errcode='42501';
    end if;
  end loop;

  select encode(extensions.digest(convert_to(jsonb_build_object(
    'applicant',p_applicant_data-'funds',
    'fund_ids',(select jsonb_agg(x order by x) from unnest(p_fund_ids) x),
    'tambon_id',p_selected_tambon_id
  )::text,'UTF8'),'sha256'),'hex') into v_fingerprint;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text||':'||p_request_id::text,0));
  select * into v_existing from v10378_fixture.submit_replay r
  where r.actor_id=v_actor and r.request_id=p_request_id for update;
  if found then
    if v_existing.payload_sha256<>v_fingerprint or v_existing.status<>'completed'
       or v_existing.application_id is null then
      raise exception 'REPLAY_CONFLICT' using errcode='P0001';
    end if;
    return v_existing.application_id;
  end if;

  insert into v10378_fixture.submit_replay(actor_id,request_id,payload_sha256,status)
  values(v_actor,p_request_id,v_fingerprint,'reserved');

  -- Keep the test isolated from real identity values: encrypt a fixed fixture marker.
  select decrypted_secret into v_key from v10378_vault_fixture.decrypted_secrets
  where name='applicant_enc_v1';
  if v_key is null then raise exception 'Fixture encryption key missing' using errcode='55000'; end if;
  v_cipher := extensions.pgp_sym_encrypt('synthetic-fixture-subject',v_key,'cipher-algo=aes256,compress-algo=0');
  insert into v10378_fixture.applications(
    created_by,request_id,applicant_data,applicant_id_ciphertext,
    applicant_id_encryption_key_version,applicant_id_last4,fund_ids
  ) values (
    v_actor,p_request_id,p_applicant_data-'idc'-'funds',v_cipher,'enc_v1','TEST',p_fund_ids
  ) returning id into v_app_id;
  update v10378_fixture.submit_replay set status='completed',application_id=v_app_id
  where actor_id=v_actor and request_id=p_request_id;
  return v_app_id;
end;
$function$;

revoke all on function v10378_fixture.submit_authorized(uuid,jsonb,uuid[],uuid) from public,anon,service_role;
grant execute on function v10378_fixture.submit_authorized(uuid,jsonb,uuid[],uuid) to authenticated;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$
declare
  v_id uuid; v_again uuid;
  v_request uuid := 'a0378000-0000-4000-8000-000000000301';
  v_payload jsonb := '{"first":"Fixture","last":"Replay","purpose":"synthetic"}'::jsonb;
begin
  v_id := v10378_fixture.submit_authorized(v_request,v_payload,
    array['a0378000-0000-4000-8000-000000000201'::uuid],
    'a0378000-0000-4000-8000-000000000211');
  v_again := v10378_fixture.submit_authorized(v_request,v_payload,
    array['a0378000-0000-4000-8000-000000000201'::uuid],
    'a0378000-0000-4000-8000-000000000211');
  if v_id<>v_again then raise exception 'Identical replay did not return original application'; end if;
  begin
    perform v10378_fixture.submit_authorized(v_request,jsonb_set(v_payload,'{last}','"Changed"',true),
      array['a0378000-0000-4000-8000-000000000201'::uuid],
      'a0378000-0000-4000-8000-000000000211');
    raise exception using errcode='XX000', message='Changed payload unexpectedly replayed';
  exception when sqlstate 'P0001' then null;
  end;
  begin
    perform v10378_fixture.submit_authorized('a0378000-0000-4000-8000-000000000302',v_payload,
      array['a0378000-0000-4000-8000-000000000299'::uuid],
      'a0378000-0000-4000-8000-000000000211');
    raise exception using errcode='XX000', message='Unknown fund unexpectedly accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform v10378_fixture.submit_authorized('a0378000-0000-4000-8000-000000000303',v_payload,
      array['a0378000-0000-4000-8000-000000000203'::uuid],
      'a0378000-0000-4000-8000-000000000211');
    raise exception using errcode='XX000', message='Collection-only fund unexpectedly accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform v10378_fixture.submit_authorized('a0378000-0000-4000-8000-000000000304',v_payload,
      array['a0378000-0000-4000-8000-000000000204'::uuid],
      'a0378000-0000-4000-8000-000000000211');
    raise exception using errcode='XX000', message='Inactive fund unexpectedly accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform v10378_fixture.submit_authorized('a0378000-0000-4000-8000-000000000305',v_payload,
      array['a0378000-0000-4000-8000-000000000205'::uuid],
      'a0378000-0000-4000-8000-000000000211');
    raise exception using errcode='XX000', message='Wrong tambon fund unexpectedly accepted';
  exception when insufficient_privilege then null;
  end;
  perform v10378_fixture.submit_authorized('a0378000-0000-4000-8000-000000000306',v_payload,
    array['a0378000-0000-4000-8000-000000000202'::uuid],
    'a0378000-0000-4000-8000-000000000211');
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$
begin
  begin
    perform v10378_fixture.submit_authorized('a0378000-0000-4000-8000-000000000307',
      '{"first":"Treasurer","last":"Denied"}'::jsonb,
      array['a0378000-0000-4000-8000-000000000201'::uuid],
      'a0378000-0000-4000-8000-000000000211');
    raise exception using errcode='XX000', message='Treasurer unexpectedly submitted application';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

do $$
declare v_count integer;
begin
  select count(*) into v_count from v10378_fixture.applications
  where request_id='a0378000-0000-4000-8000-000000000301';
  if v_count<>1 then raise exception 'Replay created more than one application'; end if;
  select count(*) into v_count from v10378_fixture.submit_replay
  where request_id='a0378000-0000-4000-8000-000000000301' and status='completed';
  if v_count<>1 then raise exception 'Replay ledger did not complete exactly once'; end if;
end $$;
