\set ON_ERROR_STOP on

-- Synthetic fixtures only. The workflow runs this against a disposable PostgreSQL service.
insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', '{"app_role":"admin"}', '{"display_name":"RLS Test Admin"}'),
  ('22222222-2222-4222-8222-222222222222', '{"app_role":"registrar"}', '{"display_name":"RLS Test Registrar"}'),
  ('33333333-3333-4333-8333-333333333333', '{"app_role":"auditor"}', '{"display_name":"RLS Test Auditor"}'),
  ('44444444-4444-4444-8444-444444444444', '{"app_role":"executive"}', '{"display_name":"RLS Test Executive"}'),
  ('55555555-5555-4555-8555-555555555555', '{"app_role":"treasurer"}', '{"display_name":"RLS Test Treasurer BanLao"}'),
  ('66666666-6666-4666-8666-666666666666', '{"app_role":"treasurer"}', '{"display_name":"RLS Test Treasurer NongBua"}'),
  ('77777777-7777-4777-8777-777777777777', '{"app_role":"registrar"}', '{"display_name":"RLS Test Registrar PaFaek"}'),
  ('88888888-8888-4888-8888-888888888888', '{"app_role":"registrar"}', '{"display_name":"RLS Test Registrar DonTan"}'),
  ('99999999-9999-4999-8999-999999999999', '{"app_role":"collector"}', '{"display_name":"RLS Test Collector"}'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"app_role":"member"}', '{"display_name":"RLS Test Member"}'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"app_role":"registrar"}', '{"display_name":"RLS Test Registrar NongBua"}');

update public.v67_profiles
set tambon_id = (select id from public.v67_tambons where code = 'BAN_LAO')
where user_id in (
  '22222222-2222-4222-8222-222222222222',
  '55555555-5555-4555-8555-555555555555'
);

update public.v67_profiles
set tambon_id = (select id from public.v67_tambons where code = 'NONG_BUA'),
    permission_overrides = '{"funds.update":true}'::jsonb
where user_id = '66666666-6666-4666-8666-666666666666';

update public.v67_profiles
set tambon_id = (select id from public.v67_tambons where code = 'NONG_BUA')
where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

update public.v67_profiles
set tambon_id = (select id from public.v67_tambons where code = 'PA_FAEK')
where user_id = '77777777-7777-4777-8777-777777777777';

update public.v67_profiles
set tambon_id = (select id from public.v67_tambons where code = 'DON_TAN')
where user_id = '88888888-8888-4888-8888-888888888888';

update public.v67_profiles
set permission_overrides = '{"funds.update":true}'::jsonb
where user_id = '55555555-5555-4555-8555-555555555555';

insert into public.v67_members (first_name, last_name, tambon_id, member_status)
values
  ('Fixture', 'BanLao', (select id from public.v67_tambons where code = 'BAN_LAO'), 'active'),
  ('Fixture', 'BanLao2', (select id from public.v67_tambons where code = 'BAN_LAO'), 'active'),
  ('Fixture', 'NongBua', (select id from public.v67_tambons where code = 'NONG_BUA'), 'active'),
  ('Fixture', 'PaFaek', (select id from public.v67_tambons where code = 'PA_FAEK'), 'active'),
  ('Fixture', 'DonTan', (select id from public.v67_tambons where code = 'DON_TAN'), 'active');

insert into public.v67_funds (fund_code, name, tambon_id, is_central, is_active)
values
  ('RLS-LOCAL-BAN-LAO', 'RLS Test Local Fund BanLao', (select id from public.v67_tambons where code = 'BAN_LAO'), false, true),
  ('RLS-LOCAL-BAN-LAO-2', 'RLS Test Second Local Fund BanLao', (select id from public.v67_tambons where code = 'BAN_LAO'), false, true),
  ('RLS-LOCAL-NONG-BUA', 'RLS Test Local Fund NongBua', (select id from public.v67_tambons where code = 'NONG_BUA'), false, true),
  ('RLS-INACTIVE-BAN-LAO', 'RLS Test Inactive Local Fund BanLao', (select id from public.v67_tambons where code = 'BAN_LAO'), false, false),
  ('RLS-CENTRAL', 'RLS Test Central Fund', null, true, true);

