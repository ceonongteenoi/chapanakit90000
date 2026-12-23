-- Synthetic-only V103.67 fixtures. Run after the V103.66 fixture and migration.
insert into public.v67_members(id,legacy_id,first_name,last_name,tambon_id,member_status)
values
 ('a0367000-0000-4000-8000-000000000201','v10367-member-single','Fixture','Single',null,'active'),
 ('a0367000-0000-4000-8000-000000000202','v10367-member-multi','Fixture','Multi',null,'active')
on conflict (id) do nothing;

insert into public.v67_member_funds(member_id,fund_id,status)
values
 ('a0367000-0000-4000-8000-000000000201','a0366000-0000-4000-8000-000000000001','active'),
 ('a0367000-0000-4000-8000-000000000202','a0366000-0000-4000-8000-000000000001','active'),
 ('a0367000-0000-4000-8000-000000000202','a0366000-0000-4000-8000-000000000005','active')
on conflict (member_id,fund_id) do nothing;

insert into public.v67_claims(id,legacy_id,claim_no,member_id,fund_id,tambon_id,death_date)
values
 ('a0367000-0000-4000-8000-000000000301','v10367-claim','V10367-CLAIM',
  'a0367000-0000-4000-8000-000000000201','a0366000-0000-4000-8000-000000000001',null,'2026-01-01')
on conflict (id) do nothing;

insert into public.v67_documents(id,member_id,document_type,storage_bucket,storage_path)
values
 ('a0367000-0000-4000-8000-000000000401','a0367000-0000-4000-8000-000000000201','member-single','docs','v10367/member-single.pdf'),
 ('a0367000-0000-4000-8000-000000000402','a0367000-0000-4000-8000-000000000202','member-ambiguous','docs','v10367/member-ambiguous.pdf')
on conflict (id) do nothing;

insert into public.v67_documents(id,application_id,document_type,storage_bucket,storage_path)
values
 ('a0367000-0000-4000-8000-000000000403','a0366000-0000-4000-8000-000000000101','application-multi','docs','v10367/application-multi.pdf'),
 ('a0367000-0000-4000-8000-000000000404','a0366000-0000-4000-8000-000000000103','application-unmapped','docs','v10367/application-unmapped.pdf')
on conflict (id) do nothing;

insert into public.v67_documents(id,claim_id,document_type,storage_bucket,storage_path)
values
 ('a0367000-0000-4000-8000-000000000405','a0367000-0000-4000-8000-000000000301','claim-doc','docs','v10367/claim.pdf')
on conflict (id) do nothing;
