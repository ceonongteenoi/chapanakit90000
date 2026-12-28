-- V103.94 disposable Supabase platform compatibility layer.
-- This file is ONLY for a fresh, isolated PostgreSQL 17 container in CI.
-- It does not emulate GoTrue, PostgREST, Storage service behavior, or production ACLs.

do $$
begin
  create role anon nologin;
exception when duplicate_object then null;
end $$;
do $$
begin
  create role authenticated nologin;
exception when duplicate_object then null;
end $$;
do $$
begin
  create role service_role nologin bypassrls;
exception when duplicate_object then null;
end $$;

create schema auth;
create schema storage;
create schema extensions;
create schema private;

create extension pgcrypto with schema extensions;

create table auth.users (
  id uuid primary key,
  email text,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create or replace function auth.jwt()
returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;

-- The legacy migration only revokes this platform helper. A no-op signature
-- allows ACL DDL to replay; it does NOT reproduce Supabase's RLS auto-enable.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
as $$
begin
  null;
end;
$$;

create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text not null,
  owner uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table storage.objects enable row level security;

grant usage on schema auth, storage, extensions to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated;

-- Supabase-like default function ACL needed by the historical V101.65
-- privilege correction. This is scoped to the disposable postgres owner.
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;

create publication supabase_realtime;

create table public.v10394_replay_ledger (
  ordinal integer generated always as identity primary key,
  migration_file text not null unique,
  applied_at timestamptz not null default now()
);
