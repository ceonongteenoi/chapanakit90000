-- V103.60: explicit per-user Treasurer fund assignments.
-- Candidate migration: apply only in disposable PostgreSQL CI until separately approved.
-- Does not change Auth, Production data, Storage, payment-proof access, or Edge Functions.

begin;

create table if not exists private.v67_user_fund_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.v67_profiles(user_id) on delete restrict,
  fund_id uuid not null references public.v67_funds(id) on delete restrict,
  is_active boolean not null default true,
  assigned_by uuid not null,
  assigned_at timestamptz not null default clock_timestamp(),
  assignment_reason text not null,
  revoked_by uuid,
  revoked_at timestamptz,
  revocation_reason text,
  constraint v67_user_fund_assignments_reason_check
    check (char_length(btrim(assignment_reason)) between 10 and 1000),
  constraint v67_user_fund_assignments_revocation_check
    check (
      (is_active and revoked_by is null and revoked_at is null and revocation_reason is null)
      or
      (not is_active and revoked_by is not null and revoked_at is not null
       and revocation_reason is not null
       and char_length(btrim(revocation_reason)) between 10 and 1000)
    )
);

create unique index if not exists v67_user_fund_assignments_one_active
  on private.v67_user_fund_assignments(user_id, fund_id)
  where is_active;
create index if not exists v67_user_fund_assignments_fund_active
  on private.v67_user_fund_assignments(fund_id, user_id)
  where is_active;

alter table private.v67_user_fund_assignments enable row level security;

revoke all on table private.v67_user_fund_assignments
  from public, anon, authenticated, service_role;

drop trigger if exists v67_user_fund_assignments_audit on private.v67_user_fund_assignments;
create trigger v67_user_fund_assignments_audit
after insert or update on private.v67_user_fund_assignments
for each row execute function private.v67_audit_row();

create or replace function private.v67_treasurer_has_fund_access(
  p_fund_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.v67_profiles p
    join public.v67_funds f
      on f.id = p_fund_id
     and f.tambon_id = p.tambon_id
     and f.is_active = true
     and f.is_central = false
    join private.v67_user_fund_assignments a
      on a.user_id = p.user_id
     and a.fund_id = f.id
     and a.is_active = true
    where p.user_id = (select auth.uid())
      and p.is_active = true
      and p.app_role = 'treasurer'
      and p_permission is not null
      and private.v67_has_permission(p_permission)
  );
$function$;

revoke all on function private.v67_treasurer_has_fund_access(uuid,text)
  from public, anon;
grant execute on function private.v67_treasurer_has_fund_access(uuid,text)
  to authenticated;

