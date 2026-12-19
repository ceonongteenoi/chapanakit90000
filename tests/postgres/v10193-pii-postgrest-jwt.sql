\set ON_ERROR_STOP on
-- V101.93: real HMAC JWT signature validation through disposable PostgREST.
-- This is not GoTrue-issued JWT coverage and never connects to Supabase Production.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='v10193_pii_executor') then
    create role v10193_pii_executor nologin nosuperuser nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname='authenticator') then
    create role authenticator login noinherit password 'v10193_disposable_authenticator_password';
  end if;
end
$roles$;

alter role v10193_pii_executor nologin nosuperuser nobypassrls;
alter role authenticator login noinherit password 'v10193_disposable_authenticator_password';
grant anon, authenticated to authenticator;

create or replace function auth.uid()
returns uuid
language sql
stable
as $function$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
  )::uuid
$function$;

drop schema if exists v10193_fixture cascade;
create schema v10193_fixture;
revoke all on schema v10193_fixture from public;
grant usage on schema v10193_fixture to authenticated, v10193_pii_executor;
grant usage on schema v10193_fixture to authenticator;

create table v10193_fixture.profiles (
  user_id uuid primary key,
  app_role text not null,
  is_active boolean not null,
  tambon_id uuid,
  permission_overrides jsonb not null default '{}'::jsonb
);
create table v10193_fixture.applications (
  id uuid primary key,
  tambon_id uuid not null,
  application_no text not null,
  applicant_data jsonb not null
);
create table v10193_fixture.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  entity_id text not null,
  prev_hash text not null,
  event_hash text not null
);

insert into v10193_fixture.profiles values
 ('11111111-1111-4111-8111-111111111111','admin',true,null,'{}'),
 ('22222222-2222-4222-8222-222222222222','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}'),
 ('33333333-3333-4333-8333-333333333333','registrar',true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{"applications.read":true}'),
 ('44444444-4444-4444-8444-444444444444','registrar',false,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{"applications.read":true}');
insert into v10193_fixture.applications values
 ('99999999-9999-4999-8999-999999999999','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'APP-SYN-003','{"first":"Synthetic","idc":"1234567890123","health":"SYNTHETIC-SECRET","phone":"0000000000"}');

alter table v10193_fixture.profiles enable row level security;
alter table v10193_fixture.profiles force row level security;
alter table v10193_fixture.applications enable row level security;
alter table v10193_fixture.applications force row level security;
alter table v10193_fixture.audit_events enable row level security;
alter table v10193_fixture.audit_events force row level security;

grant select on v10193_fixture.profiles, v10193_fixture.applications to v10193_pii_executor;
grant select, insert on v10193_fixture.audit_events to v10193_pii_executor;
grant usage, select on sequence v10193_fixture.audit_events_id_seq to v10193_pii_executor;
grant usage on schema auth, extensions to v10193_pii_executor;
grant execute on function auth.uid() to v10193_pii_executor;
grant execute on function extensions.digest(bytea,text) to v10193_pii_executor;

create policy executor_reads_own_active_profile
on v10193_fixture.profiles for select to v10193_pii_executor
using (user_id=auth.uid() and is_active=true);

create policy executor_reads_authorized_application
on v10193_fixture.applications for select to v10193_pii_executor
using (
  exists (
    select 1 from v10193_fixture.profiles p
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
on v10193_fixture.audit_events for select to v10193_pii_executor
using (true);
create policy executor_appends_own_pii_read
on v10193_fixture.audit_events for insert to v10193_pii_executor
with check (actor_id=auth.uid() and action='PII_READ');

create function v10193_fixture.read_application(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_app v10193_fixture.applications%rowtype;
  v_prev text;
  v_hash text;
begin
  if v_actor is null then
    raise insufficient_privilege using message='authenticated_actor_required';
  end if;

  select a.* into v_app
  from v10193_fixture.applications a
  where a.id=p_application_id;
  if not found then
    raise insufficient_privilege using message='application_scope_denied';
  end if;

  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));
  select e.event_hash into v_prev
  from v10193_fixture.audit_events e
  order by e.id desc limit 1;
  v_prev := coalesce(v_prev,'GENESIS');
  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_actor::text || '|PII_READ|' || v_app.id::text,
    'UTF8'),'sha256'),'hex');

  insert into v10193_fixture.audit_events(actor_id,action,entity_id,prev_hash,event_hash)
  values(v_actor,'PII_READ',v_app.id::text,v_prev,v_hash);

  return jsonb_build_object(
    'id',v_app.id,
    'applicationNo',v_app.application_no,
    'idCardLast4',right(regexp_replace(coalesce(v_app.applicant_data->>'idc',''),'\D','','g'),4)
  );
end
$fn$;

grant create on schema v10193_fixture to v10193_pii_executor;
alter function v10193_fixture.read_application(uuid) owner to v10193_pii_executor;
revoke create on schema v10193_fixture from v10193_pii_executor;
revoke all on function v10193_fixture.read_application(uuid) from public;
grant execute on function v10193_fixture.read_application(uuid) to authenticated;

-- PostgREST may expose the schema, but authenticated has no direct table privileges.
do $assert$
begin
  if has_table_privilege('authenticated','v10193_fixture.applications','SELECT') then
    raise exception 'authenticated must not have direct application table SELECT';
  end if;
  if has_table_privilege('authenticated','v10193_fixture.audit_events','SELECT') then
    raise exception 'authenticated must not have direct audit table SELECT';
  end if;
  if exists (
    select 1 from pg_roles
    where rolname='v10193_pii_executor'
      and (rolcanlogin or rolsuper or rolbypassrls)
  ) then raise exception 'executor role attributes are not least privilege'; end if;
end
$assert$;
