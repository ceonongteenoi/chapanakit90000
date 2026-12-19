\set ON_ERROR_STOP on
-- V101.91 disposable PII_READ transaction prototype.
-- Uses synthetic tables and the repository's test-only auth.uid() shim.
-- NOT a Supabase JWT/PostgREST integration test and NEVER for Production.
begin;

create schema v10191_fixture;
revoke all on schema v10191_fixture from public;
grant usage on schema v10191_fixture to authenticated;

create table v10191_fixture.profiles (
  user_id uuid primary key,
  app_role text not null,
  is_active boolean not null,
  tambon_id uuid,
  permission_overrides jsonb not null default '{}'::jsonb
);
create table v10191_fixture.applications (
  id uuid primary key,
  tambon_id uuid not null,
  application_no text not null,
  status text not null,
  applicant_data jsonb not null
);
create table v10191_fixture.audit_events (
  id bigint generated always as identity primary key,
  event_at timestamptz not null,
  actor_id uuid not null,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  tambon_id uuid,
  changed_fields text[] not null,
  prev_hash text not null,
  event_hash text not null,
  metadata jsonb not null default '{}'::jsonb
);

insert into v10191_fixture.profiles values
 ('11111111-1111-4111-8111-111111111111','admin',true,null,'{}'),
 ('22222222-2222-4222-8222-222222222222','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}'),
 ('33333333-3333-4333-8333-333333333333','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":false}'),
 ('44444444-4444-4444-8444-444444444444','registrar',true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{"applications.read":true}'),
 ('55555555-5555-4555-8555-555555555555','registrar',false,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}'),
 ('66666666-6666-4666-8666-666666666666','executive',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}'),
 ('77777777-7777-4777-8777-777777777777','auditor',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}');

insert into v10191_fixture.applications values
 ('99999999-9999-4999-8999-999999999999','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'APP-SYN-001','pending',
  '{"prefix":"นาย","first":"ทดสอบ","last":"ตัวอย่าง","phone":"0800000000","idc":"1234567890123","addr":"บ้านจำลอง","health":"SYNTHETIC-SECRET","signature":"SYNTHETIC-SIGNATURE","beneficiaries":[{"name":"ผู้รับผลประโยชน์จำลอง"}]}');

create function v10191_fixture.read_application(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_active boolean;
  v_tambon uuid;
  v_overrides jsonb;
  v_app v10191_fixture.applications%rowtype;
  v_at timestamptz := clock_timestamp();
  v_prev text;
  v_hash text;
  v_fields text[] := array['identity','contact','address','beneficiary'];
  v_dto jsonb;
begin
  if v_actor is null then
    raise insufficient_privilege using message='authenticated_actor_required';
  end if;

  select p.app_role,p.is_active,p.tambon_id,p.permission_overrides
    into v_role,v_active,v_tambon,v_overrides
  from v10191_fixture.profiles p where p.user_id=v_actor;

  if not found or v_active is distinct from true then
    raise insufficient_privilege using message='active_profile_required';
  end if;

  if v_role <> 'admin' then
    if v_role <> 'registrar'
       or v_overrides->>'applications.read' is distinct from 'true' then
      raise insufficient_privilege using message='applications_read_denied';
    end if;
  end if;

  select a.* into v_app
  from v10191_fixture.applications a
  where a.id=p_application_id
    and (v_role='admin' or a.tambon_id=v_tambon);

  if not found then
    raise insufficient_privilege using message='application_scope_denied';
  end if;

  v_dto := jsonb_build_object(
    'id',v_app.id,
    'applicationNo',v_app.application_no,
    'status',v_app.status,
    'applicant',jsonb_build_object(
      'prefix',v_app.applicant_data->>'prefix',
      'firstName',v_app.applicant_data->>'first',
      'lastName',v_app.applicant_data->>'last',
      'phone',v_app.applicant_data->>'phone',
      'idCardLast4',right(regexp_replace(coalesce(v_app.applicant_data->>'idc',''),'\D','','g'),4),
      'address',v_app.applicant_data->>'addr'
    )
  );

  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));
  select coalesce(e.event_hash,'GENESIS') into v_prev
  from v10191_fixture.audit_events e order by e.id desc limit 1;
  if v_prev is null then v_prev := 'GENESIS'; end if;

  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_at::text || '|' || v_actor::text || '|' ||
    v_role || '|PII_READ|v67_applications|' || v_app.id::text || '|' ||
    array_to_string(v_fields,'|'),
    'UTF8'),'sha256'),'hex');

  insert into v10191_fixture.audit_events(
    event_at,actor_id,actor_role,action,entity_type,entity_id,tambon_id,
    changed_fields,prev_hash,event_hash,metadata
  ) values (
    v_at,v_actor,v_role,'PII_READ','application',v_app.id::text,
    v_app.tambon_id,v_fields,v_prev,v_hash,
    jsonb_build_object('schema_version',1,'purpose','application_review')
  );

  return v_dto;