create or replace function public.v67_admin_assign_treasurer_fund(
  p_user_id uuid,
  p_fund_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
  v_target_tambon uuid;
  v_target_role text;
  v_target_active boolean;
  v_fund_tambon uuid;
  v_fund_active boolean;
  v_fund_central boolean;
  v_assignment_id uuid;
begin
  if v_actor is null or private.v67_profile_role() is distinct from 'admin' then
    raise exception 'Only an active Admin may assign Treasurer funds'
      using errcode = '42501';
  end if;
  if p_user_id is null or p_fund_id is null
     or v_reason is null or char_length(v_reason) < 10 or char_length(v_reason) > 1000 then
    raise exception 'Treasurer, fund and a 10-1000 character reason are required'
      using errcode = '22023';
  end if;

  select p.app_role, p.tambon_id, p.is_active
    into v_target_role, v_target_tambon, v_target_active
  from public.v67_profiles p
  where p.user_id = p_user_id
  for share;

  if not found or v_target_active is distinct from true
     or v_target_role is distinct from 'treasurer'
     or v_target_tambon is null then
    raise exception 'Target must be an active Treasurer profile'
      using errcode = '22023';
  end if;

  select f.tambon_id, f.is_active, f.is_central
    into v_fund_tambon, v_fund_active, v_fund_central
  from public.v67_funds f
  where f.id = p_fund_id
  for share;

  if not found or v_fund_active is distinct from true
     or v_fund_tambon is null
     or v_fund_central is distinct from false
     or v_fund_tambon is distinct from v_target_tambon then
    raise exception 'Fund must be active, non-central and in the Treasurer profile tambon'
      using errcode = '42501';
  end if;

  insert into private.v67_user_fund_assignments(
    user_id, fund_id, is_active, assigned_by, assignment_reason
  ) values (
    p_user_id, p_fund_id, true, v_actor, v_reason
  )
  on conflict (user_id, fund_id) where is_active do nothing
  returning id into v_assignment_id;

  if v_assignment_id is null then
    select a.id into v_assignment_id
    from private.v67_user_fund_assignments a
    where a.user_id = p_user_id and a.fund_id = p_fund_id and a.is_active = true;
  end if;

  return jsonb_build_object(
    'assignment_id', v_assignment_id,
    'user_id', p_user_id,
    'fund_id', p_fund_id,
    'status', 'active'
  );
end;
$function$;

create or replace function public.v67_admin_revoke_treasurer_fund(
  p_user_id uuid,
  p_fund_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
  v_assignment_id uuid;
begin
  if v_actor is null or private.v67_profile_role() is distinct from 'admin' then
    raise exception 'Only an active Admin may revoke Treasurer funds'
      using errcode = '42501';
  end if;
  if p_user_id is null or p_fund_id is null
     or v_reason is null or char_length(v_reason) < 10 or char_length(v_reason) > 1000 then
    raise exception 'Treasurer, fund and a 10-1000 character reason are required'
      using errcode = '22023';
  end if;

  update private.v67_user_fund_assignments a
  set is_active = false,
      revoked_by = v_actor,
      revoked_at = clock_timestamp(),
      revocation_reason = v_reason
  where a.user_id = p_user_id
    and a.fund_id = p_fund_id
    and a.is_active = true
  returning a.id into v_assignment_id;

  if v_assignment_id is null then
    if exists (
      select 1 from private.v67_user_fund_assignments a
      where a.user_id = p_user_id and a.fund_id = p_fund_id
    ) then
      return jsonb_build_object(
        'user_id', p_user_id, 'fund_id', p_fund_id, 'status', 'already_revoked'
      );
    end if;
    raise exception 'Treasurer fund assignment not found'
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'assignment_id', v_assignment_id,
    'user_id', p_user_id,
    'fund_id', p_fund_id,
    'status', 'revoked'
  );
end;
$function$;

-- Admin-only read endpoint for the assignment management screen. The private
-- assignment relation remains inaccessible directly to API roles.
create or replace function public.v67_admin_list_treasurer_fund_assignments()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_rows jsonb;
begin
  if v_actor is null or private.v67_profile_role() is distinct from 'admin' then
    raise exception 'Only an active Admin may list Treasurer fund assignments'
      using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'assignment_id', q.id,
        'user_id', q.user_id,
        'user_name', q.display_name,
        'user_role', q.app_role,
        'user_active', q.profile_active,
        'tambon_id', q.profile_tambon_id,
        'tambon_name', q.tambon_name,
        'fund_id', q.fund_id,
        'fund_name', q.fund_name,
        'fund_code', q.fund_code,
        'is_active', q.is_active,
        'assigned_at', q.assigned_at,
        'assigned_by', q.assigned_by,
        'assignment_reason', q.assignment_reason,
        'revoked_at', q.revoked_at,
        'revoked_by', q.revoked_by,
        'revocation_reason', q.revocation_reason
      ) order by q.assigned_at desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from (
    select
      a.id, a.user_id, p.display_name, p.app_role,
      p.is_active as profile_active, p.tambon_id as profile_tambon_id,
      t.name as tambon_name, a.fund_id, f.name as fund_name,
      f.fund_code, a.is_active, a.assigned_at, a.assigned_by,
      a.assignment_reason, a.revoked_at, a.revoked_by, a.revocation_reason
    from private.v67_user_fund_assignments a
    join public.v67_profiles p on p.user_id = a.user_id
    join public.v67_funds f on f.id = a.fund_id
    left join public.v67_tambons t on t.id = p.tambon_id
    order by a.assigned_at desc
    limit 500
  ) q;

  return jsonb_build_object('assignments', v_rows);
end;
$function$;

revoke all on function public.v67_admin_list_treasurer_fund_assignments()
  from public, anon, service_role;
grant execute on function public.v67_admin_list_treasurer_fund_assignments()
  to authenticated;

revoke all on function public.v67_admin_assign_treasurer_fund(uuid,uuid,text)
  from public, anon, service_role;
revoke all on function public.v67_admin_revoke_treasurer_fund(uuid,uuid,text)
  from public, anon, service_role;
grant execute on function public.v67_admin_assign_treasurer_fund(uuid,uuid,text)
  to authenticated;
grant execute on function public.v67_admin_revoke_treasurer_fund(uuid,uuid,text)
  to authenticated;

-- Remove broad legacy ALL policies before installing operation-specific fund scopes.
drop policy if exists v67_funds_manage on public.v67_funds;
drop policy if exists v67_levy_rounds_manage on public.v67_levy_rounds;
drop policy if exists v67_levy_items_manage on public.v67_levy_items;
drop policy if exists v67_expenses_manage on public.v67_expenses;

