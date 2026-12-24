-- V103.77 runtime security boundary test. Synthetic data only; disposable PostgreSQL CI.

do $$
begin
  if has_function_privilege(
    'authenticated',
    'public.v67_submit_application_atomic(uuid,text,uuid,jsonb,uuid,uuid[])',
    'EXECUTE'
  ) then
    raise exception 'authenticated must not execute the low-level atomic submit RPC directly';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.v67_submit_application_by_legacy_keys(uuid,uuid,jsonb,text,text[])',
    'EXECUTE'
  ) then
    raise exception 'authenticated must retain access to the canonical legacy-key wrapper';
  end if;
end
$$;

-- Verify the direct call is rejected at the PostgreSQL privilege boundary, before function logic.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
begin
  perform public.v67_submit_application_atomic(
    'a0377000-0000-4000-8000-000000000001'::uuid,
    null,
    null,
    '{}'::jsonb,
    'a0377000-0000-4000-8000-000000000002'::uuid,
    array['a0377000-0000-4000-8000-000000000003'::uuid]
  );
  raise exception 'direct atomic RPC call unexpectedly succeeded';
exception
  when insufficient_privilege then null;
end
$$;
rollback;

-- Verify the approved wrapper still works after the internal function's direct grant is removed.
-- This exercises SECURITY DEFINER owner privileges and preserves the caller's auth.uid().
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.v67_submit_application_by_legacy_keys(
  'a0377000-0000-4000-8000-000000000004'::uuid,
  null,
  '{"first":"V10377Runtime","last":"Applicant","idc":"3700501101606","dob":"1970-01-01","consent":true,"readAck":true,"beneficiaries":[{"name":"Synthetic Beneficiary"}]}'::jsonb,
  'บ้านเหล่า',
  array['F2']
);
commit;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
  from public.v67_applications
  where created_by='11111111-1111-4111-8111-111111111111'
    and applicant_data->>'first'='V10377Runtime';
  if v_count <> 1 then
    raise exception 'canonical wrapper must still submit exactly one application';
  end if;
end
$$;
