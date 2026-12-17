
create index if not exists kv_updated_by_idx on public.kv(updated_by);
create index if not exists v67_applications_applicant_member_id_idx on public.v67_applications(applicant_member_id);

-- Collapse overlapping permissive SELECT policies while preserving write access.
drop policy if exists v67_expenses_manage on public.v67_expenses;
drop policy if exists v67_expenses_read on public.v67_expenses;
create policy v67_expenses_read on public.v67_expenses for select to authenticated
 using (private.v67_profile_role() = any(array['admin','executive','auditor','treasurer']));
create policy v67_expenses_insert on public.v67_expenses for insert to authenticated
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_expenses_update on public.v67_expenses for update to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']))
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_expenses_delete on public.v67_expenses for delete to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']));

drop policy if exists v67_funds_manage on public.v67_funds;
drop policy if exists v67_funds_read on public.v67_funds;
create policy v67_funds_read on public.v67_funds for select to authenticated
 using (private.v67_has_permission('funds.read') or private.v67_profile_role() = any(array['admin','executive','treasurer']));
create policy v67_funds_insert on public.v67_funds for insert to authenticated
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_funds_update on public.v67_funds for update to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']))
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_funds_delete on public.v67_funds for delete to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']));

drop policy if exists v67_levy_items_manage on public.v67_levy_items;
drop policy if exists v67_levy_items_read on public.v67_levy_items;
create policy v67_levy_items_read on public.v67_levy_items for select to authenticated
 using (private.v67_profile_role() = any(array['admin','executive','auditor','treasurer'])
        or member_id = private.v67_profile_member());
create policy v67_levy_items_insert on public.v67_levy_items for insert to authenticated
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_levy_items_update on public.v67_levy_items for update to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']))
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_levy_items_delete on public.v67_levy_items for delete to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']));

drop policy if exists v67_levy_rounds_manage on public.v67_levy_rounds;
drop policy if exists v67_levy_rounds_read on public.v67_levy_rounds;
create policy v67_levy_rounds_read on public.v67_levy_rounds for select to authenticated
 using (private.v67_profile_role() = any(array['admin','executive','auditor','treasurer']));
create policy v67_levy_rounds_insert on public.v67_levy_rounds for insert to authenticated
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_levy_rounds_update on public.v67_levy_rounds for update to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']))
 with check (private.v67_profile_role() = any(array['admin','treasurer']));
create policy v67_levy_rounds_delete on public.v67_levy_rounds for delete to authenticated
 using (private.v67_profile_role() = any(array['admin','treasurer']));

drop policy if exists v67_profiles_admin on public.v67_profiles;
drop policy if exists v67_profiles_read on public.v67_profiles;
create policy v67_profiles_read on public.v67_profiles for select to authenticated
 using (user_id = (select auth.uid()) or private.v67_profile_role() = any(array['admin','executive']));
create policy v67_profiles_insert on public.v67_profiles for insert to authenticated
 with check (private.v67_profile_role() = 'admin');
create policy v67_profiles_update on public.v67_profiles for update to authenticated
 using (private.v67_profile_role() = 'admin')
 with check (private.v67_profile_role() = 'admin');
create policy v67_profiles_delete on public.v67_profiles for delete to authenticated
 using (private.v67_profile_role() = 'admin');

drop policy if exists v67_tambons_admin on public.v67_tambons;
drop policy if exists v67_tambons_read on public.v67_tambons;
create policy v67_tambons_read on public.v67_tambons for select to authenticated using (true);
create policy v67_tambons_insert on public.v67_tambons for insert to authenticated
 with check (private.v67_profile_role() = 'admin');
create policy v67_tambons_update on public.v67_tambons for update to authenticated
 using (private.v67_profile_role() = 'admin')
 with check (private.v67_profile_role() = 'admin');
create policy v67_tambons_delete on public.v67_tambons for delete to authenticated
 using (private.v67_profile_role() = 'admin');
