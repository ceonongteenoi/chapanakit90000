
    create policy v70_sync_operations_client_deny
      on public.v70_sync_operations
      for all
      to anon, authenticated
      using (false)
      with check (false);

    create index if not exists v70_donations_fund_id_idx
      on public.v70_donations (fund_id);
  