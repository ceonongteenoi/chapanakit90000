drop policy if exists v67_member_beneficiaries_insert on public.v67_member_beneficiaries;
create policy v67_member_beneficiaries_insert
on public.v67_member_beneficiaries
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('members.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_beneficiaries.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_member_beneficiaries_update on public.v67_member_beneficiaries;
create policy v67_member_beneficiaries_update
on public.v67_member_beneficiaries
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('members.update')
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
    and private.v67_has_permission('members.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_beneficiaries.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);