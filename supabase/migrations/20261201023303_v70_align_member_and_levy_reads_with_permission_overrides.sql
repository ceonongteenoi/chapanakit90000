drop policy if exists v67_member_beneficiaries_read on public.v67_member_beneficiaries;
create policy v67_member_beneficiaries_read
on public.v67_member_beneficiaries
for select to authenticated
using (
  private.v67_profile_role() in ('admin','executive','auditor')
  or member_id = private.v67_profile_member()
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('members.read')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_beneficiaries.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_levy_items_read on public.v67_levy_items;
create policy v67_levy_items_read
on public.v67_levy_items
for select to authenticated
using (
  private.v67_profile_role() in ('admin','executive','auditor')
  or member_id = private.v67_profile_member()
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('payments.read')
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