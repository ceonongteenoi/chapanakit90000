
drop policy if exists v67_payments_insert on public.v67_payments;
create policy v67_payments_insert
on public.v67_payments
for insert
to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_has_permission('payments.create')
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
create policy v67_payments_update
on public.v67_payments
for update
to authenticated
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
    and exists (
      select 1 from public.v67_funds f
      join public.v67_members m on m.id = v67_payments.member_id
      where f.id = v67_payments.fund_id
        and (f.is_central = true or f.tambon_id = m.tambon_id)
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
    and exists (
      select 1 from public.v67_funds f
      join public.v67_members m on m.id = v67_payments.member_id
      where f.id = v67_payments.fund_id
        and (f.is_central = true or f.tambon_id = m.tambon_id)
    )
  )
);
