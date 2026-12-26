\set ON_ERROR_STOP on
-- V103.13 disposable application command transaction prototype.
-- Synthetic fixture schema only. Uses auth.uid() from the disposable bootstrap.
-- No Production objects or rows are touched.

create schema v10313_fixture;
revoke all on schema v10313_fixture from public;
grant usage on schema v10313_fixture to authenticated;

create table v10313_fixture.funds (
  id uuid primary key,
  name text not null,
  application_eligible boolean not null
);
create table v10313_fixture.applications (
  id uuid primary key,
  fund_id uuid not null references v10313_fixture.funds(id),
  identity_token text not null,
  status text not null check (status in ('draft','submitted','under_review','approved','rejected','cancelled')),
  version integer not null default 1,
  applicant_data jsonb not null default '{}'::jsonb
);
create unique index v10313_blocking_identity_fund_uq
  on v10313_fixture.applications(identity_token,fund_id)
  where status in ('submitted','under_review','approved');

create table v10313_fixture.commands (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  operation_key text not null,
  command_type text not null,
  payload_hash text not null,
  status text not null check (status in ('pending','completed')),
  result jsonb,
  unique(actor_id,operation_key)
);
create table v10313_fixture.history (
  id bigint generated always as identity primary key,
  application_id uuid not null,
  command_id uuid not null,
  actor_id uuid not null,
  from_status text not null,
  to_status text not null,
  from_version integer not null,
  to_version integer not null,
  event_at timestamptz not null default clock_timestamp()
);
create table v10313_fixture.audit (
  id bigint generated always as identity primary key,
  application_id uuid not null,
  command_id uuid not null,
  actor_id uuid not null,
  action text not null,
  event_at timestamptz not null default clock_timestamp()
);
create table v10313_fixture.outbox (
  id bigint generated always as identity primary key,
  application_id uuid not null,
  command_id uuid not null,
  event_type text not null,
  event_at timestamptz not null default clock_timestamp()
);

insert into v10313_fixture.funds values
 ('f1000000-0000-4000-8000-000000000001','Eligible fund A',true),
 ('f1000000-0000-4000-8000-000000000002','Eligible fund B',true),
 ('f1000000-0000-4000-8000-000000000003','Collection-only welfare fund',false);

insert into v10313_fixture.applications(id,fund_id,identity_token,status,applicant_data) values
 ('a1000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','identity-new','draft','{"label":"synthetic new applicant"}'),
 ('a1000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000001','identity-stale','draft','{}'),
 ('a1000000-0000-4000-8000-000000000003','f1000000-0000-4000-8000-000000000001','identity-duplicate','draft','{}'),
 ('a1000000-0000-4000-8000-000000000004','f1000000-0000-4000-8000-000000000001','identity-duplicate','submitted','{}'),
 ('a1000000-0000-4000-8000-000000000005','f1000000-0000-4000-8000-000000000001','identity-cross-fund','draft','{}'),
 ('a1000000-0000-4000-8000-000000000006','f1000000-0000-4000-8000-000000000002','identity-cross-fund','submitted','{}'),
 ('a1000000-0000-4000-8000-000000000007','f1000000-0000-4000-8000-000000000003','identity-welfare','draft','{}'),
 ('a1000000-0000-4000-8000-000000000008','f1000000-0000-4000-8000-000000000001','identity-rollback','draft','{}'),
 ('a1000000-0000-4000-8000-000000000009','f1000000-0000-4000-8000-000000000001','identity-samekey-concurrent','draft','{}'),
 ('a1000000-0000-4000-8000-000000000010','f1000000-0000-4000-8000-000000000001','identity-concurrent-fund','draft','{}'),
 ('a1000000-0000-4000-8000-000000000011','f1000000-0000-4000-8000-000000000001','identity-concurrent-fund','draft','{}');

