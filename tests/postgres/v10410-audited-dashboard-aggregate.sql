-- V104.10: synthetic-only dashboard aggregate tests after V103.95/.96 and V104.00.
-- No production data or credentials are used.

-- Earlier read-RPC fixtures deliberately deactivate this synthetic Registrar; restore it for this isolated test.
update public.v67_profiles
set is_active=true, tambon_id=(select id from public.v67_tambons where code='BAN_LAO'), permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000002';

insert into public.v67_applications(id, application_no, applicant_data, tambon_id, status, created_at)
values
 ('a0410000-0000-4000-8000-000000000001','V10410-DEC-LAST-SECOND','{"first":"Synthetic","idc":"NEVER-RETURN-THIS"}',
  (select id from public.v67_tambons where code='BAN_LAO'),'submitted','2026-12-31 16:59:59+00'),
 ('a0410000-0000-4000-8000-000000000002','V10410-JAN-BANGKOK-START','{"first":"Synthetic","idc":"NEVER-RETURN-THIS"}',
  (select id from public.v67_tambons where code='BAN_LAO'),'under_review','2026-12-31 17:00:00+00'),
 ('a0410000-0000-4000-8000-000000000003','V10410-JAN-UTC-EDGE','{"first":"Synthetic","idc":"NEVER-RETURN-THIS"}',
  (select id from public.v67_tambons where code='NONG_BUA'),'approved','2026-12-31 18:00:00+00'),
 ('a0410000-0000-4000-8000-000000000004','V10410-JAN-MID','{"first":"Synthetic","idc":"NEVER-RETURN-THIS"}',
  (select id from public.v67_tambons where code='BAN_LAO'),'draft','2027-01-15 12:00:00+00'),
 ('a0410000-0000-4000-8000-000000000005','V10410-FEB-START','{"first":"Synthetic","idc":"NEVER-RETURN-THIS"}',
  (select id from public.v67_tambons where code='NONG_BUA'),'rejected','2027-02-01 00:00:00+00')
on conflict (id) do nothing;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v jsonb; v_text text; v_ban jsonb;
begin
  v := public.v10410_read_dashboard_aggregate(
    'a0410000-0000-4000-8000-000000000101','2027-01-01','Asia/Bangkok',null
  );
  if v->>'ok' <> 'true' then raise exception 'Admin aggregate should be allowed: %',v; end if;
  if (v->>'monthlyCount')::integer <> 3 then
    raise exception 'Asia/Bangkok January should include the 17:00 and 18:00 UTC boundary rows; got %',v->>'monthlyCount';
  end if;
  if (v->>'totalCount')::integer < 5 then raise exception 'Admin must see all five V10410 rows'; end if;
  if (v->>'submittedCount')::integer < 1
     or (v->>'underReviewCount')::integer < 1
     or (v->>'approvedCount')::integer < 1
     or (v->>'draftCount')::integer < 1
     or (v->>'rejectedCount')::integer < 1 then
    raise exception 'Canonical status counters missing: %',v;
  end if;
  select item into v_ban from jsonb_array_elements(v->'byTambon') item
  where item->>'tambonName'='บ้านเหล่า';
  if v_ban is null or (v_ban->>'totalCount')::integer < 3 then
    raise exception 'Canonical tambon grouping missing BAN_LAO aggregates';
  end if;
  v_text := v::text;
  if position('NEVER-RETURN-THIS' in v_text)>0
     or position('applicant_data' in v_text)>0
     or position('applicationNo' in v_text)>0
     or position('applicantName' in v_text)>0 then
    raise exception 'Aggregate response leaked applicant or per-application data';
  end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v jsonb;
begin
  v := public.v10410_read_dashboard_aggregate(
    'a0410000-0000-4000-8000-000000000102','2027-01-01','UTC',null
  );
  if v->>'ok' <> 'true' or (v->>'monthlyCount')::integer <> 1 then
    raise exception 'UTC January should count only UTC January rows: %',v;
  end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v jsonb;
