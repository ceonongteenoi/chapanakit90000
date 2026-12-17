
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.v67_tambons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.v67_tambons(code,name) values
 ('BAN_LAO','บ้านเหล่า'),
 ('NONG_BUA','หนองบัว'),
 ('PA_FAEK','ป่าแฝก'),
 ('DON_TAN','ดอนตาล')
on conflict (code) do nothing;

create table if not exists public.v67_members (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  member_code text unique,
  prefix text,
  first_name text not null,
  last_name text not null,
  full_name text generated always as (trim(coalesce(prefix,'') || ' ' || first_name || ' ' || last_name)) stored,
  id_card_ciphertext bytea,
  id_card_hash text unique,
  id_card_last4 char(4),
  date_of_birth date,
  phone text,
  address jsonb not null default '{}'::jsonb,
  tambon_id uuid references public.v67_tambons(id),
  member_status text not null default 'pending' check (member_status in ('pending','active','suspended','deceased','archived')),
  applied_at date,
  coverage_start date,
  deceased_at date,
  consent_at timestamptz,
  notes text,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  app_role text not null default 'member'
    check (app_role in ('admin','executive','treasurer','registrar','collector','auditor','member')),
  tambon_id uuid references public.v67_tambons(id),
  member_id uuid unique references public.v67_members(id) on delete set null,
  permission_overrides jsonb not null default '{}'::jsonb
    check (jsonb_typeof(permission_overrides)='object'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_funds (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  fund_code text unique,
  name text not null,
  tambon_id uuid references public.v67_tambons(id),
  is_central boolean not null default false,
  opening_balance numeric(14,2) not null default 0 check (opening_balance >= 0),
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_applications (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  application_no text unique,
  applicant_member_id uuid references public.v67_members(id),
  applicant_data jsonb not null default '{}'::jsonb,
  tambon_id uuid references public.v67_tambons(id),
  status text not null default 'draft'
    check (status in ('draft','submitted','under_review','approved','rejected','cancelled')),
  submitted_at timestamptz,
  decided_at timestamptz,
  decision_note text,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_payments (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  receipt_no text unique,
  member_id uuid not null references public.v67_members(id),
  fund_id uuid references public.v67_funds(id),
  payment_type text not null check (payment_type in ('entry','annual_due','levy','other')),
  payment_period text,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text,
  payment_status text not null default 'paid'
    check (payment_status in ('pending','paid','voided','refunded')),
  paid_at timestamptz,
  collector_id uuid references auth.users(id),
  voided_at timestamptz,
  voided_by uuid references auth.users(id),
  void_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_claims (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  claim_no text unique,
  member_id uuid not null references public.v67_members(id),
  fund_id uuid references public.v67_funds(id),
  tambon_id uuid references public.v67_tambons(id),
  death_date date not null,
  cause_code text,
  requested_amount numeric(14,2) not null default 0 check (requested_amount >= 0),
  approved_amount numeric(14,2) check (approved_amount is null or approved_amount >= 0),
  claim_status text not null default 'submitted'
    check (claim_status in ('draft','submitted','under_review','approved','rejected','paid','cancelled')),
  submitted_at timestamptz,
  approved_at timestamptz,
  paid_at timestamptz,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_claim_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.v67_claims(id) on delete cascade,
  full_name text not null,
  relationship text,
  id_card_ciphertext bytea,
  id_card_hash text,
  phone text,
  bank_name text,
  bank_account_ciphertext bytea,
  created_at timestamptz not null default now()
);

create table if not exists public.v67_levy_rounds (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  round_no text unique,
  fund_id uuid references public.v67_funds(id),
  claim_id uuid references public.v67_claims(id),
  amount_per_member numeric(14,2) not null default 0 check (amount_per_member >= 0),
  eligible_member_count integer not null default 0 check (eligible_member_count >= 0),
  status text not null default 'draft' check (status in ('draft','issued','closed','cancelled')),
  issued_at timestamptz,
  due_at date,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.v67_levy_items (
  id uuid primary key default gen_random_uuid(),
  levy_round_id uuid not null references public.v67_levy_rounds(id) on delete cascade,
  member_id uuid not null references public.v67_members(id),
  amount numeric(14,2) not null check (amount >= 0),
  payment_id uuid references public.v67_payments(id),
  status text not null default 'unpaid' check (status in ('unpaid','paid','waived')),
  unique(levy_round_id,member_id)
);

create table if not exists public.v67_expenses (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  expense_no text unique,
  fund_id uuid references public.v67_funds(id),
  claim_id uuid references public.v67_claims(id),
  amount numeric(14,2) not null check (amount > 0),
  payee text,
  expense_type text,
  expense_date date not null default current_date,
  status text not null default 'pending' check (status in ('pending','approved','paid','rejected','voided')),
  approved_by uuid references auth.users(id),
  paid_by uuid references auth.users(id),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_documents (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.v67_members(id) on delete cascade,
  application_id uuid references public.v67_applications(id) on delete cascade,
  claim_id uuid references public.v67_claims(id) on delete cascade,
  document_type text not null,
  storage_bucket text not null default 'docs',
  storage_path text not null,
  mime_type text,
  file_size bigint check (file_size is null or file_size >= 0),
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (num_nonnulls(member_id,application_id,claim_id)=1)
);

create table if not exists public.v67_approval_requests (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('application','claim','expense','payment_void','member_change')),
  entity_id uuid not null,
  action text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  requested_by uuid references auth.users(id),
  assigned_to uuid references auth.users(id),
  decided_by uuid references auth.users(id),
  decision_note text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.v67_member_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.v67_members(id) on delete cascade,
  request_type text not null,
  request_data jsonb not null default '{}'::jsonb,
  status text not null default 'submitted' check (status in ('submitted','under_review','approved','rejected','closed')),
  assigned_to uuid references auth.users(id),
  decided_by uuid references auth.users(id),
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.v67_audit_events (
  id bigint generated always as identity primary key,
  event_at timestamptz not null default now(),
  actor_id uuid references auth.users(id),
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  tambon_id uuid references public.v67_tambons(id),
  changed_fields text[] not null default '{}',
  request_id text,
  prev_hash text,
  event_hash text not null,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.v67_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references auth.users(id) on delete cascade,
  recipient_member_id uuid references public.v67_members(id) on delete cascade,
  channel text not null default 'in_app' check (channel in ('in_app','email','sms','line')),
  title text not null,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','sent','failed','read')),
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(recipient_user_id,recipient_member_id)=1)
);

create index if not exists v67_members_tambon_status_idx on public.v67_members(tambon_id,member_status);
create index if not exists v67_members_name_idx on public.v67_members(first_name,last_name);
create index if not exists v67_payments_member_date_idx on public.v67_payments(member_id,paid_at desc);
create index if not exists v67_payments_fund_date_idx on public.v67_payments(fund_id,paid_at desc);
create index if not exists v67_claims_tambon_status_idx on public.v67_claims(tambon_id,claim_status);
create index if not exists v67_claims_member_idx on public.v67_claims(member_id);
create index if not exists v67_expenses_fund_date_idx on public.v67_expenses(fund_id,expense_date desc);
create index if not exists v67_documents_member_idx on public.v67_documents(member_id);
create index if not exists v67_approval_status_idx on public.v67_approval_requests(status,requested_at);
create index if not exists v67_audit_time_idx on public.v67_audit_events(event_at desc);
create index if not exists v67_audit_entity_idx on public.v67_audit_events(entity_type,entity_id);

create or replace function private.v67_profile_role()
returns text language sql stable security definer set search_path=''
as $$
 select p.app_role from public.v67_profiles p
 where p.user_id=(select auth.uid()) and p.is_active=true
$$;

create or replace function private.v67_profile_tambon()
returns uuid language sql stable security definer set search_path=''
as $$
 select p.tambon_id from public.v67_profiles p
 where p.user_id=(select auth.uid()) and p.is_active=true
$$;

create or replace function private.v67_profile_member()
returns uuid language sql stable security definer set search_path=''
as $$
 select p.member_id from public.v67_profiles p
 where p.user_id=(select auth.uid()) and p.is_active=true
$$;

create or replace function private.v67_has_permission(permission_key text)
returns boolean language sql stable security definer set search_path=''
as $$
 select coalesce(
   case when p.permission_overrides ? permission_key
     then case when p.permission_overrides->>permission_key in ('true','false')
       then (p.permission_overrides->>permission_key)::boolean else false end
     else case p.app_role
       when 'admin' then true
       when 'executive' then permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','reports.read','approvals.decide','audit.read')
       when 'treasurer' then permission_key in ('dashboard.read','members.read','payments.read','payments.create','payments.update','claims.read','expenses.read','expenses.create','expenses.update','funds.read','reports.read','approvals.read')
       when 'registrar' then permission_key in ('dashboard.read','members.read','members.create','members.update','applications.read','applications.create','applications.update','documents.read','documents.create','reports.read')
       when 'collector' then permission_key in ('dashboard.read','members.read','payments.read','payments.create','reports.read')
       when 'auditor' then permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','funds.read','reports.read','audit.read')
       when 'member' then permission_key in ('member_portal.read','member_requests.create')
       else false end
   end,false)
 from public.v67_profiles p
 where p.user_id=(select auth.uid()) and p.is_active=true
$$;

grant execute on function private.v67_profile_role() to authenticated;
grant execute on function private.v67_profile_tambon() to authenticated;
grant execute on function private.v67_profile_member() to authenticated;
grant execute on function private.v67_has_permission(text) to authenticated;

alter table public.v67_tambons enable row level security;
alter table public.v67_profiles enable row level security;
alter table public.v67_members enable row level security;
alter table public.v67_funds enable row level security;
alter table public.v67_applications enable row level security;
alter table public.v67_payments enable row level security;
alter table public.v67_claims enable row level security;
alter table public.v67_claim_beneficiaries enable row level security;
alter table public.v67_levy_rounds enable row level security;
alter table public.v67_levy_items enable row level security;
alter table public.v67_expenses enable row level security;
alter table public.v67_documents enable row level security;
alter table public.v67_approval_requests enable row level security;
alter table public.v67_member_requests enable row level security;
alter table public.v67_audit_events enable row level security;
alter table public.v67_notification_outbox enable row level security;

create policy v67_tambons_read on public.v67_tambons for select to authenticated using (true);
create policy v67_tambons_admin on public.v67_tambons for all to authenticated
 using (private.v67_profile_role()='admin') with check (private.v67_profile_role()='admin');

create policy v67_profiles_read on public.v67_profiles for select to authenticated
 using (user_id=(select auth.uid()) or private.v67_profile_role()='admin' or private.v67_profile_role()='executive');
create policy v67_profiles_admin on public.v67_profiles for all to authenticated
 using (private.v67_profile_role()='admin') with check (private.v67_profile_role()='admin');

create policy v67_members_read on public.v67_members for select to authenticated
 using (
  private.v67_has_permission('members.read')
  and (private.v67_profile_role() in ('admin','executive','auditor')
       or tambon_id=private.v67_profile_tambon())
  or id=private.v67_profile_member()
 );
create policy v67_members_insert on public.v67_members for insert to authenticated
 with check (private.v67_has_permission('members.create') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()));
create policy v67_members_update on public.v67_members for update to authenticated
 using (private.v67_has_permission('members.update') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()))
 with check (private.v67_has_permission('members.update') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()));
create policy v67_members_delete on public.v67_members for delete to authenticated
 using (private.v67_profile_role()='admin');

create policy v67_funds_read on public.v67_funds for select to authenticated
 using (private.v67_has_permission('funds.read') or private.v67_profile_role() in ('admin','executive'));
create policy v67_funds_manage on public.v67_funds for all to authenticated
 using (private.v67_profile_role() in ('admin','treasurer'))
 with check (private.v67_profile_role() in ('admin','treasurer'));

create policy v67_applications_read on public.v67_applications for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor') or (private.v67_has_permission('applications.read') and tambon_id=private.v67_profile_tambon()));
create policy v67_applications_insert on public.v67_applications for insert to authenticated
 with check (private.v67_has_permission('applications.create') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()));
create policy v67_applications_update on public.v67_applications for update to authenticated
 using (private.v67_has_permission('applications.update') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()))
 with check (private.v67_has_permission('applications.update') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()));

