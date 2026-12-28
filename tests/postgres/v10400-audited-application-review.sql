-- V104.00: audited application review RPC contract against canonical V67 schema.
-- Synthetic identities and applications only; execute after full migration replay + V103.95/.96 fixtures.

insert into public.v67_applications(
  id, application_no, applicant_data, tambon_id, status, submitted_at
)
values (
  'a0400000-0000-4000-8000-000000000001',
  'V10400-SYNTHETIC-REVIEW',
  '{
    "prefix":"นาย",
    "first":"Synthetic",
    "last":"Review",
    "idc":"SYNTHETIC-ID-1234",
    "dob":"1990-01-02",
    "phone":"TEST-PHONE-ONLY",
    "addr":"Synthetic test address",
    "moo":"TEST-MOO",
    "tambon":"Synthetic user-supplied tambon",
    "consent":true,
    "health":{"synthetic_condition":true},
    "card":{"dataUrl":"SYNTHETIC-CARD-BLOB"},
    "sig":{"applicant":"SYNTHETIC-SIGNATURE"},
    "beneficiaries":[
      {"prefix":"นาง","name":"Synthetic Beneficiary","rel":"บุตร","age":22,"idc":"SYNTHETIC-BENEFICIARY-ID-9876","phone":"BENEFICIARY-PRIVATE-PHONE"}
    ]
  }'::jsonb,
  (select id from public.v67_tambons where code='NONG_BUA'),
  'submitted',
  now()
)
on conflict (id) do nothing;

insert into public.v67_application_funds(application_id, fund_id, source_fund_key)
select
  'a0400000-0000-4000-8000-000000000001',
  f.id,
  coalesce(f.legacy_id, f.fund_code, 'V10400-SYNTHETIC-FUND')
from public.v67_funds f
where f.is_active is true
  and f.accepts_applications is true
  and f.is_central is false
  and f.tambon_id=(select id from public.v67_tambons where code='NONG_BUA')
order by f.id
limit 1
on conflict (application_id, fund_id) do nothing;

-- Admin can read an application across tambon, even if applications.read is overridden false,
-- matching the first branch of the final V67 application SELECT policy.
update public.v67_profiles
set permission_overrides='{"applications.read":false}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000001';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare
  v jsonb;
  v_app jsonb;
  v_text text;
begin
  v := public.v10400_read_application_review(
    'a0400000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000101',
    'application_review'
  );
  if v->>'ok' <> 'true' then raise exception 'Admin review should be allowed: %', v; end if;
  v_app := v->'application';
  if v_app->>'applicationNo' <> 'V10400-SYNTHETIC-REVIEW' then
    raise exception 'Admin should read the cross-tambon application fixture';
  end if;
  if v_app->'applicant'->>'idLast4' <> '1234' then
    raise exception 'Only the last four applicant ID digits should be returned';
  end if;
  if v_app->'applicant'->>'phone' <> 'TEST-PHONE-ONLY'
     or v_app->'applicant'->>'address' <> 'Synthetic test address'
     or v_app->'applicant'->>'consent' <> 'true' then
    raise exception 'Expected minimal review fields missing';
  end if;
  if jsonb_array_length(v_app->'funds') <> 1 then
    raise exception 'Expected normalized fund junction details';
  end if;
  if jsonb_array_length(v_app->'beneficiaries') <> 1
     or v_app->'beneficiaries'->0->>'name' <> 'นาง Synthetic Beneficiary'
     or v_app->'beneficiaries'->0->>'relationship' <> 'บุตร' then
    raise exception 'Expected minimized beneficiary name/relationship fields';
  end if;
  v_text := v::text;
  if position('SYNTHETIC-ID-1234' in v_text) > 0
     or position('SYNTHETIC-BENEFICIARY-ID-9876' in v_text) > 0
     or position('BENEFICIARY-PRIVATE-PHONE' in v_text) > 0
     or position('SYNTHETIC-CARD-BLOB' in v_text) > 0
     or position('SYNTHETIC-SIGNATURE' in v_text) > 0
     or position('synthetic_condition' in v_text) > 0
     or position('"idc"' in v_text) > 0
     or position('"health"' in v_text) > 0
     or position('"card"' in v_text) > 0
     or position('"sig"' in v_text) > 0 then
    raise exception 'Review DTO leaked raw IDs, beneficiary contact, health, card, or signature payload';
  end if;
