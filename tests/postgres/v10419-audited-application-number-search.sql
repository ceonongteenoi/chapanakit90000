-- V104.19: synthetic-only application-number search tests after full migration replay.
-- Searches application_number only. No applicant PII is used as a query or returned.

insert into public.v67_applications(id, application_no, applicant_data, tambon_id, status, submitted_at, created_at)
values
 ('a0419000-0000-4000-8000-000000000001','V10419-BAN-LAO-001','{"first":"Synthetic One","idc":"NEVER-SEARCH-PII"}',
  (select id from public.v67_tambons where code='BAN_LAO'),'submitted','2026-12-29 01:00:00+00','2026-12-29 01:00:00+00'),
 ('a0419000-0000-4000-8000-000000000002','V10419-BAN-LAO-002','{"first":"Synthetic Two","idc":"NEVER-SEARCH-PII"}',
  (select id from public.v67_tambons where code='BAN_LAO'),'under_review','2026-12-29 02:00:00+00','2026-12-29 02:00:00+00'),
 ('a0419000-0000-4000-8000-000000000003','V10419-NONG-BUA-001','{"first":"Synthetic Three","idc":"NEVER-SEARCH-PII"}',
  (select id from public.v67_tambons where code='NONG_BUA'),'approved','2026-12-29 03:00:00+00','2026-12-29 03:00:00+00')
on conflict (id) do nothing;

-- Admin: bounded prefix search across all authorized tambons, with no applicant fields.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v jsonb; v_text text;
begin
  v:=public.v10419_search_applications_by_number(
    'a0419000-0000-4000-8000-000000000101','V10419-',20
  );
  if v->>'ok'<>'true' then raise exception 'Admin search should succeed: %',v; end if;
  if jsonb_array_length(v->'items')<>3 then raise exception 'Admin should see three matching synthetic applications: %',v; end if;
  if (v->>'limit')::integer<>20 then raise exception 'Search limit was not echoed'; end if;
  v_text:=v::text;
  if position('NEVER-SEARCH-PII' in v_text)>0
     or position('Synthetic One' in v_text)>0
     or position('applicant_data' in v_text)>0
     or position('idc' in v_text)>0
     or position('phone' in v_text)>0 then
    raise exception 'Search response leaked applicant-level data: %',v;
  end if;
  if not exists(select 1 from jsonb_array_elements(v->'items') x where x->>'applicationNo'='V10419-BAN-LAO-001') then
    raise exception 'Application number result missing';
  end if;
end $$;
commit;

-- Registrar is scoped to current assignment (NONG_BUA after V104.10 fixture).
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000002',true);
do $$
declare v jsonb;
begin
  v:=public.v10419_search_applications_by_number(
    'a0419000-0000-4000-8000-000000000102','V10419-',20
  );
  if v->>'ok'<>'true' then raise exception 'Registrar search should succeed: %',v; end if;
  if jsonb_array_length(v->'items')<>1 then raise exception 'Registrar must see only one matching current-tambon row: %',v; end if;
  if exists(select 1 from jsonb_array_elements(v->'items') x where x->>'applicationNo'<>'V10419-NONG-BUA-001') then
    raise exception 'Registrar search escaped current tambon scope';
  end if;
  v:=public.v10419_search_applications_by_number(
    'a0419000-0000-4000-8000-000000000103','V10419-BAN-LAO',20
  );
  if jsonb_array_length(v->'items')<>0 then raise exception 'Registrar must not see another tambon application number'; end if;
end $$;
commit;

-- Effective permission override, Treasurer, inactive profile and unknown actor are denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000003',true);
do $$ declare v jsonb; begin
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000104','V10419-',10);
  if v->>'ok'<>'false' then raise exception 'applications.read=false must deny search'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000007',true);
do $$ declare v jsonb; begin
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000105','V10419-',10);
  if v->>'ok'<>'false' then raise exception 'Treasurer must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000008',true);
do $$ declare v jsonb; begin
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000106','V10419-',10);
  if v->>'ok'<>'false' then raise exception 'Inactive profile must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000099',true);
do $$ declare v jsonb; begin
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000107','V10419-',10);
  if v->>'ok'<>'false' then raise exception 'Unknown actor must be denied'; end if;
end $$;
commit;

-- Invalid query syntax/length and excessive limit fail closed and are audited.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$ declare v jsonb; begin
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000108','AB',10);
  if v->>'ok'<>'false' then raise exception 'Too-short query must be denied'; end if;
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000109','V10419%',10);
  if v->>'ok'<>'false' then raise exception 'Wildcard query must be denied'; end if;
  v:=public.v10419_search_applications_by_number('a0419000-0000-4000-8000-000000000110','V10419-',21);
  if v->>'ok'<>'false' then raise exception 'Limit above 20 must be denied'; end if;
end $$;
commit;

do $$
begin
  if has_table_privilege('authenticated','private.v10419_application_search_audit','SELECT')
     or has_table_privilege('authenticated','private.v10419_application_search_audit','INSERT')
     or has_table_privilege('authenticated','private.v10419_application_search_audit','UPDATE')
     or has_table_privilege('authenticated','private.v10419_application_search_audit','DELETE') then
    raise exception 'Authenticated unexpectedly has direct search audit access';
  end if;
  if has_sequence_privilege('authenticated','private.v10419_application_search_audit_id_seq','USAGE') then
    raise exception 'Authenticated unexpectedly has search audit sequence access';
  end if;
  if has_function_privilege('anon','public.v10419_search_applications_by_number(uuid,text,integer)','EXECUTE') then
    raise exception 'Anon must not execute application search RPC';
  end if;
  if has_function_privilege('authenticated','public.v10419_search_applications_by_number(uuid,text,integer)','EXECUTE') is not true then
    raise exception 'Authenticated caller should execute the wrapper RPC';
  end if;
  if (select count(*) from private.v10419_application_search_audit where outcome='deny')<7 then
    raise exception 'Expected denied searches to be audited';
  end if;
  if (select count(*) from private.v10419_application_search_audit where outcome='allow')<3 then
    raise exception 'Expected allowed searches to be audited';
  end if;
end $$;