insert into public.v67_member_funds (member_id, fund_id, status)
values
  ((select id from public.v67_members where first_name='Fixture' and last_name='BanLao'),
   (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), 'active'),
  ((select id from public.v67_members where first_name='Fixture' and last_name='NongBua'),
   (select id from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA'), 'active'),
  ((select id from public.v67_members where first_name='Fixture' and last_name='BanLao'),
   (select id from public.v67_funds where fund_code='RLS-CENTRAL'), 'active');

insert into public.v67_applications (application_no, applicant_data, tambon_id, status)
values
  ('RLS-TEST-BAN-LAO', '{"fixture":true}', (select id from public.v67_tambons where code = 'BAN_LAO'), 'submitted'),
  ('RLS-TEST-NONG-BUA', '{"fixture":true}', (select id from public.v67_tambons where code = 'NONG_BUA'), 'submitted'),
  ('RLS-TEST-PA-FAEK', '{"fixture":true}', (select id from public.v67_tambons where code = 'PA_FAEK'), 'submitted'),
  ('RLS-TEST-DON-TAN', '{"fixture":true}', (select id from public.v67_tambons where code = 'DON_TAN'), 'submitted');

-- Registrar sees only members in the assigned tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
  if (select count(*) from public.v67_members) <> 2 then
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
  if (select count(*) from public.v67_members) <> 5 then
    raise exception 'Admin must see members across all tambons';
  end if;
end
$$;
rollback;

-- Treasurer A reads only member-fund links for a local fund in their tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $$
begin
  if (select count(*) from public.v67_member_funds) <> 1 then
    raise exception 'Treasurer must see only same-tambon non-central member-fund links';
  end if;
end
$$;
rollback;

-- Treasurer B sees their own tambon link only.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '66666666-6666-4666-8666-666666666666', true);
do $$
begin
  if (select count(*) from public.v67_member_funds) <> 1 then
    raise exception 'Second Treasurer must see only their assigned tambon member-fund link';
  end if;
end
$$;
rollback;

-- Admin retains cross-tambon and central-fund relationship visibility.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $$
begin
  if (select count(*) from public.v67_member_funds) <> 3 then
    raise exception 'Admin must see all member-fund links including central-fund links';
  end if;
end
$$;
rollback;

-- A scoped Treasurer may change lifecycle status on an in-scope relationship.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $$
declare v_rows integer;
begin
  update public.v67_member_funds
  set status = 'ended'
  where member_id = (select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
    and fund_id = (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Scoped Treasurer must update an in-scope relationship status';
  end if;
end
$$;
rollback;

-- Cross-tambon insert must be denied by WITH CHECK.
begin;
select set_config('test.member_nongbua_id', (select id::text from public.v67_members where first_name='Fixture' and last_name='NongBua'), true);
select set_config('test.fund_nongbua_id', (select id::text from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $v101cross$
begin
  begin
    insert into public.v67_member_funds (member_id, fund_id, status)
    values (
      current_setting('test.member_nongbua_id')::uuid,
      current_setting('test.fund_nongbua_id')::uuid,
      'active'
    );
    raise exception 'Cross-tambon member-fund insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$v101cross$;
rollback;

-- Central-fund relationship writes are Admin-only under the current Treasurer policy.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $$
begin
  begin
    insert into public.v67_member_funds (member_id, fund_id, status)
    values (
      (select id from public.v67_members where first_name='Fixture' and last_name='BanLao'),
      (select id from public.v67_funds where fund_code='RLS-CENTRAL'),
      'active'
    );
    raise exception 'Treasurer central-fund insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$$;
rollback;

-- Known gap detector: current INSERT policy does not reject an inactive fund.
-- The test transaction is rolled back; inactive-fund assignment is not an approved behavior.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $v101gap$
begin
  insert into public.v67_member_funds (member_id, fund_id, status)
  values (
    (select id from public.v67_members where first_name='Fixture' and last_name='BanLao2'),
    (select id from public.v67_funds where fund_code='RLS-INACTIVE-BAN-LAO'),
    'active'
  );
  raise notice 'KNOWN POLICY GAP: scoped Treasurer can link a member to an inactive local fund';
end
$v101gap$;
rollback;

-- Cross-tambon fund reassignment must be denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $$
begin
  begin
    update public.v67_member_funds
    set fund_id = (select id from public.v67_funds where fund_code='RLS-LOCAL-NONG-BUA')
    where member_id = (select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
      and fund_id = (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
    raise exception 'Cross-tambon fund reassignment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end
$$;
rollback;

-- Known gap detector: same-tambon identity reassignment currently passes RLS.
-- This is intentionally rolled back and is NOT an approved business operation.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $$
declare v_rows integer;
begin
  update public.v67_member_funds
  set member_id = (select id from public.v67_members where first_name='Fixture' and last_name='BanLao2')
  where member_id = (select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
    and fund_id = (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO');
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Expected current-policy same-tambon member reassignment gap was not reproduced';
  end if;
  raise notice 'KNOWN POLICY GAP: same-tambon member_id reassignment is currently allowed by RLS';
end
$$;
rollback;

-- Known gap detector: scoped Treasurer can hard-delete an in-scope member-fund link.
-- Also prove the delete emits no row-audit event in the current migration slice.
-- The transaction is rolled back; no persistent fixture or audit data is changed.
begin;
select set_config('test.member_fund_link_id',
  (select id::text from public.v67_member_funds
   where member_id = (select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id = (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), true);
select set_config('test.member_fund_audit_before',
  (select count(*)::text from public.v67_audit_events
   where entity_type='v67_member_funds'
     and entity_id=current_setting('test.member_fund_link_id')), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
do $v101delete$
declare v_rows integer;
begin
  delete from public.v67_member_funds
  where id = current_setting('test.member_fund_link_id')::uuid;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Expected current-policy scoped Treasurer DELETE gap was not reproduced';
  end if;
  raise notice 'KNOWN POLICY GAP: scoped Treasurer can hard-delete a member-fund link';
end
$v101delete$;
reset role;
do $v101delete$
declare v_audit_after bigint;
begin
  select count(*) into v_audit_after
  from public.v67_audit_events
  where entity_type='v67_member_funds'
    and entity_id=current_setting('test.member_fund_link_id');
  if v_audit_after <> current_setting('test.member_fund_audit_before')::bigint then
    raise exception 'Unexpected audit event: current member-fund DELETE path has an audit trigger';
  end if;
  raise notice 'KNOWN POLICY GAP: member-fund DELETE emits no row-audit event';
end
$v101delete$;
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
  if (select count(*) from public.v67_applications) <> 4 then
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

-- Registrar in NongBua sees only the NongBua application.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 1
     or not exists (select 1 from public.v67_applications where application_no='RLS-TEST-NONG-BUA') then
    raise exception 'NongBua Registrar must see only the NongBua application';
  end if;
end
$$;
rollback;

-- Registrar in PaFaek sees only the PaFaek application.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777777', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 1
     or not exists (select 1 from public.v67_applications where application_no='RLS-TEST-PA-FAEK') then
    raise exception 'PaFaek Registrar must see only the PaFaek application';
  end if;
end
$$;
rollback;

-- Registrar in DonTan sees only the DonTan application.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888888', true);
do $$
begin
  if (select count(*) from public.v67_applications) <> 1
     or not exists (select 1 from public.v67_applications where application_no='RLS-TEST-DON-TAN') then
    raise exception 'DonTan Registrar must see only the DonTan application';
  end if;
end
$$;
rollback;

-- Collector and Member do not receive direct application-row access.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999999', true);
do $$ begin
  if (select count(*) from public.v67_applications) <> 0 then
    raise exception 'Collector must not have direct application-row access';
  end if;
end $$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
do $$ begin
  if (select count(*) from public.v67_applications) <> 0 then
    raise exception 'Member must not have direct application-row access';
  end if;
end $$;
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


-- Parent-member DELETE currently cascades through member-fund links.
-- The parent row is audited, but the child relationship has no row-audit trigger.
-- Keep the entire reproduction in a transaction and roll it back.
begin;
select set_config(
  'test.cascade_member_id',
  (select id::text from public.v67_members
   where first_name='Fixture' and last_name='BanLao'),
  true
);
select set_config(
  'test.cascade_link_id',
  (select id::text from public.v67_member_funds
   where member_id = (select id from public.v67_members
                      where first_name='Fixture' and last_name='BanLao')
   order by created_at
   limit 1),
  true
);
select set_config(
  'test.cascade_parent_audit_before',
  (select count(*)::text from public.v67_audit_events
   where entity_type='v67_members'
     and entity_id=current_setting('test.cascade_member_id')
     and action='DELETE'),
  true
);
select set_config(
  'test.cascade_child_audit_before',
  (select count(*)::text from public.v67_audit_events
   where entity_type='v67_member_funds'
     and entity_id=current_setting('test.cascade_link_id')
     and action='DELETE'),
  true
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $v101cascade$
declare
  v_member_id uuid := current_setting('test.cascade_member_id')::uuid;
  v_link_id uuid := current_setting('test.cascade_link_id')::uuid;
  v_parent_audit_after bigint;
  v_child_audit_after bigint;
begin
  if v_member_id is null or v_link_id is null then
    raise exception 'Expected synthetic member and member-fund link fixtures';
  end if;

  delete from public.v67_members where id = v_member_id;

  if exists (select 1 from public.v67_members where id = v_member_id) then
    raise exception 'Admin parent-member DELETE did not remove the synthetic member';
  end if;

  if exists (select 1 from public.v67_member_funds where id = v_link_id) then
    raise exception 'Expected ON DELETE CASCADE to remove the member-fund link';
  end if;

  select count(*) into v_parent_audit_after
  from public.v67_audit_events
  where entity_type='v67_members'
    and entity_id=v_member_id::text
    and action='DELETE';

  select count(*) into v_child_audit_after
  from public.v67_audit_events
  where entity_type='v67_member_funds'
    and entity_id=v_link_id::text
    and action='DELETE';

  if v_parent_audit_after <> current_setting('test.cascade_parent_audit_before')::bigint + 1 then
    raise exception 'Expected the parent member DELETE to emit one attributed audit event';
  end if;

  if v_child_audit_after <> current_setting('test.cascade_child_audit_before')::bigint then
    raise exception 'Expected current cascade gap: child relationship DELETE has no row-audit event';
  end if;

  raise notice 'KNOWN GAP CONFIRMED: Admin parent DELETE cascades member-fund history without a child audit event';
end
$v101cascade$;
rollback;


-- V101.35 dependency matrix: exercise every confirmed member ON DELETE CASCADE.
-- All rows are synthetic, created in this disposable PostgreSQL test, and rolled back.
begin;
insert into public.v67_members (first_name, last_name, tambon_id, member_status)
values ('Fixture', 'CascadeMatrix', (select id from public.v67_tambons where code='BAN_LAO'), 'active');
select set_config('test.cascade_matrix_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='CascadeMatrix'), true);

insert into public.v67_member_funds (member_id, fund_id, status)
values (current_setting('test.cascade_matrix_member_id')::uuid,
        (select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), 'active');
insert into public.v67_member_beneficiaries (member_id, full_name)
values (current_setting('test.cascade_matrix_member_id')::uuid, 'Synthetic Cascade Beneficiary');
insert into public.v67_documents (member_id, document_type, storage_path)
values (current_setting('test.cascade_matrix_member_id')::uuid, 'test', 'ephemeral/cascade-matrix');
insert into public.v67_member_requests (member_id, request_type, request_data)
values (current_setting('test.cascade_matrix_member_id')::uuid, 'test', '{"fixture":true}'::jsonb);
insert into public.v67_notification_outbox (recipient_member_id, channel, title, body)
values (current_setting('test.cascade_matrix_member_id')::uuid, 'in_app', 'Synthetic test', 'Synthetic test');
insert into public.v67_member_portal_credentials (member_id, pin_salt, pin_hash)
values (current_setting('test.cascade_matrix_member_id')::uuid, 'test-salt', 'test-hash');
insert into public.v67_member_portal_sessions (member_id, token_hash, expires_at)
values (current_setting('test.cascade_matrix_member_id')::uuid, 'cascade-matrix-session-token', now() + interval '1 hour');

select set_config('test.cascade_matrix_child_audit_before',
  (select count(*)::text from public.v67_audit_events
   where entity_type = any(array[
     'v67_member_funds','v67_member_beneficiaries','v67_documents',
     'v67_member_requests','v67_notification_outbox',
     'v67_member_portal_credentials','v67_member_portal_sessions'
   ])), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $v101matrix$
declare
  v_member_id uuid := current_setting('test.cascade_matrix_member_id')::uuid;
  v_child_audit_after bigint;
begin
  delete from public.v67_members where id = v_member_id;

  if exists (select 1 from public.v67_members where id = v_member_id) then
    raise exception 'Synthetic cascade-matrix parent member was not deleted';
  end if;

  if exists (select 1 from public.v67_member_funds where member_id = v_member_id)
     or exists (select 1 from public.v67_member_beneficiaries where member_id = v_member_id)
     or exists (select 1 from public.v67_documents where member_id = v_member_id)
     or exists (select 1 from public.v67_member_requests where member_id = v_member_id)
     or exists (select 1 from public.v67_notification_outbox where recipient_member_id = v_member_id)
     or exists (select 1 from public.v67_member_portal_credentials where member_id = v_member_id)
     or exists (select 1 from public.v67_member_portal_sessions where member_id = v_member_id) then
    raise exception 'One or more of the seven expected ON DELETE CASCADE dependents remain';
  end if;

  select count(*) into v_child_audit_after
  from public.v67_audit_events
  where entity_type = any(array[
    'v67_member_funds','v67_member_beneficiaries','v67_documents',
    'v67_member_requests','v67_notification_outbox',
    'v67_member_portal_credentials','v67_member_portal_sessions'
  ]);

  if v_child_audit_after <> current_setting('test.cascade_matrix_child_audit_before')::bigint then
    raise exception 'Unexpected child audit event count change during cascade';
  end if;

  if not exists (
    select 1 from public.v67_audit_events
    where entity_type='v67_members'
      and entity_id=v_member_id::text
      and action='DELETE'
      and actor_id='11111111-1111-4111-8111-111111111111'
  ) then
    raise exception 'Parent member DELETE must emit an attributed audit event';
  end if;

  raise notice 'KNOWN GAP CONFIRMED: all seven dependent rows cascade without individual child audit events';
end
$v101matrix$;
rollback;

-- A NO ACTION member reference must protect application history from parent deletion.
begin;
insert into public.v67_members (first_name, last_name, tambon_id, member_status)
values ('Fixture', 'RestrictHistory', (select id from public.v67_tambons where code='BAN_LAO'), 'active');
select set_config('test.restrict_history_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='RestrictHistory'), true);
insert into public.v67_applications (application_no, applicant_member_id, applicant_data, tambon_id, status)
values ('RLS-RESTRICT-HISTORY', current_setting('test.restrict_history_member_id')::uuid,
        '{"fixture":true}'::jsonb, (select id from public.v67_tambons where code='BAN_LAO'), 'submitted');
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $v101restrict$
declare
  v_member_id uuid := current_setting('test.restrict_history_member_id')::uuid;
begin
  begin
    delete from public.v67_members where id = v_member_id;
    raise exception 'Parent DELETE unexpectedly removed a member referenced by application history';
  exception when foreign_key_violation then
    null;
  end;

  if not exists (select 1 from public.v67_members where id = v_member_id)
     or not exists (select 1 from public.v67_applications
                    where application_no='RLS-RESTRICT-HISTORY'
                      and applicant_member_id=v_member_id) then
    raise exception 'NO ACTION application reference did not preserve member and application history';
  end if;
end
$v101restrict$;
rollback;
