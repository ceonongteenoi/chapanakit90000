\set ON_ERROR_STOP on
-- V101.92: least-privilege SECURITY DEFINER + role-targeted RLS fixture.
-- Disposable PostgreSQL only. auth.uid() is supplied by v101-bootstrap.sql.
begin;

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='v10192_pii_executor') then
    create role v10192_pii_executor nologin nosuperuser nobypassrls;
  end if;
end
$roles$;

alter role v10192_pii_executor nologin nosuperuser nobypassrls;
create schema v10192_fixture;
revoke all on schema v10192_fixture from public;
grant usage on schema v10192_fixture to authenticated, v10192_pii_executor;
create table v10192_fixture.profiles (
  user_id uuid primary key,
  app_role text not null,
  is_active boolean not null,
  tambon_id uuid,
  permission_overrides jsonb not null default '{}'::jsonb
);
create table v10192_fixture.applications (
  id uuid primary key,
  tambon_id uuid not null,
  application_no text not null,
  applicant_data jsonb not null
);
create table v10192_fixture.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  entity_id text not null,
  prev_hash text not null,
  event_hash text not null
);

insert into v10192_fixture.profiles values
 ('11111111-1111-4111-8111-111111111111','admin',true,null,'{}'),
 ('22222222-2222-4222-8222-222222222222','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}'),
 ('33333333-3333-4333-8333-333333333333','registrar',true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{"applications.read":true}'),
 ('44444444-4444-4444-8444-444444444444','registrar',false,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}');
insert into v10192_fixture.applications values
 ('99999999-9999-4999-8999-999999999999','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'APP-SYN-002','{"first":"Synthetic","idc":"1234567890123","health":"SYNTHETIC-SECRET"}');

alter table v10192_fixture.profiles enable row level security;
alter table v10192_fixture.profiles force row level security;
alter table v10192_fixture.applications enable row level security;
alter table v10192_fixture.applications force row level security;
alter table v10192_fixture.audit_events enable row level security;
alter table v10192_fixture.audit_events force row level security;

grant select on v10192_fixture.profiles, v10192_fixture.applications to v10192_pii_executor;
grant select, insert on v10192_fixture.audit_events to v10192_pii_executor;
grant usage, select on sequence v10192_fixture.audit_events_id_seq to v10192_pii_executor;
grant usage on schema auth, extensions to v10192_pii_executor;
grant execute on function auth.uid() to v10192_pii_executor;
grant execute on function extensions.digest(bytea,text) to v10192_pii_executor;

create policy executor_reads_own_active_profile
on v10192_fixture.profiles for select to v10192_pii_executor
using (user_id=auth.uid() and is_active=true);

create policy executor_reads_authorized_application
on v10192_fixture.applications for select to v10192_pii_executor
using (
  exists (
    select 1 from v10192_fixture.profiles p
    where p.user_id=auth.uid() and p.is_active=true
      and (
        p.app_role='admin'
        or (p.app_role='registrar'
            and p.permission_overrides->>'applications.read'='true'
            and p.tambon_id=applications.tambon_id)
      )
  )
);

create policy executor_reads_audit_chain
on v10192_fixture.audit_events for select to v10192_pii_executor
using (true);
create policy executor_appends_own_pii_read
on v10192_fixture.audit_events for insert to v10192_pii_executor
with check (actor_id=auth.uid() and action='PII_READ');

create function v10192_fixture.read_application(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_app v10192_fixture.applications%rowtype;
  v_prev text;
  v_hash text;
begin
  if v_actor is null then
    raise insufficient_privilege using message='authenticated_actor_required';
  end if;

  select a.* into v_app
  from v10192_fixture.applications a
  where a.id=p_application_id;
  if not found then
    raise insufficient_privilege using message='application_scope_denied';
  end if;

  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));
  select e.event_hash into v_prev
  from v10192_fixture.audit_events e
  order by e.id desc limit 1;
  v_prev := coalesce(v_prev,'GENESIS');
  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_actor::text || '|PII_READ|' || v_app.id::text,
    'UTF8'),'sha256'),'hex');

  insert into v10192_fixture.audit_events(actor_id,action,entity_id,prev_hash,event_hash)
  values(v_actor,'PII_READ',v_app.id::text,v_prev,v_hash);

  return jsonb_build_object(
    'id',v_app.id,
    'applicationNo',v_app.application_no,
    'idCardLast4',right(regexp_replace(coalesce(v_app.applicant_data->>'idc',''),'\D','','g'),4)
  );
end
$fn$;

grant create on schema v10192_fixture to v10192_pii_executor;
alter function v10192_fixture.read_application(uuid) owner to v10192_pii_executor;
revoke create on schema v10192_fixture from v10192_pii_executor;
revoke all on function v10192_fixture.read_application(uuid) from public;
grant execute on function v10192_fixture.read_application(uuid) to authenticated;

-- Assert executor is not privileged and is not a table owner.
do $assert_role$
begin
  if exists (
    select 1 from pg_roles
    where rolname='v10192_pii_executor'
      and (rolcanlogin or rolsuper or rolbypassrls)
  ) then raise exception 'executor role has excessive role attributes'; end if;
  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    join pg_roles r on r.oid=c.relowner
    where n.nspname='v10192_fixture' and r.rolname='v10192_pii_executor'
  ) then raise exception 'executor must not own fixture tables'; end if;
  if (select r.rolname from pg_proc p join pg_roles r on r.oid=p.proowner
      where p.oid='v10192_fixture.read_application(uuid)'::regprocedure)
      <> 'v10192_pii_executor' then
    raise exception 'function must be owned by the least-privilege executor'; end if;
  if not has_function_privilege('authenticated','v10192_fixture.read_application(uuid)','EXECUTE') then
    raise exception 'authenticated execute grant missing'; end if;
  if exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid='v10192_fixture.read_application(uuid)'::regprocedure
      and a.grantee=0 and a.privilege_type='EXECUTE'
  ) then raise exception 'PUBLIC execute must be revoked'; end if;
end
$assert_role$;

-- Same-tambon Registrar succeeds through the definer role's RLS policies.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select v10192_fixture.read_application('99999999-9999-4999-8999-999999999999');
commit;

-- Cross-tambon and inactive Registrar are denied by RLS, before audit append.
do $denials$
declare v_actor text; v_before bigint; v_after bigint;
begin
  foreach v_actor in array array[
    '33333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444'
  ] loop
    select count(*) into v_before from v10192_fixture.audit_events;
    begin
      perform set_config('request.jwt.claim.sub',v_actor,true);
      perform v10192_fixture.read_application('99999999-9999-4999-8999-999999999999');
      raise exception 'unauthorized actor unexpectedly received PII';
    exception when insufficient_privilege then null;
    end;
    select count(*) into v_after from v10192_fixture.audit_events;
    if v_after<>v_before then raise exception 'denied read appended audit'; end if;
  end loop;
end
$denials$;

do $audit$
begin
  if (select count(*) from v10192_fixture.audit_events where action='PII_READ')<>1 then
    raise exception 'expected one authorized PII_READ event';
  end if;
  if exists (select 1 from v10192_fixture.audit_events where event_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'invalid audit hash';
  end if;
end
$audit$;

rollback;
