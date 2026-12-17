create policy "deny_member_portal_credentials_client_access" on public.v67_member_portal_credentials
   for all to anon, authenticated using (false) with check (false);
 create policy "deny_member_portal_events_client_access" on public.v67_member_portal_events
   for all to anon, authenticated using (false) with check (false);