begin
  v := public.v10410_read_dashboard_aggregate(
    'a0410000-0000-4000-8000-000000000103','2027-01-01','Asia/Bangkok',
    (select id from public.v67_tambons where code='BAN_LAO')
  );
  if v->>'ok' <> 'true' then raise exception 'Admin tambon filter should be allowed'; end if;
  if exists(select 1 from jsonb_array_elements(v->'byTambon') x where x->>'tambonName'<>'บ้านเหล่า') then
    raise exception 'Admin tambon filter leaked another tambon group';
  end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare v jsonb;
begin
  v := public.v10410_read_dashboard_aggregate(
    'a0410000-0000-4000-8000-000000000104','2027-01-01','Asia/Bangkok',null
  );
  if v->>'ok' <> 'true' then raise exception 'Registrar own-tambon aggregate should succeed: %',v; end if;
  if exists(select 1 from jsonb_array_elements(v->'byTambon') x where x->>'tambonName'<>'บ้านเหล่า') then
    raise exception 'Registrar aggregate escaped current tambon';
  end if;
  v := public.v10410_read_dashboard_aggregate(
    'a0410000-0000-4000-8000-000000000105','2027-01-01','Asia/Bangkok',
    (select id from public.v67_tambons where code='NONG_BUA')
  );
  if v->>'ok' <> 'false' then raise exception 'Registrar must not widen tambon scope'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000003',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000106','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'false' then raise exception 'Registrar false override must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000007',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000107','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'false' then raise exception 'Treasurer must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000005',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000108','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'false' then raise exception 'Executive must be denied by application read policy'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000006',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000109','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'false' then raise exception 'Auditor must be denied by application read policy'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000008',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000110','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'false' then raise exception 'Inactive profile must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000099',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000111','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'false' then raise exception 'Unknown actor must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000112','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'true' then raise exception 'Initial Registrar aggregate should succeed'; end if;
end $$;
commit;

update public.v67_profiles
set tambon_id=(select id from public.v67_tambons where code='NONG_BUA')
where user_id='a0395000-0000-4000-8000-000000000002';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000112','2027-01-01','Asia/Bangkok',null);
  if v->>'ok'<>'true' then raise exception 'Replay must re-authorize current Registrar assignment'; end if;
  if exists(select 1 from jsonb_array_elements(v->'byTambon') x where x->>'tambonName'<>'หนองบัว') then
    raise exception 'Replay returned the stale tambon scope';
  end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$ declare v jsonb; begin
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000113','2027-01-01','Not/AZone',null);
  if v->>'ok'<>'false' then raise exception 'Invalid timezone must be denied'; end if;
  v:=public.v10410_read_dashboard_aggregate('a0410000-0000-4000-8000-000000000114','2200-01-01','UTC',null);
  if v->>'ok'<>'false' then raise exception 'Out-of-range month must be denied'; end if;
end $$;
commit;

do $$
begin
  if has_table_privilege('authenticated','private.v10410_dashboard_aggregate_audit','SELECT')
     or has_table_privilege('authenticated','private.v10410_dashboard_aggregate_audit','INSERT')
     or has_table_privilege('authenticated','private.v10410_dashboard_aggregate_audit','UPDATE')
     or has_table_privilege('authenticated','private.v10410_dashboard_aggregate_audit','DELETE') then
    raise exception 'Authenticated unexpectedly has direct aggregate audit access';
  end if;
  if has_sequence_privilege('authenticated','private.v10410_dashboard_aggregate_audit_id_seq','USAGE') then
    raise exception 'Authenticated unexpectedly has aggregate audit sequence access';
  end if;
  if (select count(*) from private.v10410_dashboard_aggregate_audit where outcome='deny') < 7 then
    raise exception 'Expected denied aggregate requests to be audited';
  end if;
  if (select count(*) from private.v10410_dashboard_aggregate_audit where outcome='allow') < 5 then
    raise exception 'Expected allowed aggregate requests to be audited';
  end if;
  if has_function_privilege('anon','public.v10410_read_dashboard_aggregate(uuid,date,text,uuid)','EXECUTE') then
    raise exception 'Aggregate RPC must not be executable by anon';
  end if;
  if exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    cross join lateral pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
    where n.nspname='public'
      and p.proname='v10410_read_dashboard_aggregate'
      and acl.grantee=0
      and acl.privilege_type='EXECUTE'
  ) then
    raise exception 'Aggregate RPC must not retain PUBLIC EXECUTE';
  end if;
end $$;
