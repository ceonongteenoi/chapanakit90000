
alter table public.v67_member_beneficiaries
  add column if not exists legacy_source_key text;

create table if not exists public.v70_donations (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  receipt_no text,
  legacy_member_id text,
  fund_id uuid references public.v67_funds(id) on delete restrict,
  donation_date date not null,
  amount numeric(14,2) not null check (amount >= 0),
  payment_method text,
  payment_status text not null default 'paid',
  collector_name text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  legacy_meta jsonb not null default '{}'::jsonb
);

alter table public.v70_donations enable row level security;
revoke all on public.v70_donations from anon;
revoke all on public.v70_donations from authenticated;
grant select, insert, update, delete on public.v70_donations to authenticated;

drop policy if exists v70_donations_read on public.v70_donations;
create policy v70_donations_read on public.v70_donations
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor'])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.read')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v70_donations.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v70_donations_insert on public.v70_donations;
create policy v70_donations_insert on public.v70_donations
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.create')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v70_donations.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v70_donations_update on public.v70_donations;
create policy v70_donations_update on public.v70_donations
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v70_donations.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v70_donations.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v70_donations_delete on public.v70_donations;
create policy v70_donations_delete on public.v70_donations
for delete to authenticated
using (private.v67_profile_role() = 'admin');
