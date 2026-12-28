-- V103.95: exercise the final canonical application SELECT policy against the real V67 schema.
-- Synthetic identities and application rows only. Run after all migrations in disposable PostgreSQL.

insert into auth.users(id, raw_app_meta_data, raw_user_meta_data) values
 ('a0395000-0000-4000-8000-000000000001', '{"app_role":"admin"}', '{"display_name":"V10395 Admin Fixture"}'),
 ('a0395000-0000-4000-8000-000000000002', '{"app_role":"registrar"}', '{"display_name":"V10395 Ban Lao Registrar"}'),
 ('a0395000-0000-4000-8000-000000000003', '{"app_role":"registrar"}', '{"display_name":"V10395 Denied Registrar"}'),
 ('a0395000-0000-4000-8000-000000000004', '{"app_role":"registrar"}', '{"display_name":"V10395 Nong Bua Registrar"}'),
 ('a0395000-0000-4000-8000-000000000005', '{"app_role":"executive"}', '{"display_name":"V10395 Executive"}'),
 ('a0395000-0000-4000-8000-000000000006', '{"app_role":"auditor"}', '{"display_name":"V10395 Auditor"}'),
 ('a0395000-0000-4000-8000-000000000007', '{"app_role":"treasurer"}', '{"display_name":"V10395 Treasurer"}'),
 ('a0395000-0000-4000-8000-000000000008', '{"app_role":"registrar"}', '{"display_name":"V10395 Inactive Registrar"}')
on conflict (id) do nothing;

update public.v67_profiles
set app_role='admin', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000001';

update public.v67_profiles
set app_role='registrar', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000002';

update public.v67_profiles
set app_role='registrar', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{"applications.read":false}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000003';

update public.v67_profiles
set app_role='registrar', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='NONG_BUA'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000004';

update public.v67_profiles
set app_role='executive', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000005';

update public.v67_profiles
set app_role='auditor', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000006';

update public.v67_profiles
set app_role='treasurer', is_active=true,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000007';

update public.v67_profiles
set app_role='registrar', is_active=false,
    tambon_id=(select id from public.v67_tambons where code='BAN_LAO'),
    permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000008';

insert into public.v67_applications(application_no, applicant_data, tambon_id, status)
select
  'V10395-' || t.code,
  jsonb_build_object('first','Synthetic','last',t.code),
  t.id,
  'submitted'
from public.v67_tambons t
where t.code in ('BAN_LAO','NONG_BUA','PA_FAEK','DON_TAN')
on conflict (application_no) do nothing;

-- Admin has cross-tambon application visibility.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare n integer;
begin
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 4 then raise exception 'Admin must see all four synthetic tambon applications; got %', n; end if;
end $$;
commit;

-- Registrar sees only the assigned tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare n integer;
begin
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 1 then raise exception 'Registrar must see only assigned tambon applications; got %', n; end if;
  if exists (
    select 1 from public.v67_applications
    where application_no='V10395-NONG_BUA'
  ) then raise exception 'Registrar must not see another tambon application'; end if;
end $$;
commit;

-- Explicit false permission override must deny the Registrar read.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000003',true);
do $$
declare n integer;
begin
  if private.v67_has_permission('applications.read') then
    raise exception 'explicit false override must deny applications.read';
  end if;
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 0 then raise exception 'Registrar with explicit deny override must see no applications'; end if;
end $$;
commit;

-- A Registrar assigned to another tambon sees only that tambon's row.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000004',true);
do $$
declare n integer;
begin
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 1 then raise exception 'Nong Bua Registrar must see exactly one in-scope application'; end if;
end $$;
commit;

-- Executive and Auditor have applications.read in the general permission matrix,
-- but the final application table policy intentionally restricts direct reads to Admin/Registrar.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000005',true);
do $$
declare n integer;
begin
  if not private.v67_has_permission('applications.read') then
    raise exception 'Executive permission matrix fixture changed unexpectedly';
  end if;
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 0 then raise exception 'Executive must remain excluded by final application read policy'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000006',true);
do $$
declare n integer;
begin
  if not private.v67_has_permission('applications.read') then
    raise exception 'Auditor permission matrix fixture changed unexpectedly';
  end if;
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 0 then raise exception 'Auditor must remain excluded by final application read policy'; end if;
end $$;
commit;

-- Treasurer, inactive profiles, and unknown users are denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000007',true);
do $$
declare n integer;
begin
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 0 then raise exception 'Treasurer must not read applications'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000008',true);
do $$
declare n integer;
begin
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 0 then raise exception 'Inactive Registrar must not read applications'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000099',true);
do $$
declare n integer;
begin
  select count(*) into n from public.v67_applications where application_no like 'V10395-%';
  if n <> 0 then raise exception 'Unknown actor must not read applications'; end if;
end $$;
commit;
