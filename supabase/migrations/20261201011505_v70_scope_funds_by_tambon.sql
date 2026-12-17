
-- A treasurer may manage only non-central funds assigned to their own tambon.
drop policy if exists v67_funds_read on public.v67_funds;
create policy v67_funds_read on public.v67_funds
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_has_permission('funds.read')
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);

drop policy if exists v67_funds_insert on public.v67_funds;
create policy v67_funds_insert on public.v67_funds
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);

drop policy if exists v67_funds_update on public.v67_funds;
create policy v67_funds_update on public.v67_funds
for update to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
)
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);

drop policy if exists v67_funds_delete on public.v67_funds;
create policy v67_funds_delete on public.v67_funds
for delete to authenticated
using (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'treasurer'
    and tambon_id = private.v67_profile_tambon()
    and is_central = false
  )
);
