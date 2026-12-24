-- V103.68 runtime contract test. Synthetic records only; disposable PostgreSQL CI.
insert into public.v67_funds(id, legacy_id, fund_code, name, tambon_id, is_central, is_active, accepts_applications)
values
 ('a0368000-0000-4000-8000-000000000001','v10368-eligible','V10368-ELIGIBLE',
  'V10368 eligible application fund',(select id from public.v67_tambons where code='BAN_LAO'),false,true,true),
 ('a0368000-0000-4000-8000-000000000002','v10368-collection','V10368-COLLECTION',
  'V10368 collection-only fund',(select id from public.v67_tambons where code='BAN_LAO'),false,true,false)
on conflict (id) do nothing;

-- Execute as an authenticated Admin through the same auth.uid() claim used by PostgREST.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.v67_submit_application_atomic(
  'a0368000-0000-4000-8000-000000000099'::uuid,
  'V10368-RUNTIME-APP-001',
  null,
  '{"full_name":"Synthetic Runtime Applicant","funds":["client-must-not-be-canonical"]}'::jsonb,
  (select id from public.v67_tambons where code='BAN_LAO'),
  array['a0368000-0000-4000-8000-000000000001'::uuid]
);
commit;

do $$
declare
  v_app_id uuid;
  v_count integer;
  v_data jsonb;
begin
  select id, applicant_data into v_app_id, v_data
  from public.v67_applications
  where application_no='V10368-RUNTIME-APP-001';
  if v_app_id is null then raise exception 'V103.68 did not create the application'; end if;
  if v_data ? 'funds' then raise exception 'client funds payload must not be stored as canonical'; end if;
  select count(*) into v_count
  from public.v67_application_funds
  where application_id=v_app_id
    and fund_id='a0368000-0000-4000-8000-000000000001';
  if v_count <> 1 then raise exception 'V103.68 must create exactly one canonical fund link'; end if;
end $$;

-- Same actor + request ID + payload must return the original application, not duplicate it.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.v67_submit_application_atomic(
  'a0368000-0000-4000-8000-000000000099'::uuid,
  'V10368-RUNTIME-APP-001',
  null,
  '{"full_name":"Synthetic Runtime Applicant","funds":["different-ignored-client-value"]}'::jsonb,
  (select id from public.v67_tambons where code='BAN_LAO'),
  array['a0368000-0000-4000-8000-000000000001'::uuid]
);
commit;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.v67_applications
  where application_no='V10368-RUNTIME-APP-001';
  if v_count <> 1 then raise exception 'idempotent retry must not duplicate the application'; end if;
  if has_table_privilege('authenticated','private.v67_application_submit_requests','select') then
    raise exception 'authenticated role must not read the private idempotency ledger';
  end if;
end $$;

-- Reusing a request ID with a different canonical payload must fail closed.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
begin
  perform public.v67_submit_application_atomic(
    'a0368000-0000-4000-8000-000000000099'::uuid,
    'V10368-RUNTIME-APP-CONFLICT',
    null,
    '{"full_name":"Different Applicant"}'::jsonb,
    (select id from public.v67_tambons where code='BAN_LAO'),
    array['a0368000-0000-4000-8000-000000000001'::uuid]
  );
  raise exception 'request ID payload conflict unexpectedly accepted';
exception
  when unique_violation then null;
end $$;
rollback;

-- The four-tambon central funeral fund is intentionally eligible for applications.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.v67_submit_application_atomic(
  'a0368000-0000-4000-8000-000000000097'::uuid,
  'V10368-RUNTIME-CENTRAL-APP',
  null,
  '{"full_name":"Synthetic Central Fund Applicant"}'::jsonb,
  (select id from public.v67_tambons where code='BAN_LAO'),
  array[(select id from public.v67_funds where legacy_id='F1')::uuid]
);
commit;

do $
declare v_count integer;
begin
  select count(*) into v_count
  from public.v67_application_funds af
  join public.v67_applications a on a.id=af.application_id
  join public.v67_funds f on f.id=af.fund_id
  where a.application_no='V10368-RUNTIME-CENTRAL-APP'
    and f.legacy_id='F1';
  if v_count <> 1 then raise exception 'central four-tambon funeral fund must be accepted'; end if;
end $;

-- Collection-only funds must be rejected even when they belong to the same tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
begin
  perform public.v67_submit_application_atomic(
    'a0368000-0000-4000-8000-000000000098'::uuid,
    'V10368-RUNTIME-APP-002',
    null,
    '{"full_name":"Synthetic Runtime Applicant"}'::jsonb,
    (select id from public.v67_tambons where code='BAN_LAO'),
    array['a0368000-0000-4000-8000-000000000002'::uuid]
  );
  raise exception 'collection-only fund unexpectedly accepted';
exception
  when insufficient_privilege then
    null;
end $$;
rollback;
