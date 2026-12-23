do $$
declare v_count integer;
begin
  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000401'
    and fund_id='a0366000-0000-4000-8000-000000000001' and source_parent='member';
  if v_count <> 1 then raise exception 'single-fund member document must resolve exact fund'; end if;

  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000402';
  if v_count <> 0 then raise exception 'multi-fund member document must fail closed'; end if;

  select count(*) into v_count from private.v67_document_fund_issues
  where document_id='a0367000-0000-4000-8000-000000000402'
    and issue_code='ambiguous_member_funds';
  if v_count <> 1 then raise exception 'ambiguous member document must be quarantined'; end if;

  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000403';
  if v_count <> 2 then raise exception 'application document must inherit all exact application fund links'; end if;

  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000405'
    and fund_id='a0366000-0000-4000-8000-000000000001' and source_parent='claim';
  if v_count <> 1 then raise exception 'claim document must resolve through claim fund_id'; end if;

  select count(*) into v_count from private.v67_document_fund_issues
  where document_id='a0367000-0000-4000-8000-000000000404'
    and issue_code='unmapped_application_funds';
  if v_count <> 1 then raise exception 'unmapped application document must be quarantined'; end if;

  if private.v67_storage_document_read_access('docs','v10367/not-registered.pdf') then
    raise exception 'orphan storage object path must be denied';
  end if;

  if not (select relrowsecurity from pg_class where oid='private.v67_document_funds'::regclass) then
    raise exception 'document fund links must have RLS enabled';
  end if;
  -- Parent relationship changes must refresh the derived document scope immediately.
  update public.v67_member_funds
  set status='inactive'
  where member_id='a0367000-0000-4000-8000-000000000201'
    and fund_id='a0366000-0000-4000-8000-000000000001';
  insert into public.v67_member_funds(member_id,fund_id,status)
  values ('a0367000-0000-4000-8000-000000000201',
          'a0366000-0000-4000-8000-000000000002','active')
  on conflict (member_id,fund_id) do update set status='active';

  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000401'
    and fund_id='a0366000-0000-4000-8000-000000000002';
  if v_count <> 1 then raise exception 'member fund change must refresh document scope'; end if;

  delete from public.v67_application_funds
  where application_id='a0366000-0000-4000-8000-000000000101'
    and fund_id='a0366000-0000-4000-8000-000000000002';
  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000403';
  if v_count <> 1 then raise exception 'application fund change must refresh document scope'; end if;

  update public.v67_claims
  set fund_id='a0366000-0000-4000-8000-000000000002'
  where id='a0367000-0000-4000-8000-000000000301';
  select count(*) into v_count from private.v67_document_funds
  where document_id='a0367000-0000-4000-8000-000000000405'
    and fund_id='a0366000-0000-4000-8000-000000000002';
  if v_count <> 1 then raise exception 'claim fund change must refresh document scope'; end if;

  if has_table_privilege('authenticated','private.v67_document_funds','select') then
    raise exception 'authenticated role must not read private document fund links';
  end if;
end $$;
