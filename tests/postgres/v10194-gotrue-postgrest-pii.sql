\set ON_ERROR_STOP on
-- Disposable fixture only. GoTrue owns auth.users and issues the JWTs.
do $roles$
begin
  if not exists (select 1 from pg_roles where rolname='v10194_pii_executor') then
    create role v10194_pii_executor nologin nosuperuser nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname='authenticator') then
    create role authenticator login noinherit password 'v10194_disposable_authenticator_password';
  end if;
end
$roles$;
alter role v10194_pii_executor nologin nosuperuser nobypassrls;
alter role authenticator login noinherit password 'v10194_disposable_authenticator_password';
grant anon, authenticated to authenticator;

create or replace function auth.uid()
returns uuid language sql stable
as $function$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
  )
$function$;

drop schema if exists v10194_fixture cascade;
create schema v10194_fixture;
revoke all on schema v10194_fixture from public;
grant usage on schema v10194_fixture to authenticated, v10194_pii_executor, authenticator;

create table v10194_fixture.profiles (
  user_id uuid primary key, app_role text not null, is_active boolean not null,
  tambon_id uuid, permission_overrides jsonb not null default '{}'::jsonb
);
create table v10194_fixture.applications (
  id uuid primary key, tambon_id uuid not null, application_no text not null,
  applicant_data jsonb not null
);
create table v10194_fixture.audit_events (
  id bigint generated always as identity primary key,
  event_at timestamptz not null,
  actor_id uuid not null,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  tambon_id uuid,
  changed_fields text[] not null default '{}',
  request_id text,
  prev_hash text not null,
  event_hash text not null,
  metadata jsonb not null default '{}'::jsonb
);
insert into v10194_fixture.applications values
 ('99999999-9999-4999-8999-999999999999','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'APP-SYN-004','{"first":"Synthetic","idc":"1-2345-67890-12-3","health":"SYNTHETIC-SECRET","phone":"0000000000"}');

alter table v10194_fixture.profiles enable row level security;
alter table v10194_fixture.profiles force row level security;
alter table v10194_fixture.applications enable row level security;
alter table v10194_fixture.applications force row level security;
alter table v10194_fixture.audit_events enable row level security;
alter table v10194_fixture.audit_events force row level security;
grant select on v10194_fixture.profiles, v10194_fixture.applications to v10194_pii_executor;
grant select, insert on v10194_fixture.audit_events to v10194_pii_executor;
grant usage, select on sequence v10194_fixture.audit_events_id_seq to v10194_pii_executor;
grant usage on schema auth, extensions to v10194_pii_executor;
grant execute on function auth.uid() to v10194_pii_executor;
grant execute on function extensions.digest(bytea,text) to v10194_pii_executor;

create policy executor_reads_own_active_profile on v10194_fixture.profiles
for select to v10194_pii_executor using (user_id=auth.uid() and is_active=true);
create policy executor_reads_authorized_application on v10194_fixture.applications
for select to v10194_pii_executor using (
  exists (
    select 1 from v10194_fixture.profiles p
    where p.user_id=auth.uid() and p.is_active=true
      and (
        p.app_role='admin'
        or (
          p.app_role='registrar'
          and (
            case
              when p.permission_overrides ? 'applications.read' then
                case
                  when p.permission_overrides->>'applications.read' in ('true','false')
                    then (p.permission_overrides->>'applications.read')::boolean
                  else false
                end
              else true
            end
          )
          and p.tambon_id=applications.tambon_id
        )
      )
  )
);
create policy executor_reads_audit_chain on v10194_fixture.audit_events
for select to v10194_pii_executor using (true);
create policy executor_appends_own_pii_read on v10194_fixture.audit_events
for insert to v10194_pii_executor with check (actor_id=auth.uid() and action='PII_READ');

create function v10194_fixture.read_application(p_application_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_app v10194_fixture.applications%rowtype;
  v_event_at timestamptz := clock_timestamp();
  v_changed_fields text[] := array['address','beneficiary','contact','identity'];
  v_prev text;
  v_hash text;
begin
  if v_actor is null then raise insufficient_privilege using message='authenticated_actor_required'; end if;
  select p.app_role into v_actor_role
  from v10194_fixture.profiles p
  where p.user_id=v_actor and p.is_active=true;
  if not found then raise insufficient_privilege using message='active_profile_required'; end if;
  select a.* into v_app from v10194_fixture.applications a where a.id=p_application_id;
  if not found then raise insufficient_privilege using message='application_scope_denied'; end if;
  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));
  select coalesce(e.event_hash,'GENESIS') into v_prev
  from v10194_fixture.audit_events e order by e.id desc limit 1;
  if v_prev is null then v_prev := 'GENESIS'; end if;
  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_event_at::text || '|' || coalesce(v_actor::text,'SYSTEM') || '|' ||
    coalesce(v_actor_role,'') || '|PII_READ|v67_applications|' ||
    coalesce(v_app.id::text,'') || '|' ||
    array_to_string(coalesce(v_changed_fields,'{}'),'|'),
    'UTF8'),'sha256'),'hex');
  insert into v10194_fixture.audit_events(
    event_at,actor_id,actor_role,action,entity_type,entity_id,tambon_id,
    changed_fields,request_id,prev_hash,event_hash,metadata
  ) values (
    v_event_at,v_actor,v_actor_role,'PII_READ','v67_applications',v_app.id::text,
    v_app.tambon_id,v_changed_fields,null,v_prev,v_hash,'{}'::jsonb
  );
  return jsonb_build_object(
    'id',v_app.id,'applicationNo',v_app.application_no,
    'idCardLast4',right(regexp_replace(coalesce(v_app.applicant_data->>'idc',''),'[^0-9]','','g'),4)
  );
end
$fn$;

grant create on schema v10194_fixture to v10194_pii_executor;
alter function v10194_fixture.read_application(uuid) owner to v10194_pii_executor;
revoke create on schema v10194_fixture from v10194_pii_executor;
revoke all on function v10194_fixture.read_application(uuid) from public;
grant execute on function v10194_fixture.read_application(uuid) to authenticated;

do $assert$
begin
  if has_table_privilege('authenticated','v10194_fixture.applications','SELECT') then
    raise exception 'authenticated must not have direct application table SELECT';
  end if;
  if has_table_privilege('authenticated','v10194_fixture.audit_events','SELECT') then
    raise exception 'authenticated must not have direct audit table SELECT';
  end if;
  if exists (select 1 from pg_roles where rolname='v10194_pii_executor'
    and (rolcanlogin or rolsuper or rolbypassrls)) then
    raise exception 'executor role attributes are not least privilege';
  end if;
end
$assert$;
