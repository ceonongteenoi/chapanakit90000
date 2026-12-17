drop policy if exists v67_funds_insert on public.v67_funds;
create policy v67_funds_insert
on public.v67_funds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.create')
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);

drop policy if exists v67_funds_update on public.v67_funds;
create policy v67_funds_update
on public.v67_funds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);

drop policy if exists v67_funds_delete on public.v67_funds;
create policy v67_funds_delete
on public.v67_funds
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);

drop policy if exists v67_member_funds_insert on public.v67_member_funds;
create policy v67_member_funds_insert
on public.v67_member_funds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_member_funds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_member_funds_update on public.v67_member_funds;
create policy v67_member_funds_update
on public.v67_member_funds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_member_funds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_member_funds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_member_funds_delete on public.v67_member_funds;
create policy v67_member_funds_delete
on public.v67_member_funds
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_member_funds.fund_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_items_insert on public.v67_levy_items;
create policy v67_levy_items_insert
on public.v67_levy_items
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.create')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_levy_rounds r
      join public.v67_funds f on f.id = r.fund_id
      where r.id = v67_levy_items.levy_round_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_items_update on public.v67_levy_items;
create policy v67_levy_items_update
on public.v67_levy_items
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_levy_rounds r
      join public.v67_funds f on f.id = r.fund_id
      where r.id = v67_levy_items.levy_round_id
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
      select 1 from public.v67_members m
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_levy_rounds r
      join public.v67_funds f on f.id = r.fund_id
      where r.id = v67_levy_items.levy_round_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);

drop policy if exists v67_levy_items_delete on public.v67_levy_items;
create policy v67_levy_items_delete
on public.v67_levy_items
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_levy_rounds r
      join public.v67_funds f on f.id = r.fund_id
      where r.id = v67_levy_items.levy_round_id
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);