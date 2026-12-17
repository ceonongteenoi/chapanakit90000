-- v69 Member Portal sessions
create table if not exists public.v67_member_portal_sessions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.v67_members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists v67_member_portal_sessions_member_active_idx
  on public.v67_member_portal_sessions (member_id, expires_at desc)
  where revoked_at is null;
create index if not exists v67_member_portal_sessions_expiry_idx
  on public.v67_member_portal_sessions (expires_at);
alter table public.v67_member_portal_sessions enable row level security;
revoke all on table public.v67_member_portal_sessions from public, anon, authenticated;
grant all on table public.v67_member_portal_sessions to service_role;
drop policy if exists "deny anon member portal sessions" on public.v67_member_portal_sessions;
create policy "deny anon member portal sessions"
  on public.v67_member_portal_sessions for all to anon using (false) with check (false);
drop policy if exists "deny authenticated member portal sessions" on public.v67_member_portal_sessions;
create policy "deny authenticated member portal sessions"
  on public.v67_member_portal_sessions for all to authenticated using (false) with check (false);