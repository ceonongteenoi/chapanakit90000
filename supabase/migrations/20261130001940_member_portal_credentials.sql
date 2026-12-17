create table if not exists public.v67_member_portal_credentials (
    member_id uuid primary key references public.v67_members(id) on delete cascade,
    pin_salt text not null,
    pin_hash text not null,
    iterations integer not null default 310000 check (iterations between 100000 and 1000000),
    failed_attempts integer not null default 0 check (failed_attempts between 0 and 5),
    locked_until timestamptz,
    pin_updated_at timestamptz not null default now(),
    last_login_at timestamptz,
    created_by uuid references auth.users(id),
    created_at timestamptz not null default now()
  );
  alter table public.v67_member_portal_credentials enable row level security;
  revoke all on table public.v67_member_portal_credentials from public, anon, authenticated;
  grant all on table public.v67_member_portal_credentials to service_role;
  comment on table public.v67_member_portal_credentials is 'Server-only salted PBKDF2 credentials for member self-service portal; never expose via Data API.';