create table if not exists public.v67_member_portal_events (
   id bigint generated always as identity primary key,
   event_at timestamptz not null default now(),
   action text not null,
   member_id uuid references public.v67_members(id),
   member_code text,
   actor_id uuid references auth.users(id),
   metadata jsonb not null default '{}'::jsonb
 );
 alter table public.v67_member_portal_events enable row level security;
 revoke all on table public.v67_member_portal_events from public, anon, authenticated;
 grant all on table public.v67_member_portal_events to service_role;
 create index if not exists v67_member_portal_events_member_time_idx on public.v67_member_portal_events(member_id,event_at desc);