-- Funds: assignment is required for Treasurer reads/updates. Creation/deletion stay Admin-only.
drop policy if exists v67_funds_read on public.v67_funds;
create policy v67_funds_read on public.v67_funds
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(id, 'funds.read')
  )
);

drop policy if exists v67_funds_insert on public.v67_funds;
create policy v67_funds_insert on public.v67_funds
for insert to authenticated
with check (private.v67_profile_role() = 'admin');

drop policy if exists v67_funds_update on public.v67_funds;
create policy v67_funds_update on public.v67_funds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and tambon_id = private.v67_profile_tambon()
      and is_central = false
      and is_active = true
      and private.v67_treasurer_has_fund_access(id, 'funds.update'))
)
with check (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and tambon_id = private.v67_profile_tambon()
      and is_central = false
      and is_active = true
      and private.v67_treasurer_has_fund_access(id, 'funds.update'))
);

drop policy if exists v67_funds_delete on public.v67_funds;
create policy v67_funds_delete on public.v67_funds
for delete to authenticated
using (private.v67_profile_role() = 'admin');

-- Member-fund links: retain member tambon boundary and require the exact assigned fund.
drop policy if exists v67_member_funds_read on public.v67_member_funds;
create policy v67_member_funds_read on public.v67_member_funds
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or member_id = private.v67_profile_member()
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('members.read')
    and private.v67_treasurer_has_fund_access(fund_id, 'members.read')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_member_funds_insert on public.v67_member_funds;
create policy v67_member_funds_insert on public.v67_member_funds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_member_funds_update on public.v67_member_funds;
create policy v67_member_funds_update on public.v67_member_funds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

-- The V101.54 hard-delete privilege revocation remains in force; no DELETE policy is restored.

-- Levy rounds.
drop policy if exists v67_levy_rounds_read on public.v67_levy_rounds;
create policy v67_levy_rounds_read on public.v67_levy_rounds
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'payments.read')
  )
);
drop policy if exists v67_levy_rounds_insert on public.v67_levy_rounds;
create policy v67_levy_rounds_insert on public.v67_levy_rounds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'payments.create'))
);
drop policy if exists v67_levy_rounds_update on public.v67_levy_rounds;
create policy v67_levy_rounds_update on public.v67_levy_rounds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'payments.update'))
)
with check (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'payments.update'))
);
drop policy if exists v67_levy_rounds_delete on public.v67_levy_rounds;
create policy v67_levy_rounds_delete on public.v67_levy_rounds
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'payments.update'))
);

-- Levy items resolve their canonical fund through levy_round_id -> levy_rounds.fund_id.
drop policy if exists v67_levy_items_read on public.v67_levy_items;
create policy v67_levy_items_read on public.v67_levy_items
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or member_id = private.v67_profile_member()
  or (
    private.v67_profile_role() = 'treasurer'
    and exists (
      select 1 from public.v67_members m
      join public.v67_levy_rounds r on r.id = v67_levy_items.levy_round_id
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
        and private.v67_treasurer_has_fund_access(r.fund_id, 'payments.read')
    )
  )
);
drop policy if exists v67_levy_items_insert on public.v67_levy_items;
create policy v67_levy_items_insert on public.v67_levy_items
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.create')
    and exists (
      select 1 from public.v67_members m
      join public.v67_levy_rounds r on r.id = v67_levy_items.levy_round_id
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
        and private.v67_treasurer_has_fund_access(r.fund_id, 'payments.create')
    )
  )
);
drop policy if exists v67_levy_items_update on public.v67_levy_items;
create policy v67_levy_items_update on public.v67_levy_items
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_members m
      join public.v67_levy_rounds r on r.id = v67_levy_items.levy_round_id
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
        and private.v67_treasurer_has_fund_access(r.fund_id, 'payments.update')
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_members m
      join public.v67_levy_rounds r on r.id = v67_levy_items.levy_round_id
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
        and private.v67_treasurer_has_fund_access(r.fund_id, 'payments.update')
    )
  )
);
drop policy if exists v67_levy_items_delete on public.v67_levy_items;
create policy v67_levy_items_delete on public.v67_levy_items
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_members m
      join public.v67_levy_rounds r on r.id = v67_levy_items.levy_round_id
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
        and private.v67_treasurer_has_fund_access(r.fund_id, 'payments.update')
    )
  )
);

