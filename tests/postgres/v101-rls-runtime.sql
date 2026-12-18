\set ON_ERROR_STOP on

-- Synthetic fixtures only. The workflow runs this against a disposable PostgreSQL service.
insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', '{"app_role":"admin"}', '{"display_name":"RLS Test Admin"}'),
  ('22222222-2222-4222-8222-222222222222', '{"app_role":"registrar"}', '{"display_name":"RLS Test Registrar"}'),
  ('33333333-3333-4333-8333-333333333333', '{"app_role":"auditor"}', '{"display_name":"RLS Test Auditor"}'),
  ('44444444-4444-4444-8444-444444444444', '{"app_role":"executive"}', '{"display_name":"RLS Test Executive"}');

update public.v67_profiles
set tambon_id = (select id from public.v67_tambons where code = 'BAN_LAO')
where user_id = '22222222-2222-4222-8222-222222222222';

insert into public.v67_members (first_name, last_name, tambon_id, member_status)
values
  ('Fixture', 'BanLao', (select id from public.v67_tambons where code = 'BAN_LAO'), 'active'),
  ('Fixture', 'NongBua', (select id from public.v67_tambons where code = 'NONG_BUA'), 'active');

insert into public.v67_applications (application_no, applicant_data, tambon_id, status)
values
  ('RLS-TEST-BAN-LAO', '{"fixture":true}', (select id from public.v67_tambons where code = 'BAN_LAO'), 'submitted'),
  ('RLS-TEST-NONG-BUA', '{"fixture":true}', (select id from public.v67_tambons where code = 'NONG_BUA'), 'submitted');

-- Registrar sees only members in the assigned tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from public.v67_members) <> 1 then
    raise exception 'Registrar must see only members in the assigned tambon';
  end if;
end
$$;
rollback;

-- Admin retains cross-tambon visibility.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  if (select count(*) from public.v67_members) <> 2 then
    raise exception 'Admin must see members across all tambons';
  end if;
end
$$;
rollback;

-- The final application-read policy allows Admin and scoped Registrar only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 1 then
    raise exception 'Registrar must see only applications in the assigned tambon';
  end if;
end
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 2 then
    raise exception 'Admin must see applications across all tambons';
  end if;
end
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 0 then
    raise exception 'Auditor must not have direct application-row access';
  end if;
end
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 0 then
    raise exception 'Executive must not have direct application-row access';
  end if;
end
$$;
rollback;

-- Inactive staff profile fails closed.
update public.v67_profiles
set is_active = false
where user_id = '22222222-2222-4222-8222-222222222222';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from public.v67_members) <> 0 then
    raise exception 'Inactive Registrar must see no member rows';
  end if;
end
$$;
rollback;

-- A permitted Admin mutation and its audit event commit in the same transaction.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
update public.v67_members
set notes = 'ephemeral-postgres-rls-smoke'
where first_name = 'Fixture' and last_name = 'BanLao';
do $$
begin
  if not exists (
    select 1 from public.v67_audit_events
    where actor_id = '11111111-1111-4111-8111-111111111111'
      and action = 'UPDATE'
      and entity_type = 'v67_members'
  ) then
    raise exception 'Admin member update must emit an attributed audit event';
  end if;
end
$$;
rollback;

-- Authenticated users cannot mutate the audit ledger.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  begin
    update public.v67_audit_events set action = 'TAMPERED'
    where id = (select min(id) from public.v67_audit_events);
    raise exception 'Authenticated role unexpectedly updated the audit ledger';
  exception when insufficient_privilege then
    null;
  end;
end
$$;
rollback;

-- Anonymous role has no table grant, independently of row policies.
begin;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.v67_members;
    raise exception 'Anonymous role unexpectedly read member rows';
  exception when insufficient_privilege then
    null;
  end;
end
$$;
rollback;


-- A failed unit of work must roll back both the business row and its audit event.
-- The inner PL/pgSQL exception block creates a savepoint-like subtransaction.
do $v101$
declare
  v_member_id uuid;
  v_original_notes text;
  v_current_notes text;
  v_audit_before bigint;
  v_audit_after bigint;
begin
  select id, notes into v_member_id, v_original_notes
  from public.v67_members
  where first_name = 'Fixture' and last_name = 'BanLao';

  if v_member_id is null then
    raise exception 'Expected the BanLao synthetic member fixture';
  end if;

  select count(*) into v_audit_before
  from public.v67_audit_events
  where entity_type = 'v67_members'
    and entity_id = v_member_id::text
    and action = 'UPDATE'
    and changed_fields @> array['notes'];

  begin
    update public.v67_members
    set notes = 'must-rollback-with-audit'
    where id = v_member_id;

    if not exists (
      select 1 from public.v67_audit_events
      where entity_type = 'v67_members'
        and entity_id = v_member_id::text
        and action = 'UPDATE'
        and changed_fields @> array['notes']
        and metadata = '{}'::jsonb
    ) then
      raise exception 'Expected the row audit trigger to run before forced rollback';
    end if;

    raise exception 'v101_force_rollback';
  exception when raise_exception then
    if sqlerrm <> 'v101_force_rollback' then
      raise;
    end if;
  end;

  select notes into v_current_notes
  from public.v67_members
  where id = v_member_id;

  select count(*) into v_audit_after
  from public.v67_audit_events
  where entity_type = 'v67_members'
    and entity_id = v_member_id::text
    and action = 'UPDATE'
    and changed_fields @> array['notes'];

  if v_current_notes is distinct from v_original_notes then
    raise exception 'Business row mutation survived the failed unit of work';
  end if;

  if v_audit_after <> v_audit_before then
    raise exception 'Audit event survived the failed unit of work';
  end if;
end
$v101$;

-- End of isolated RLS smoke assertions (kept separate from Production migrations).
