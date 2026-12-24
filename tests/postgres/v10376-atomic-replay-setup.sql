-- V103.76 disposable PostgreSQL replay fixture. Never run against Production.
\set ON_ERROR_STOP on

create extension if not exists pgcrypto;
drop schema if exists v10376_replay_fixture cascade;
create schema v10376_replay_fixture;

create table v10376_replay_fixture.applications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  created_at timestamptz not null default clock_timestamp()
);

create table v10376_replay_fixture.replay_requests (
  request_id uuid primary key,
  actor_id uuid not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null check (status in ('reserved','completed')),
  application_id uuid unique references v10376_replay_fixture.applications(id),
  created_at timestamptz not null default clock_timestamp(),
  check ((status = 'reserved' and application_id is null) or
         (status = 'completed' and application_id is not null))
);

create or replace function v10376_replay_fixture.submit(
  p_request_id uuid,
  p_actor_id uuid,
  p_payload_sha256 text,
  p_fail_after_reserve boolean default false
) returns uuid
language plpgsql
set search_path = pg_catalog, v10376_replay_fixture
as $fn$
declare
  v_inserted uuid;
  v_existing v10376_replay_fixture.replay_requests%rowtype;
  v_application_id uuid;
begin
  if p_request_id is null or p_actor_id is null or
     p_payload_sha256 !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'invalid replay request';
  end if;

  insert into replay_requests(request_id, actor_id, payload_sha256, status)
  values (p_request_id, p_actor_id, p_payload_sha256, 'reserved')
  on conflict (request_id) do nothing
  returning request_id into v_inserted;

  if v_inserted is null then
    select * into v_existing
      from replay_requests
     where request_id = p_request_id
     for update;

    if not found or v_existing.actor_id <> p_actor_id or
       v_existing.payload_sha256 <> p_payload_sha256 or
       v_existing.status <> 'completed' or v_existing.application_id is null then
      raise exception using errcode = 'P0001', message = 'REPLAY_CONFLICT';
    end if;

    return v_existing.application_id;
  end if;

  -- Deliberate overlap window for the disposable concurrency test only.
  if p_request_id = '55555555-5555-4555-8555-555555555555'::uuid then
    perform pg_sleep(1);
  end if;

  if p_fail_after_reserve then
    raise exception using errcode = 'P0001', message = 'FIXTURE_FORCED_ROLLBACK';
  end if;

  insert into applications(request_id) values (p_request_id)
  returning id into v_application_id;

  update replay_requests
     set status = 'completed', application_id = v_application_id
   where request_id = p_request_id;

  return v_application_id;
end
$fn$;
