-- Member portal Username + Password activation.
-- Source-only migration: review and apply separately; this file has NOT been run on Production.
alter table public.v67_member_portal_credentials
  add column if not exists username text,
  add column if not exists password_salt text,
  add column if not exists password_hash text,
  add column if not exists password_iterations integer,
  add column if not exists activated_at timestamptz,
  add column if not exists password_updated_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.v67_member_portal_credentials'::regclass
      and conname = 'v67_member_portal_credentials_username_format'
  ) then
    alter table public.v67_member_portal_credentials
      add constraint v67_member_portal_credentials_username_format
      check (username is null or username ~ '^[a-z0-9_]{4,20}$');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.v67_member_portal_credentials'::regclass
      and conname = 'v67_member_portal_credentials_password_pair'
  ) then
    alter table public.v67_member_portal_credentials
      add constraint v67_member_portal_credentials_password_pair
      check (
        (password_hash is null and password_salt is null and password_iterations is null and activated_at is null)
        or
        (password_hash is not null and password_salt is not null and password_iterations is not null and password_iterations between 100000 and 500000 and activated_at is not null)
      );
  end if;
end $$;

create unique index if not exists v67_member_portal_credentials_username_uq
  on public.v67_member_portal_credentials (lower(username))
  where username is not null;

comment on column public.v67_member_portal_credentials.username is
  'Member-selected login username; normalized lowercase, unique, nullable until first activation.';
comment on column public.v67_member_portal_credentials.password_hash is
  'PBKDF2-SHA256 password hash; never store plaintext passwords.';