create policy v67_payments_read on public.v67_payments for select to authenticated
 using (
  private.v67_profile_role() in ('admin','executive','auditor')
  or (private.v67_has_permission('payments.read') and exists (
    select 1 from public.v67_members m where m.id=member_id
      and (private.v67_profile_role()='admin' or m.tambon_id=private.v67_profile_tambon())
  ))
  or member_id=private.v67_profile_member()
 );
create policy v67_payments_insert on public.v67_payments for insert to authenticated
 with check (private.v67_has_permission('payments.create') and exists (
   select 1 from public.v67_members m where m.id=member_id
    and (private.v67_profile_role()='admin' or m.tambon_id=private.v67_profile_tambon())
 ));
create policy v67_payments_update on public.v67_payments for update to authenticated
 using (private.v67_profile_role() in ('admin','treasurer') and private.v67_has_permission('payments.update'))
 with check (private.v67_profile_role() in ('admin','treasurer') and private.v67_has_permission('payments.update'));

create policy v67_claims_read on public.v67_claims for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor')
   or (private.v67_has_permission('claims.read') and tambon_id=private.v67_profile_tambon())
   or member_id=private.v67_profile_member());
create policy v67_claims_insert on public.v67_claims for insert to authenticated
 with check (private.v67_profile_role() in ('admin','registrar') and (private.v67_profile_role()='admin' or tambon_id=private.v67_profile_tambon()));
