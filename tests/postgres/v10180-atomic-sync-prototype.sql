-- V101.80 disposable Atomic Sync executor prototype.
-- Synthetic schema only. Never apply this file to Supabase or Production.
\set ON_ERROR_STOP on

begin;

create role v10180_authenticated nologin;
create role v10180_sync_executor nologin;

-- The bootstrap may install pgcrypto outside public (for example, extensions).
-- Discover its actual schema and grant only the executor the required access.
do $pgcrypto_access$
declare
  v_schema text;
begin
  select n.nspname into v_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if v_schema is null then
    raise exception 'pgcrypto_extension_not_installed';
  end if;

  execute format('grant usage on schema %I to v10180_sync_executor', v_schema);
  execute format(
    'grant execute on function %I.digest(bytea, text) to v10180_sync_executor',
    v_schema
  );
end
$pgcrypto_access$;

create schema v10180_fixture;
revoke all on schema v10180_fixture from public;
grant usage on schema v10180_fixture to v10180_authenticated, v10180_sync_executor;
grant create on schema v10180_fixture to v10180_sync_executor;

create table v10180_fixture.actor_scopes (
  actor_id uuid primary key,
  scope_key text not null
);
create table v10180_fixture.business_rows (
  operation_key text primary key,
  scope_key text not null,
  payload jsonb not null
);
create table v10180_fixture.audit_events (
  event_id bigint generated always as identity primary key,
  operation_key text not null,
  actor_id uuid not null,
  action text not null,
  payload jsonb not null
);
create table v10180_fixture.operation_ledger (
  operation_key text primary key,
  payload_hash text not null,
  actor_id uuid not null,
  scope_key text not null,
  status text not null check (status in ('processing','completed')),
  response jsonb
);

alter table v10180_fixture.business_rows enable row level security;
alter table v10180_fixture.business_rows force row level security;
create policy executor_scope_only on v10180_fixture.business_rows
  for all to v10180_sync_executor
  using (scope_key = current_setting('v10180.scope_key', true))
  with check (scope_key = current_setting('v10180.scope_key', true));

grant select on v10180_fixture.actor_scopes to v10180_sync_executor;
grant select, insert, update on v10180_fixture.business_rows to v10180_sync_executor;
grant insert, select on v10180_fixture.audit_events to v10180_sync_executor;
grant select, insert, update on v10180_fixture.operation_ledger to v10180_sync_executor;
grant usage, select on sequence v10180_fixture.audit_events_event_id_seq to v10180_sync_executor;

insert into v10180_fixture.actor_scopes(actor_id, scope_key)
values
  ('11111111-1111-4111-8111-111111111111', 'TAMBON-A'),
  ('22222222-2222-4222-8222-222222222222', 'TAMBON-B');

create function v10180_fixture.write_audit_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, v10180_fixture
as $fn$
begin
  insert into v10180_fixture.audit_events(operation_key, actor_id, action, payload)
  values (
    new.operation_key,
    current_setting('request.jwt.claim.sub', true)::uuid,
    'INSERT',
    new.payload
  );
  return new;
end
$fn$;
alter function v10180_fixture.write_audit_event() owner to v10180_sync_executor;
create trigger business_row_audit
after insert on v10180_fixture.business_rows
for each row execute function v10180_fixture.write_audit_event();