create function v10313_fixture.submit_application(
  p_application_id uuid,
  p_operation_key text,
  p_expected_version integer,
  p_reason text default null,
  p_fail_at text default null,
  p_hold_seconds integer default 0
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_payload jsonb;
  v_hash text;
  v_command_id uuid;
  v_inserted integer;
  v_command v10313_fixture.commands%rowtype;
  v_app v10313_fixture.applications%rowtype;
  v_warning boolean;
  v_result jsonb;
begin
  if v_actor is null then
    raise insufficient_privilege using message='authenticated_actor_required';
  end if;
  if p_operation_key is null or char_length(p_operation_key) not between 8 and 128 then
    raise invalid_parameter_value using message='invalid_operation_key';
  end if;
  if p_reason is not null and char_length(p_reason)>500 then
    raise invalid_parameter_value using message='invalid_reason';
  end if;
  if p_hold_seconds < 0 or p_hold_seconds > 10 then
    raise invalid_parameter_value using message='invalid_hold_seconds';
  end if;

  v_payload := jsonb_build_object(
    'command','application.submit',
    'application_id',p_application_id,
    'expected_version',p_expected_version,
    'reason',p_reason
  );
  v_hash := encode(extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256'),'hex');

  insert into v10313_fixture.commands(actor_id,operation_key,command_type,payload_hash,status)
  values(v_actor,p_operation_key,'application.submit',v_hash,'pending')
  on conflict(actor_id,operation_key) do nothing;
  get diagnostics v_inserted = row_count;

  select c.* into v_command
  from v10313_fixture.commands c
  where c.actor_id=v_actor and c.operation_key=p_operation_key
  for update;

  if not found then
    raise exception using message='idempotency_reservation_missing';
  end if;
  v_command_id := v_command.id;

  if v_command.command_type <> 'application.submit' or v_command.payload_hash <> v_hash then
    raise unique_violation using message='idempotency_key_payload_conflict';
  end if;
  if v_inserted=0 then
    if v_command.status='completed' then
      return v_command.result;
    end if;
    raise lock_not_available using message='idempotency_operation_in_progress';
  end if;

  select a.* into v_app
  from v10313_fixture.applications a
  where a.id=p_application_id
  for update;
  if not found then
    raise no_data_found using message='application_not_found';
  end if;
  if v_app.version <> p_expected_version then
    raise serialization_failure using message='application_version_conflict';
  end if;
  if v_app.status <> 'draft' then
    raise check_violation using message='application_transition_not_allowed';
  end if;
  if not exists (
    select 1 from v10313_fixture.funds f
    where f.id=v_app.fund_id and f.application_eligible=true
  ) then
    raise check_violation using message='application_fund_not_eligible';
  end if;

  -- Serialize same identity/fund submissions before checking duplicates.
  perform pg_advisory_xact_lock(hashtextextended(v_app.identity_token || ':' || v_app.fund_id::text,0));
  -- Test-only pause used by the two-session concurrency runner.
  if p_hold_seconds > 0 then perform pg_sleep(p_hold_seconds); end if;

  if exists (
    select 1 from v10313_fixture.applications other
    where other.id<>v_app.id
      and other.identity_token=v_app.identity_token
      and other.fund_id=v_app.fund_id
      and other.status in ('submitted','under_review','approved')
  ) then
    raise unique_violation using message='same_fund_application_duplicate';
  end if;

  select exists (
    select 1 from v10313_fixture.applications other
    where other.id<>v_app.id
      and other.identity_token=v_app.identity_token
      and other.fund_id<>v_app.fund_id
      and other.status in ('submitted','under_review','approved')
  ) into v_warning;

  update v10313_fixture.applications
  set status='submitted', version=version+1
  where id=v_app.id;

  if p_fail_at='after_update' then
    raise exception using message='synthetic_failure_after_application_update';
  end if;

  insert into v10313_fixture.history(
    application_id,command_id,actor_id,from_status,to_status,from_version,to_version
  ) values(v_app.id,v_command_id,v_actor,v_app.status,'submitted',v_app.version,v_app.version+1);

  if p_fail_at='after_history' then
    raise exception using message='synthetic_failure_after_history';
  end if;

  insert into v10313_fixture.audit(application_id,command_id,actor_id,action)
  values(v_app.id,v_command_id,v_actor,'APPLICATION_SUBMITTED');

  insert into v10313_fixture.outbox(application_id,command_id,event_type)
  values(v_app.id,v_command_id,'application.submitted');

  v_result := jsonb_build_object(
    'application_id',v_app.id,
    'status','submitted',
    'version',v_app.version+1,
    'other_fund_relationship_exists',v_warning
  );

  update v10313_fixture.commands
  set status='completed',result=v_result
  where id=v_command_id;

  if p_fail_at='before_return' then
    raise exception using message='synthetic_failure_before_command_return';
  end if;

  return v_result;
end
$fn$;

revoke all on function v10313_fixture.submit_application(uuid,text,integer,text,text,integer) from public;
grant execute on function v10313_fixture.submit_application(uuid,text,integer,text,text,integer) to authenticated;
revoke all on all tables in schema v10313_fixture from public, authenticated;

-- Verify the function is narrowly granted and the command tables are not directly readable.
do $metadata$
begin
  if exists (
    select 1 from pg_proc p,
      lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    where p.oid='v10313_fixture.submit_application(uuid,text,integer,text,text,integer)'::regprocedure
      and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ) then
    raise exception 'PUBLIC must not execute application command';
  end if;
  if not has_function_privilege('authenticated','v10313_fixture.submit_application(uuid,text,integer,text,text,integer)','EXECUTE') then
    raise exception 'authenticated must execute application command';
  end if;
  if has_table_privilege('authenticated','v10313_fixture.commands','SELECT') then
    raise exception 'authenticated must not read idempotency ledger directly';
  end if;
end
$metadata$;

-- Successful submit; function derives actor from auth.uid().
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
select v10313_fixture.submit_application(
 'a1000000-0000-4000-8000-000000000001','v10313-submit-success-01',1,null,null
);
commit;
reset role;

-- Same key and same payload replays the original result without extra effects.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
select v10313_fixture.submit_application(
 'a1000000-0000-4000-8000-000000000001','v10313-submit-success-01',1,null,null
);
commit;
reset role;

do $replay_assert$
begin
  if (select count(*) from v10313_fixture.history where application_id='a1000000-0000-4000-8000-000000000001')<>1
     or (select count(*) from v10313_fixture.audit where application_id='a1000000-0000-4000-8000-000000000001')<>1
     or (select count(*) from v10313_fixture.outbox where application_id='a1000000-0000-4000-8000-000000000001')<>1 then
    raise exception 'same-key replay created duplicate history/audit/outbox effects';
  end if;
end
$replay_assert$;

-- Reusing the key with a different request must conflict and must not mutate.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
do $conflict$
begin
  begin
    perform v10313_fixture.submit_application(
      'a1000000-0000-4000-8000-000000000001','v10313-submit-success-01',2,'different reason',null
    );
    raise exception 'expected idempotency payload conflict';
  exception when unique_violation then
    if sqlerrm not like '%idempotency_key_payload_conflict%' then raise; end if;
  end;
end
$conflict$;
commit;
reset role;

-- Stale version must not write any history, audit or outbox event.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
do $stale$
begin
  begin
    perform v10313_fixture.submit_application(
      'a1000000-0000-4000-8000-000000000002','v10313-submit-stale-01',9,null,null
    );
    raise exception 'expected application version conflict';
  exception when serialization_failure then
    if sqlerrm not like '%application_version_conflict%' then raise; end if;
  end;
end
$stale$;
commit;
reset role;

-- Same-fund duplicate is blocked.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
do $duplicate$
begin
  begin
    perform v10313_fixture.submit_application(
      'a1000000-0000-4000-8000-000000000003','v10313-submit-duplicate-01',1,null,null
    );
    raise exception 'expected same-fund duplicate';
  exception when unique_violation then
    if sqlerrm not like '%same_fund_application_duplicate%' then raise; end if;
  end;
end
$duplicate$;
commit;
reset role;

-- Cross-fund relationship is warning-only; no other record details are returned.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
select v10313_fixture.submit_application(
 'a1000000-0000-4000-8000-000000000005','v10313-submit-crossfund-01',1,null,null
);
commit;
reset role;

do $crossfund_assert$
declare v_result jsonb;
begin
  select result into v_result from v10313_fixture.commands
  where operation_key='v10313-submit-crossfund-01';
  if v_result->>'other_fund_relationship_exists'<>'true' then
    raise exception 'cross-fund relationship must return minimal warning';
  end if;
  if v_result ? 'other_application_id' or v_result ? 'other_fund_id' then
    raise exception 'cross-fund warning leaked unrelated record identifiers';
  end if;
end
$crossfund_assert$;

-- Collection-only welfare fund is rejected.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
do $welfare$
begin
  begin
    perform v10313_fixture.submit_application(
      'a1000000-0000-4000-8000-000000000007','v10313-submit-welfare-01',1,null,null
    );
    raise exception 'expected collection-only fund rejection';
  exception when check_violation then
    if sqlerrm not like '%application_fund_not_eligible%' then raise; end if;
  end;
end
$welfare$;
commit;
reset role;

-- Inject failure after history insert; application, command, history, audit and outbox all roll back.
begin;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
set local role authenticated;
do $rollback$
begin
  begin
    perform v10313_fixture.submit_application(
      'a1000000-0000-4000-8000-000000000008','v10313-submit-rollback-01',1,null,'after_history'
    );
    raise exception 'expected injected failure';
  exception when raise_exception then
    if sqlerrm not like '%synthetic_failure_after_history%' then raise; end if;
  end;
end
$rollback$;
commit;
reset role;

do $rollback_assert$
begin
  if (select status from v10313_fixture.applications where id='a1000000-0000-4000-8000-000000000008')<>'draft'
     or (select version from v10313_fixture.applications where id='a1000000-0000-4000-8000-000000000008')<>1 then
    raise exception 'application mutation survived failed command';
  end if;
  if exists(select 1 from v10313_fixture.commands where operation_key='v10313-submit-rollback-01')
     or exists(select 1 from v10313_fixture.history where application_id='a1000000-0000-4000-8000-000000000008')
     or exists(select 1 from v10313_fixture.audit where application_id='a1000000-0000-4000-8000-000000000008')
     or exists(select 1 from v10313_fixture.outbox where application_id='a1000000-0000-4000-8000-000000000008') then
    raise exception 'partial command effects survived rollback';
  end if;
end
$rollback_assert$;

-- Synthetic fixture teardown; the concurrency runner can retain the fixture between setup and parallel sessions.
\if :{?keep_fixture}
  \if :keep_fixture
    \echo 'V10313 fixture retained for concurrency runner'
  \else
    drop schema v10313_fixture cascade;
  \endif
\else
  drop schema v10313_fixture cascade;
\endif
