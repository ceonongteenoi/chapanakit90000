
-- Tighten remaining treasurer write/read scopes using the member or claim's owning tambon.
-- Admin and executive/auditor oversight semantics are retained; no rows are changed.

drop policy if exists v67_payments_update on public.v67_payments;
create policy v67_payments_update on public.v67_payments
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.update')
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
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_payments.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_claims_update on public.v67_claims;
create policy v67_claims_update on public.v67_claims
for update to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and tambon_id = private.v67_profile_tambon()
  )
)
with check (
  private.v67_profile_role() = any (array['admin','executive']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and tambon_id = private.v67_profile_tambon()
  )
);

drop policy if exists v67_member_funds_insert on public.v67_member_funds;
create policy v67_member_funds_insert on public.v67_member_funds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_funds.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
    and exists (
      select 1 from public.v67_funds f
      where f.id = v67_member_funds.fund_id
        and (f.tambon_id = private.v67_profile_tambon() or f.is_central = false)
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
create policy v67_member_funds_delete on public.v67_member_funds
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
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
      where m.id = v67_levy_items.member_id
        and m.tambon_id = private.v67_profile_tambon()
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
create policy v67_levy_items_update on public.v67_levy_items
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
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
create policy v67_levy_items_delete on public.v67_levy_items
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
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
