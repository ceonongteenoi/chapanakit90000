-- Synthetic-only pre-migration fixture for V103.66. No personal data.
insert into public.v67_funds(id, legacy_id, fund_code, name, is_active)
values
 ('a0366000-0000-4000-8000-000000000001','F1','V10366-CENTRAL','Fixture central',true),
 ('a0366000-0000-4000-8000-000000000002','F2','V10366-LOCAL','Fixture local membership',true),
 ('a0366000-0000-4000-8000-000000000005','F5','V10366-WELFARE','Fixture collection-only',true),
 ('a0366000-0000-4000-8000-000000000006','DUPLICATE-KEY','V10366-DUP-A','Fixture ambiguous A',true),
 ('a0366000-0000-4000-8000-000000000007','V10366-DUP-B','DUPLICATE-KEY','Fixture ambiguous B',true)
on conflict (id) do nothing;

insert into public.v67_applications(id, legacy_id, application_no, applicant_data, status)
values
 ('a0366000-0000-4000-8000-000000000101','v10366-app-multi','V10366-APP-MULTI',
  '{"funds":["F1","F2","F5","MISSING-KEY","DUPLICATE-KEY"]}'::jsonb,'submitted'),
 ('a0366000-0000-4000-8000-000000000102','v10366-app-duplicate','V10366-APP-DUPLICATE',
  '{"funds":["F1","F1"]}'::jsonb,'submitted'),
 ('a0366000-0000-4000-8000-000000000103','v10366-app-malformed','V10366-APP-MALFORMED',
  '{"funds":"F1"}'::jsonb,'submitted'),
 ('a0366000-0000-4000-8000-000000000104','v10366-app-malformed-item','V10366-APP-MALFORMED-ITEM',
  '{"funds":["F1",7,null,{}]}'::jsonb,'submitted')
on conflict (id) do nothing;
