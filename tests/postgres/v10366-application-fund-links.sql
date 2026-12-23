do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.v67_application_funds
  where application_id='a0366000-0000-4000-8000-000000000101'
    and fund_id in ('a0366000-0000-4000-8000-000000000001','a0366000-0000-4000-8000-000000000002');
  if v_count <> 2 then raise exception 'expected exact one-to-many F1/F2 links, got %', v_count; end if;

  select count(*) into v_count from public.v67_application_funds
  where application_id='a0366000-0000-4000-8000-000000000101'
    and fund_id='a0366000-0000-4000-8000-000000000005';
  if v_count <> 0 then raise exception 'collection-only F5 must never be linked to an application'; end if;

  select count(*) into v_count from public.v67_application_fund_mapping_issues
  where application_id='a0366000-0000-4000-8000-000000000101'
    and source_fund_key='F5' and issue_code='fund_not_application_eligible';
  if v_count <> 1 then raise exception 'collection-only fund must be quarantined as application-ineligible'; end if;

  select count(*) into v_count
  from public.v67_application_funds
  where application_id='a0366000-0000-4000-8000-000000000102';
  if v_count <> 1 then raise exception 'duplicate source key should produce one relationship, got %', v_count; end if;

  select count(*) into v_count
  from public.v67_application_fund_mapping_issues
  where application_id='a0366000-0000-4000-8000-000000000101'
    and issue_code='unmapped_fund_key' and source_fund_key='MISSING-KEY';
  if v_count <> 1 then raise exception 'unknown fund key must be quarantined'; end if;

  select count(*) into v_count
  from public.v67_application_fund_mapping_issues
  where application_id='a0366000-0000-4000-8000-000000000101'
    and issue_code='ambiguous_fund_key' and source_fund_key='DUPLICATE-KEY';
  if v_count <> 1 then raise exception 'ambiguous fund key must be quarantined'; end if;

  select count(*) into v_count
  from public.v67_application_fund_mapping_issues
  where application_id='a0366000-0000-4000-8000-000000000103'
    and issue_code='malformed_fund_list';
  if v_count <> 1 then raise exception 'malformed fund list must be quarantined'; end if;

  select count(*) into v_count
  from public.v67_application_funds
  where application_id='a0366000-0000-4000-8000-000000000104';
  if v_count <> 1 then raise exception 'valid string key must be preserved beside malformed array items'; end if;

  select count(*) into v_count
  from public.v67_application_fund_mapping_issues
  where application_id='a0366000-0000-4000-8000-000000000104'
    and issue_code='malformed_fund_key';
  if v_count <> 1 then raise exception 'non-string fund array items must be quarantined'; end if;

  if has_table_privilege('authenticated','public.v67_application_funds','select') then
    raise exception 'browser authenticated role must not read application fund links directly';
  end if;
  if has_table_privilege('authenticated','public.v67_application_fund_mapping_issues','select') then
    raise exception 'browser authenticated role must not read mapping issue rows directly';
  end if;
  if not has_table_privilege('service_role','public.v67_application_funds','select') then
    raise exception 'service_role must read application fund links';
  end if;
  if not has_table_privilege('service_role','public.v67_application_fund_mapping_issues','select') then
    raise exception 'service_role must read mapping issue rows';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.v67_application_funds'::regclass) then
    raise exception 'application fund links must have RLS enabled';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.v67_application_fund_mapping_issues'::regclass) then
    raise exception 'mapping issues must have RLS enabled';
  end if;
end $$;
