
-- Scope finance rows to the fund's owning tambon. Global oversight roles retain read access.
-- No business rows are modified.
drop policy if exists v67_expenses_read on public.v67_expenses;
create policy v67_expenses_read on public.v67_expenses
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('expenses.read')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_expenses.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_expenses_insert on public.v67_expenses;
create policy v67_expenses_insert on public.v67_expenses
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('expenses.create')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_expenses.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_expenses_update on public.v67_expenses;
create policy v67_expenses_update on public.v67_expenses
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('expenses.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_expenses.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('expenses.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_expenses.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_expenses_delete on public.v67_expenses;
create policy v67_expenses_delete on public.v67_expenses
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('expenses.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_expenses.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_rounds_read on public.v67_levy_rounds;
create policy v67_levy_rounds_read on public.v67_levy_rounds
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.read')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_levy_rounds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_rounds_insert on public.v67_levy_rounds;
create policy v67_levy_rounds_insert on public.v67_levy_rounds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.create')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_levy_rounds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_rounds_update on public.v67_levy_rounds;
create policy v67_levy_rounds_update on public.v67_levy_rounds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_levy_rounds.fund_id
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
      where f.id = v67_levy_rounds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_rounds_delete on public.v67_levy_rounds;
create policy v67_levy_rounds_delete on public.v67_levy_rounds
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_levy_rounds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);
