
drop policy if exists v67_member_funds_read on public.v67_member_funds;
create policy v67_member_funds_read on public.v67_member_funds
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or member_id = private.v67_profile_member()
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('members.read')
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