create function v10180_fixture.execute_command(
  p_operation_key text,
  p_payload jsonb,
  p_force_failure boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, v10180_fixture
as $fn$
declare
  v_actor uuid;
  v_scope text;
  v_hash text;
  v_digest_schema text;
  v_existing_hash text;
  v_existing_actor uuid;
  v_existing_scope text;
  v_status text;
  v_response jsonb;
begin
  if p_operation_key is null or length(trim(p_operation_key)) = 0 then
    raise exception 'operation_key_required' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'object_payload_required' using errcode = '22023';
  end if;

  v_actor := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  if v_actor is null then
    raise exception 'authenticated_actor_required' using errcode = '42501';
  end if;

  select scope_key into v_scope
  from v10180_fixture.actor_scopes
  where actor_id = v_actor;
  if v_scope is null then
    raise exception 'active_actor_scope_required' using errcode = '42501';
  end if;

  perform set_config('v10180.scope_key', v_scope, true);
  select n.nspname into v_digest_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if v_digest_schema is null then
    raise exception 'pgcrypto_extension_not_installed';
  end if;

  execute format('select encode(%I.digest($1, $2), ''hex'')', v_digest_schema)
    into v_hash
    using convert_to(p_payload::text, 'UTF8'), 'sha256';

  insert into v10180_fixture.operation_ledger(operation_key, payload_hash, actor_id, scope_key, status)
  values (p_operation_key, v_hash, v_actor, v_scope, 'processing')
  on conflict (operation_key) do nothing;

  select payload_hash, actor_id, scope_key, status, response
    into v_existing_hash, v_existing_actor, v_existing_scope, v_status, v_response
  from v10180_fixture.operation_ledger
  where operation_key = p_operation_key
  for update;

  if v_existing_hash <> v_hash
     or v_existing_actor <> v_actor
     or v_existing_scope <> v_scope then
    raise exception 'idempotency_key_payload_conflict' using errcode = '22000';
  end if;

  if v_status = 'completed' then
    return v_response;
  end if;

  insert into v10180_fixture.business_rows(operation_key, scope_key, payload)
  values (p_operation_key, v_scope, p_payload);

  if p_force_failure then
    raise exception 'v10180_forced_failure' using errcode = 'P0001';
  end if;

  v_response := jsonb_build_object(
    'operation_key', p_operation_key,
    'status', 'completed',
    'actor_id', v_actor
  );

  update v10180_fixture.operation_ledger
  set status = 'completed', response = v_response
  where operation_key = p_operation_key;

  return v_response;
end
$fn$;

alter function v10180_fixture.execute_command(text, jsonb, boolean)
  owner to v10180_sync_executor;
revoke create on schema v10180_fixture from v10180_sync_executor;
revoke all on function v10180_fixture.write_audit_event() from public;
revoke all on function v10180_fixture.execute_command(text, jsonb, boolean) from public;
grant execute on function v10180_fixture.execute_command(text, jsonb, boolean)
  to v10180_authenticated;

-- Executor is intentionally not a table owner, superuser, or BYPASSRLS role.
do $executor_attributes$
declare
  r record;
begin
  select rolsuper, rolbypassrls, rolcanlogin
    into r from pg_roles where rolname = 'v10180_sync_executor';
  if r.rolsuper or r.rolbypassrls or r.rolcanlogin then
    raise exception 'executor role must be NOLOGIN, NOSUPERUSER, NOBYPASSRLS';
  end if;
  if has_schema_privilege('v10180_sync_executor', 'v10180_fixture', 'CREATE') then
    raise exception 'executor must not retain CREATE on fixture schema';
  end if;
  if exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'v10180_fixture'
      and c.relowner = (select oid from pg_roles where rolname='v10180_sync_executor')
  ) then
    raise exception 'executor must not own fixture tables';
  end if;
end
$executor_attributes$;

-- First execution commits business row, audit row, and completed ledger atomically.
begin;
set local role v10180_authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select v10180_fixture.execute_command('op-001', '{"amount":125,"kind":"test"}'::jsonb, false);
commit;

-- Same-key/same-payload replay returns the prior response and creates no second row/audit.
begin;
set local role v10180_authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select v10180_fixture.execute_command('op-001', '{"kind":"test","amount":125}'::jsonb, false);
commit;

do $replay_assert$
begin
  if (select count(*) from v10180_fixture.business_rows where operation_key='op-001') <> 1 then
    raise exception 'same-key replay created a duplicate business row';
  end if;
  if (select count(*) from v10180_fixture.audit_events where operation_key='op-001') <> 1 then
    raise exception 'same-key replay created a duplicate audit event';
  end if;
  if (select status from v10180_fixture.operation_ledger where operation_key='op-001') <> 'completed' then
    raise exception 'ledger was not completed';
  end if;
end
$replay_assert$;


-- An idempotency key is bound to its originating actor and tambon scope.
begin;
set local role v10180_authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $cross_actor_replay$
begin
  begin
    perform v10180_fixture.execute_command('op-001', '{"amount":125,"kind":"test"}'::jsonb, false);
    raise exception 'cross-actor replay unexpectedly succeeded';
  exception when sqlstate '22000' then
    if sqlerrm <> 'idempotency_key_payload_conflict' then raise; end if;
  end;
end
$cross_actor_replay$;
rollback;

-- Reusing an operation key with a different payload must fail closed.
begin;
set local role v10180_authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $conflict$
begin
  begin
    perform v10180_fixture.execute_command('op-001', '{"amount":999}'::jsonb, false);
    raise exception 'conflicting payload unexpectedly succeeded';
  exception when sqlstate '22000' then
    if sqlerrm <> 'idempotency_key_payload_conflict' then raise; end if;
  end;
end
$conflict$;
rollback;

-- Injected failure after business DML must roll back row, trigger audit, and ledger reservation.
begin;
set local role v10180_authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $rollback_test$
begin
  begin
    perform v10180_fixture.execute_command('op-rollback', '{"amount":77}'::jsonb, true);
    raise exception 'forced failure unexpectedly succeeded';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'v10180_forced_failure' then raise; end if;
  end;
end
$rollback_test$;
commit;

do $rollback_assert$
begin
  if exists (select 1 from v10180_fixture.business_rows where operation_key='op-rollback') then
    raise exception 'business row survived forced failure';
  end if;
  if exists (select 1 from v10180_fixture.audit_events where operation_key='op-rollback') then
    raise exception 'audit row survived forced failure';
  end if;
  if exists (select 1 from v10180_fixture.operation_ledger where operation_key='op-rollback') then
    raise exception 'ledger reservation survived forced failure';
  end if;
end
$rollback_assert$;

-- Authenticated cannot directly read or mutate the operation ledger.
begin;
set local role v10180_authenticated;
do $ledger_denied$
begin
  begin
    perform count(*) from v10180_fixture.operation_ledger;
    raise exception 'authenticated unexpectedly read the ledger';
  exception when insufficient_privilege then null;
  end;
end
$ledger_denied$;
rollback;

rollback;