end $$;
commit;

update public.v67_profiles
set permission_overrides='{}'::jsonb
where user_id='a0395000-0000-4000-8000-000000000001';

-- Registrar can read only the currently assigned tambon.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000004',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0400000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000102',
    'application_review'
  );
  if v->>'ok' <> 'true' then raise exception 'In-scope Registrar review should succeed: %', v; end if;

  v := public.v10400_read_application_review(
    'a0396000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000103',
    'application_review'
  );
  if v->>'ok' <> 'false' then
    raise exception 'Out-of-scope Registrar must not read another tambon application';
  end if;
end $$;
commit;

-- Explicit applications.read=false denies Registrar.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000003',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0396000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000104',
    'application_review'
  );
  if v->>'ok' <> 'false' then raise exception 'Registrar with explicit false override must be denied'; end if;
end $$;
commit;

-- Treasurer, inactive Registrar, unknown actor, and unsupported purpose are denied.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000007',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0396000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000105',
    'application_review'
  );
  if v->>'ok' <> 'false' then raise exception 'Treasurer must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000008',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0396000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000106',
    'application_review'
  );
  if v->>'ok' <> 'false' then raise exception 'Inactive Registrar must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000099',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0396000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000107',
    'application_review'
  );
  if v->>'ok' <> 'false' then raise exception 'Unknown actor must be denied'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000001',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0396000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000108',
    'unapproved_purpose'
  );
  if v->>'ok' <> 'false' then raise exception 'Unsupported purpose must be denied'; end if;
end $$;
commit;

-- Replays are re-authorized: deactivate the Registrar after an allowed read.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000004',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0400000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000109',
    'application_review'
  );
  if v->>'ok' <> 'true' then raise exception 'First in-scope Registrar review should succeed'; end if;
end $$;
commit;

update public.v67_profiles
set is_active=false
where user_id='a0395000-0000-4000-8000-000000000004';

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0395000-0000-4000-8000-000000000004',true);
do $$
declare v jsonb;
begin
  v := public.v10400_read_application_review(
    'a0400000-0000-4000-8000-000000000001',
    'a0400000-0000-4000-8000-000000000109',
    'application_review'
  );
  if v->>'ok' <> 'false' then raise exception 'Replay after deactivation must be denied'; end if;
end $$;
commit;

-- The audit trail is private; callers cannot read its table or sequence directly.
do $$
begin
  if has_table_privilege('authenticated','private.v10400_application_review_audit','SELECT')
     or has_table_privilege('authenticated','private.v10400_application_review_audit','INSERT')
     or has_table_privilege('authenticated','private.v10400_application_review_audit','UPDATE')
     or has_table_privilege('authenticated','private.v10400_application_review_audit','DELETE') then
    raise exception 'Authenticated unexpectedly has direct review audit access';
  end if;
  if has_sequence_privilege('authenticated','private.v10400_application_review_audit_id_seq','USAGE') then
    raise exception 'Authenticated unexpectedly has review audit sequence access';
  end if;
  if (select count(*) from private.v10400_application_review_audit where outcome='deny') < 5 then
    raise exception 'Expected denial decisions to be recorded';
  end if;
  if not exists (
    select 1 from private.v10400_application_review_audit
    where request_id='a0400000-0000-4000-8000-000000000109' and outcome='allow'
  ) or not exists (
    select 1 from private.v10400_application_review_audit
    where request_id='a0400000-0000-4000-8000-000000000109'
      and outcome='deny' and reason_code='active_profile_required'
  ) then
    raise exception 'Replay must re-authorize and record both allow and deny decisions';
  end if;
end $$;
