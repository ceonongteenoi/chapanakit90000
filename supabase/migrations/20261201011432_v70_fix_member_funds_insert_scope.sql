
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
        and f.tambon_id = private.v67_profile_tambon()
        and f.is_central = false
    )
  )
);
