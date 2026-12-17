
alter table public.v67_funds
  add column if not exists monthly_contribution numeric(12,2) not null default 0
    check (monthly_contribution >= 0),
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;

alter table public.v67_applications
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;
alter table public.v67_payments
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;
alter table public.v67_claims
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;
alter table public.v67_expenses
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;
alter table public.v67_levy_rounds
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;

create table if not exists public.v67_app_settings (
  setting_key text primary key,
  setting_value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.v67_app_settings enable row level security;
grant select, insert, update on public.v67_app_settings to authenticated;
revoke truncate, trigger, references, delete on public.v67_app_settings from authenticated;

create policy v67_app_settings_read on public.v67_app_settings
for select to authenticated using (true);
create policy v67_app_settings_insert on public.v67_app_settings
for insert to authenticated
with check (private.v67_profile_role() = 'admin');
create policy v67_app_settings_update on public.v67_app_settings
for update to authenticated
using (private.v67_profile_role() = 'admin')
with check (private.v67_profile_role() = 'admin');

create index if not exists v67_app_settings_updated_at_idx
  on public.v67_app_settings(updated_at desc);