end
$fn$;

revoke all on function v10191_fixture.read_application(uuid) from public;
grant execute on function v10191_fixture.read_application(uuid) to authenticated;
revoke all on all tables in schema v10191_fixture from public, authenticated;

-- Assert least-privilege function metadata.
do $metadata$
declare v_owner text; v_definer boolean; v_path text;
begin
  select r.rolname,p.prosecdef,
         coalesce((select setting from pg_settings where name='search_path'),'')
    into v_owner,v_definer,v_path
  from pg_proc p join pg_roles r on r.oid=p.proowner
  where p.oid='v10191_fixture.read_application(uuid)'::regprocedure;
  if v_owner <> 'postgres' or not v_definer then
    raise exception 'function owner/SECURITY DEFINER contract mismatch';
  end if;
  if exists (
    select 1
    from pg_proc p,
         lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) acl
    where p.oid='v10191_fixture.read_application(uuid)'::regprocedure
      and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then
    raise exception 'PUBLIC must not execute PII review function';
  end if;
  if not has_function_privilege('authenticated','v10191_fixture.read_application(uuid)','EXECUTE') then
    raise exception 'authenticated must execute PII review function';
  end if;
end
$metadata$;

-- Admin succeeds across tambons; the audit event is appended before return.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select v10191_fixture.read_application('99999999-9999-4999-8999-999999999999');
commit;

-- Same-tambon Registrar with explicit allow succeeds.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select v10191_fixture.read_application('99999999-9999-4999-8999-999999999999');
commit;

-- Denied actors must not append audit events.
do $denials$
declare v_actor text; v_before bigint; v_after bigint;
begin
  foreach v_actor in array array[
    '33333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444',
    '55555555-5555-4555-8555-555555555555',
    '66666666-6666-4666-8666-666666666666',
    '77777777-7777-4777-8777-777777777777'
  ] loop
    select count(*) into v_before from v10191_fixture.audit_events;
    begin
      perform set_config('request.jwt.claim.sub',v_actor,true);
      perform v10191_fixture.read_application('99999999-9999-4999-8999-999999999999');
      raise exception 'unauthorized actor unexpectedly received PII';
    exception when insufficient_privilege then null;
    end;
    select count(*) into v_after from v10191_fixture.audit_events;
    if v_after <> v_before then
      raise exception 'denied PII read unexpectedly appended audit';
    end if;
  end loop;
end
$denials$;

-- Audit payload must not contain any applicant PII or synthetic secrets.
do $audit_assert$
begin
  if (select count(*) from v10191_fixture.audit_events where action='PII_READ') <> 2 then
    raise exception 'expected exactly two authorized PII_READ events';
  end if;
  if exists (
    select 1 from v10191_fixture.audit_events
    where metadata::text ~* '(0800000000|1234567890123|SYNTHETIC-SECRET|SYNTHETIC-SIGNATURE|ผู้รับผลประโยชน์จำลอง)'
  ) then
    raise exception 'PII value leaked into audit metadata';
  end if;
  if exists (
    select 1 from v10191_fixture.audit_events
    where event_hash !~ '^[0-9a-f]{64}$'
  ) then
    raise exception 'invalid SHA-256 audit hash';
  end if;
end
$audit_assert$;

-- Inject audit failure: the function must return no DTO and leave no event.
create function v10191_fixture.reject_audit_insert()
returns trigger language plpgsql set search_path=''
as $trigger$
begin
  if current_setting('v10191.force_audit_failure',true)='on' then
    raise exception 'synthetic_audit_append_failure';
  end if;
  return new;
end
$trigger$;
create trigger reject_audit_insert before insert on v10191_fixture.audit_events
for each row execute function v10191_fixture.reject_audit_insert();

do $rollback$
declare v_before bigint; v_after bigint;
begin
  select count(*) into v_before from v10191_fixture.audit_events;
  begin
    perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
    perform set_config('v10191.force_audit_failure','on',true);
    perform v10191_fixture.read_application('99999999-9999-4999-8999-999999999999');
    raise exception 'read unexpectedly returned despite audit failure';
  exception when others then
    if sqlerrm not like '%synthetic_audit_append_failure%' then raise; end if;
  end;
  perform set_config('v10191.force_audit_failure','off',true);
  select count(*) into v_after from v10191_fixture.audit_events;
  if v_after <> v_before then
    raise exception 'audit failure left a partial audit event';
  end if;
end
$rollback$;

rollback;