create policy v67_claims_update on public.v67_claims for update to authenticated
 using (private.v67_profile_role() in ('admin','executive','treasurer'))
 with check (private.v67_profile_role() in ('admin','executive','treasurer'));

create policy v67_claim_beneficiaries_read on public.v67_claim_beneficiaries for select to authenticated
 using (exists(select 1 from public.v67_claims c where c.id=claim_id));
create policy v67_claim_beneficiaries_manage on public.v67_claim_beneficiaries for all to authenticated
 using (private.v67_profile_role() in ('admin','registrar','executive'))
 with check (private.v67_profile_role() in ('admin','registrar','executive'));

create policy v67_levy_rounds_read on public.v67_levy_rounds for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor','treasurer'));
create policy v67_levy_rounds_manage on public.v67_levy_rounds for all to authenticated
 using (private.v67_profile_role() in ('admin','treasurer'))
 with check (private.v67_profile_role() in ('admin','treasurer'));

create policy v67_levy_items_read on public.v67_levy_items for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor','treasurer')
  or member_id=private.v67_profile_member());
create policy v67_levy_items_manage on public.v67_levy_items for all to authenticated
 using (private.v67_profile_role() in ('admin','treasurer'))
 with check (private.v67_profile_role() in ('admin','treasurer'));

create policy v67_expenses_read on public.v67_expenses for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor','treasurer'));
create policy v67_expenses_manage on public.v67_expenses for all to authenticated
 using (private.v67_profile_role() in ('admin','treasurer'))
 with check (private.v67_profile_role() in ('admin','treasurer'));

