
drop policy if exists v67_member_funds_write on public.v67_member_funds;
create policy v67_member_funds_insert on public.v67_member_funds
for insert to authenticated
with check (private.v67_profile_role() in ('admin','treasurer'));
create policy v67_member_funds_update on public.v67_member_funds
for update to authenticated
using (private.v67_profile_role() in ('admin','treasurer'))
with check (private.v67_profile_role() in ('admin','treasurer'));
create policy v67_member_funds_delete on public.v67_member_funds
for delete to authenticated
using (private.v67_profile_role() in ('admin','treasurer'));
create index if not exists v67_app_settings_updated_by_idx
on public.v67_app_settings(updated_by);
