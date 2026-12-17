
alter table public.v67_members
  add column if not exists legacy_meta jsonb not null default '{}'::jsonb;

create table if not exists public.v67_member_funds (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.v67_members(id) on delete cascade,
  fund_id uuid not null references public.v67_funds(id),
  status text not null default 'active' check (status in ('active','inactive','ended')),
  joined_at date,
  created_at timestamptz not null default now(),
  unique (member_id, fund_id)
);

create table if not exists public.v67_member_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.v67_members(id) on delete cascade,
  full_name text not null,
  relationship text,
  phone text,
  age integer check (age is null or age between 0 and 120),
  id_card_ciphertext bytea,
  id_card_hash text,
  id_card_last4 char(4),
  created_at timestamptz not null default now()
);

alter table public.v67_member_funds enable row level security;
alter table public.v67_member_beneficiaries enable row level security;

grant select, insert, update, delete on public.v67_member_funds to authenticated;
grant select, insert, update, delete on public.v67_member_beneficiaries to authenticated;
revoke truncate, trigger, references on public.v67_member_funds, public.v67_member_beneficiaries from authenticated;

create policy v67_member_funds_read on public.v67_member_funds
for select to authenticated
using (
  private.v67_profile_role() in ('admin','executive','auditor','treasurer')
  or member_id = private.v67_profile_member()
  or exists (
    select 1 from public.v67_members m
    where m.id = v67_member_funds.member_id
      and private.v67_has_permission('members.read')
      and (private.v67_profile_role() = 'admin' or m.tambon_id = private.v67_profile_tambon())
  )
);

create policy v67_member_funds_write on public.v67_member_funds
for all to authenticated
using (private.v67_profile_role() in ('admin','treasurer'))
with check (private.v67_profile_role() in ('admin','treasurer'));

create policy v67_member_beneficiaries_read on public.v67_member_beneficiaries
for select to authenticated
using (
  private.v67_profile_role() in ('admin','executive','auditor')
  or member_id = private.v67_profile_member()
  or exists (
    select 1 from public.v67_members m
    where m.id = v67_member_beneficiaries.member_id
      and private.v67_profile_role() = 'registrar'
      and m.tambon_id = private.v67_profile_tambon()
  )
);

create policy v67_member_beneficiaries_insert on public.v67_member_beneficiaries
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_beneficiaries.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

create policy v67_member_beneficiaries_update on public.v67_member_beneficiaries
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_beneficiaries.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_beneficiaries.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

create policy v67_member_beneficiaries_delete on public.v67_member_beneficiaries
for delete to authenticated
using (private.v67_profile_role() = 'admin');

create index if not exists v67_member_funds_member_id_idx
  on public.v67_member_funds(member_id);
create index if not exists v67_member_funds_fund_id_idx
  on public.v67_member_funds(fund_id);
create index if not exists v67_member_beneficiaries_member_id_idx
  on public.v67_member_beneficiaries(member_id);
