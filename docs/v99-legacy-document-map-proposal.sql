-- V99 proposal only. DO NOT RUN against Production without a separately approved migration.
-- The table is in public only so the Edge Function can use the standard PostgREST client.
-- RLS + explicit grants make it service-role-only; no browser role can query it.
create table if not exists public.v99_legacy_document_map (
  id uuid primary key default gen_random_uuid(),
  token_sha256 text not null unique
    check (token_sha256 ~ '^[0-9a-f]{64}$'),
  document_id uuid not null unique
    references public.v67_documents(id) on delete restrict,
  verified_at timestamptz not null,
  verified_by uuid not null,
  created_at timestamptz not null default now()
);

alter table public.v99_legacy_document_map enable row level security;
revoke all on table public.v99_legacy_document_map from anon, authenticated;
grant select on table public.v99_legacy_document_map to service_role;

-- No policies are created for anon/authenticated. service_role bypasses RLS.
-- Keep token digests unique and document_id unique to enforce one-to-one mapping.
-- verified_by must identify the trusted staging/review operator; do not populate
-- this table from client-submitted manifest data.
