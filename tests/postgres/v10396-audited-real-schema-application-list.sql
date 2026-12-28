-- V103.96 disposable integration fixture. Run after V103.95 actor/application fixtures.
-- Every identity and application is synthetic; this file must only run in disposable PostgreSQL.

-- Admin receives a minimized four-tambon list. No raw applicant_data or national ID is returned.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare
  v_result jsonb;
  v_items jsonb;
  v_request uuid := 'a0396000-0000-4000-8000-000000000001';
begin
  v_result := public.v10396_read_application_list(v_request, null, 50, 0);
  if v_result->>'ok' <> 'true' then raise exception 'Admin list request failed: %', v_result; end if;
  v_items := v_result->'items';
  if jsonb_array_length(v_items) <> 4 then
    raise exception 'Admin should see four synthetic applications; got %', jsonb_array_length(v_items);
  end if;
  if (v_items->0) ? 'applicant_data' or (v_items->0) ? 'idc'
     or (v_items->0) ? 'phone' or (v_items->0) ? 'address' then
    raise exception 'List DTO leaked raw or unnecessary applicant fields';
  end if;
  if not ((v_items->0) ? 'applicantName') or not ((v_items->0) ? 'fundCount') then
    raise exception 'List DTO is missing the expected minimal display fields';
  end if;
end $$;
commit;

-- Registrar is restricted to their assigned tambon and cannot request another tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare
  v_result jsonb;
  v_request uuid := 'a0396000-0000-4000-8000-000000000002';
  v_other_tambon uuid;
begin
  v_result := public.v10396_read_application_list(v_request, null, 50, 0);
  if v_result->>'ok' <> 'true' or jsonb_array_length(v_result->'items') <> 1 then
    raise exception 'Registrar must see exactly one in-scope application: %', v_result;
  end if;
  select id into v_other_tambon from public.v67_tambons where code='NONG_BUA';
  v_result := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000003', v_other_tambon, 50, 0
  );
  if v_result->>'ok' <> 'false' or v_result->>'error' <> 'access_denied' then
    raise exception 'Registrar must not request an out-of-scope tambon: %', v_result;
  end if;
end $$;
commit;

-- Explicit false permission override, Treasurer, Executive and Auditor are denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000003',true);
do $$
declare v_result jsonb;
begin
  v_result := public.v10396_read_application_list('a0396000-0000-4000-8000-000000000004', null, 50, 0);
  if v_result->>'ok' <> 'false' then raise exception 'Registrar with deny override must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000007',true);
do $$
declare v_result jsonb;
begin
  v_result := public.v10396_read_application_list('a0396000-0000-4000-8000-000000000005', null, 50, 0);
  if v_result->>'ok' <> 'false' then raise exception 'Treasurer must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000005',true);
do $$
declare v_result jsonb;
begin
  v_result := public.v10396_read_application_list('a0396000-0000-4000-8000-000000000006', null, 50, 0);
  if v_result->>'ok' <> 'false' then raise exception 'Executive must be denied by application read policy contract'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000006',true);
do $$
declare v_result jsonb;
begin
  v_result := public.v10396_read_application_list('a0396000-0000-4000-8000-000000000007', null, 50, 0);
  if v_result->>'ok' <> 'false' then raise exception 'Auditor must be denied by application read policy contract'; end if;
end $$;
commit;

-- Request ID replay must re-check current authorization, not return a cached DTO.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v_result jsonb;
begin
  v_result := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000001', null, 50, 0
  );
  if v_result->>'ok' <> 'true' then raise exception 'Admin same-payload replay should remain readable while authorized'; end if;
end $$;
commit;

update public.v67_profiles set is_active=false
where user_id='a0395000-0000-4000-8000-000000000001';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v_result jsonb;
begin
  v_result := public.v10396_read_application_list(
    'a0396000-0000-4000-8000-000000000001', null, 50, 0
  );
  if v_result->>'ok' <> 'false' then
    raise exception 'Inactive Admin replay must be denied after authorization revocation';
  end if;
end $$;
commit;

-- Internal audit/ledger tables are never directly readable by API roles.
do $$
begin
  if has_table_privilege('authenticated','private.v10396_application_list_audit','SELECT')
     or has_table_privilege('authenticated','private.v10396_application_list_requests','SELECT') then
    raise exception 'authenticated unexpectedly has direct access to private list audit/ledger';
  end if;
  if has_function_privilege('anon',
       'public.v10396_read_application_list(uuid,uuid,integer,integer)','EXECUTE') then
    raise exception 'anon unexpectedly can execute the application list RPC';
  end if;
  if not has_function_privilege('authenticated',
       'public.v10396_read_application_list(uuid,uuid,integer,integer)','EXECUTE') then
    raise exception 'authenticated cannot execute the canonical list RPC';
  end if;
end $$;

-- Verify both allow and deny events were persisted, including the post-deactivation replay denial.
do $$
declare v_allow integer; v_deny integer;
begin
  select count(*) into v_allow from private.v10396_application_list_audit where decision='allow';
  select count(*) into v_deny from private.v10396_application_list_audit where decision='deny';
  if v_allow < 2 then raise exception 'Expected allow audit events; got %', v_allow; end if;
  if v_deny < 5 then raise exception 'Expected deny audit events; got %', v_deny; end if;
  if not exists (
    select 1 from private.v10396_application_list_audit
    where actor_id='a0395000-0000-4000-8000-000000000001'
      and request_id='a0396000-0000-4000-8000-000000000001'
      and decision='deny' and reason_code='active_profile_required'
  ) then raise exception 'Revoked Admin replay denial was not audited'; end if;
end $$;