-- Payments: keep existing non-Treasurer/member paths, but Treasurer must hold exact fund assignment.
drop policy if exists v67_payments_read on public.v67_payments;
create policy v67_payments_read on public.v67_payments
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'payments.read')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_payments.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
  or (
    private.v67_profile_role() <> 'treasurer'
    and private.v67_has_permission('payments.read')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_payments.member_id
        and (private.v67_profile_role() = 'admin' or m.tambon_id = private.v67_profile_tambon())
    )
  )
  or member_id = private.v67_profile_member()
);
drop policy if exists v67_payments_insert on public.v67_payments;
create policy v67_payments_insert on public.v67_payments
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.create')
    and private.v67_treasurer_has_fund_access(fund_id, 'payments.create')
    and exists (
      select 1 from public.v67_members m
      join public.v67_funds f on f.id = v67_payments.fund_id
      where m.id = v67_payments.member_id
        and m.tambon_id = private.v67_profile_tambon()
        and f.tambon_id = m.tambon_id
    )
  )
  or (
    private.v67_profile_role() <> 'treasurer'
    and private.v67_has_permission('payments.create')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_payments.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_funds f
      join public.v67_members m on m.id = v67_payments.member_id
      where f.id = v67_payments.fund_id
        and (f.is_central = true or f.tambon_id = m.tambon_id)
    )
  )
);
drop policy if exists v67_payments_update on public.v67_payments;
create policy v67_payments_update on public.v67_payments
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and private.v67_treasurer_has_fund_access(fund_id, 'payments.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_payments.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and private.v67_treasurer_has_fund_access(fund_id, 'payments.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_payments.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

-- Claims: read requires assignment; Treasurer UPDATE is intentionally denied.
drop policy if exists v67_claims_read on public.v67_claims;
create policy v67_claims_read on public.v67_claims
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'claims.read')
    and tambon_id = private.v67_profile_tambon()
  )
  or member_id = private.v67_profile_member()
);
drop policy if exists v67_claims_update on public.v67_claims;
create policy v67_claims_update on public.v67_claims
for update to authenticated
using (private.v67_profile_role() = any (array['admin','executive']::text[]))
with check (private.v67_profile_role() = any (array['admin','executive']::text[]));

-- Expenses.
drop policy if exists v67_expenses_read on public.v67_expenses;
create policy v67_expenses_read on public.v67_expenses
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_treasurer_has_fund_access(fund_id, 'expenses.read')
  )
);
drop policy if exists v67_expenses_insert on public.v67_expenses;
create policy v67_expenses_insert on public.v67_expenses
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'expenses.create'))
);
drop policy if exists v67_expenses_update on public.v67_expenses;
create policy v67_expenses_update on public.v67_expenses
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'expenses.update'))
)
with check (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'expenses.update'))
);
drop policy if exists v67_expenses_delete on public.v67_expenses;
create policy v67_expenses_delete on public.v67_expenses
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (private.v67_profile_role() = 'treasurer'
      and private.v67_treasurer_has_fund_access(fund_id, 'expenses.update'))
);

-- Donations: this optional table exists in the live catalog but not in the core disposable bootstrap.
-- Apply its fund-assignment policies only where the table is present.
do $v10360_donations$
begin
  if to_regclass('public.v70_donations') is not null then
    execute 'drop policy if exists v70_donations_read on public.v70_donations';
    execute $policy$
      create policy v70_donations_read on public.v70_donations
      for select to authenticated
      using (
        private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
        or (private.v67_profile_role() = 'treasurer'
            and private.v67_treasurer_has_fund_access(fund_id, 'payments.read'))
      )
    $policy$;

    execute 'drop policy if exists v70_donations_insert on public.v70_donations';
    execute $policy$
      create policy v70_donations_insert on public.v70_donations
      for insert to authenticated
      with check (
        private.v67_profile_role() = 'admin'
        or (private.v67_profile_role() = 'treasurer'
            and private.v67_treasurer_has_fund_access(fund_id, 'payments.create'))
      )
    $policy$;

    execute 'drop policy if exists v70_donations_update on public.v70_donations';
    execute $policy$
      create policy v70_donations_update on public.v70_donations
      for update to authenticated
      using (
        private.v67_profile_role() = 'admin'
        or (private.v67_profile_role() = 'treasurer'
            and private.v67_treasurer_has_fund_access(fund_id, 'payments.update'))
      )
      with check (
        private.v67_profile_role() = 'admin'
        or (private.v67_profile_role() = 'treasurer'
            and private.v67_treasurer_has_fund_access(fund_id, 'payments.update'))
      )
    $policy$;
  end if;
end;
$v10360_donations$;

commit;