create policy v67_documents_read on public.v67_documents for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor')
  or (member_id=private.v67_profile_member()));
create policy v67_documents_insert on public.v67_documents for insert to authenticated
 with check (private.v67_profile_role() in ('admin','registrar','treasurer'));
create policy v67_documents_delete on public.v67_documents for delete to authenticated
 using (private.v67_profile_role()='admin');

create policy v67_approval_read on public.v67_approval_requests for select to authenticated
 using (private.v67_profile_role() in ('admin','executive','auditor') or requested_by=(select auth.uid()) or assigned_to=(select auth.uid()));
create policy v67_approval_insert on public.v67_approval_requests for insert to authenticated
 with check (requested_by=(select auth.uid()) and private.v67_profile_role() in ('admin','registrar','treasurer','collector'));
create policy v67_approval_decide on public.v67_approval_requests for update to authenticated
 using (private.v67_has_permission('approvals.decide'))
 with check (private.v67_has_permission('approvals.decide'));

create policy v67_member_requests_read on public.v67_member_requests for select to authenticated
 using (member_id=private.v67_profile_member() or private.v67_profile_role() in ('admin','executive','registrar'));
create policy v67_member_requests_insert on public.v67_member_requests for insert to authenticated
 with check (member_id=private.v67_profile_member());
create policy v67_member_requests_update on public.v67_member_requests for update to authenticated
 using (private.v67_profile_role() in ('admin','registrar','executive'))
 with check (private.v67_profile_role() in ('admin','registrar','executive'));

create policy v67_audit_read on public.v67_audit_events for select to authenticated
 using (private.v67_profile_role() in ('admin','auditor'));
create policy v67_notifications_read on public.v67_notification_outbox for select to authenticated
 using (recipient_user_id=(select auth.uid()) or recipient_member_id=private.v67_profile_member() or private.v67_profile_role()='admin');
create policy v67_notifications_update on public.v67_notification_outbox for update to authenticated
 using (recipient_user_id=(select auth.uid()) or recipient_member_id=private.v67_profile_member())
 with check (recipient_user_id=(select auth.uid()) or recipient_member_id=private.v67_profile_member());

revoke all on all tables in schema public from anon;
grant select on public.v67_tambons to authenticated;
grant select,insert,update,delete on public.v67_profiles,public.v67_members,public.v67_funds,
 public.v67_applications,public.v67_payments,public.v67_claims,public.v67_claim_beneficiaries,
 public.v67_levy_rounds,public.v67_levy_items,public.v67_expenses,public.v67_documents,
 public.v67_approval_requests,public.v67_member_requests,public.v67_notification_outbox to authenticated;
grant select on public.v67_audit_events to authenticated;
