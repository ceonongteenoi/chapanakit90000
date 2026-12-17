drop policy if exists kv_read on public.kv;
create policy kv_read
on public.kv
for select to authenticated
using (private.v67_profile_role() = 'admin');

drop policy if exists kv_insert on public.kv;
create policy kv_insert
on public.kv
for insert to authenticated
with check (private.v67_profile_role() = 'admin');

drop policy if exists kv_update on public.kv;
create policy kv_update
on public.kv
for update to authenticated
using (private.v67_profile_role() = 'admin')
with check (private.v67_profile_role() = 'admin');

drop policy if exists kv_delete on public.kv;
create policy kv_delete
on public.kv
for delete to authenticated
using (private.v67_profile_role() = 'admin');

drop policy if exists v67_app_settings_read on public.v67_app_settings;
create policy v67_app_settings_read
on public.v67_app_settings
for select to authenticated
using (private.v67_profile_role() is not null);