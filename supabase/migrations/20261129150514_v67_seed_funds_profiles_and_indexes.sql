
drop policy if exists v67_documents_read on public.v67_documents;
create policy v67_documents_read on public.v67_documents for select to authenticated
 using (
   private.v67_profile_role() in ('admin','executive','auditor')
   or member_id=private.v67_profile_member()
   or (
     private.v67_profile_role() in ('registrar','treasurer','collector')
     and (
       (member_id is not null and exists(select 1 from public.v67_members m where m.id=member_id and m.tambon_id=private.v67_profile_tambon()))
       or (application_id is not null and exists(select 1 from public.v67_applications a where a.id=application_id and a.tambon_id=private.v67_profile_tambon()))
       or (claim_id is not null and exists(select 1 from public.v67_claims c where c.id=claim_id and c.tambon_id=private.v67_profile_tambon()))
     )
   )
 );

create index if not exists v67_profiles_tambon_idx on public.v67_profiles(tambon_id);
create index if not exists v67_members_created_by_idx on public.v67_members(created_by);
create index if not exists v67_members_updated_by_idx on public.v67_members(updated_by);
create index if not exists v67_applications_tambon_idx on public.v67_applications(tambon_id);
create index if not exists v67_applications_created_by_idx on public.v67_applications(created_by);
create index if not exists v67_applications_updated_by_idx on public.v67_applications(updated_by);
create index if not exists v67_approval_requested_by_idx on public.v67_approval_requests(requested_by);
create index if not exists v67_approval_assigned_to_idx on public.v67_approval_requests(assigned_to);
create index if not exists v67_approval_decided_by_idx on public.v67_approval_requests(decided_by);
create index if not exists v67_audit_actor_idx on public.v67_audit_events(actor_id);
create index if not exists v67_audit_tambon_idx on public.v67_audit_events(tambon_id);
create index if not exists v67_claim_beneficiaries_claim_idx on public.v67_claim_beneficiaries(claim_id);
create index if not exists v67_claims_created_by_idx on public.v67_claims(created_by);
create index if not exists v67_claims_updated_by_idx on public.v67_claims(updated_by);
create index if not exists v67_claims_fund_idx on public.v67_claims(fund_id);
create index if not exists v67_documents_application_idx on public.v67_documents(application_id);
create index if not exists v67_documents_claim_idx on public.v67_documents(claim_id);
create index if not exists v67_documents_uploaded_by_idx on public.v67_documents(uploaded_by);
create index if not exists v67_expenses_approved_by_idx on public.v67_expenses(approved_by);
create index if not exists v67_expenses_claim_idx on public.v67_expenses(claim_id);
create index if not exists v67_expenses_created_by_idx on public.v67_expenses(created_by);
create index if not exists v67_expenses_paid_by_idx on public.v67_expenses(paid_by);
create index if not exists v67_funds_tambon_idx on public.v67_funds(tambon_id);
create index if not exists v67_levy_items_member_idx on public.v67_levy_items(member_id);
create index if not exists v67_levy_items_payment_idx on public.v67_levy_items(payment_id);
create index if not exists v67_levy_rounds_claim_idx on public.v67_levy_rounds(claim_id);
create index if not exists v67_levy_rounds_created_by_idx on public.v67_levy_rounds(created_by);
create index if not exists v67_levy_rounds_fund_idx on public.v67_levy_rounds(fund_id);
create index if not exists v67_member_requests_assigned_idx on public.v67_member_requests(assigned_to);
create index if not exists v67_member_requests_decided_idx on public.v67_member_requests(decided_by);
create index if not exists v67_member_requests_member_idx on public.v67_member_requests(member_id);
create index if not exists v67_notification_member_idx on public.v67_notification_outbox(recipient_member_id);
create index if not exists v67_notification_user_idx on public.v67_notification_outbox(recipient_user_id);
create index if not exists v67_payments_collector_idx on public.v67_payments(collector_id);
create index if not exists v67_payments_voided_by_idx on public.v67_payments(voided_by);

insert into public.v67_funds(legacy_id,fund_code,name,tambon_id,is_central,opening_balance,is_active,notes)
select 'F1','CENTRAL','กองทุนกลาง ฌาปนกิจ 4 ตำบล',null,true,0,true,'เริ่มต้นด้วยยอดศูนย์ รอการตรวจยอดเงินจริง'
where not exists(select 1 from public.v67_funds where legacy_id='F1');
insert into public.v67_funds(legacy_id,fund_code,name,tambon_id,is_central,opening_balance,is_active,notes)
select 'F2','BAN_LAO','กองทุนเสริม บ้านเหล่า',t.id,false,0,true,'เริ่มต้นด้วยยอดศูนย์ รอการตรวจยอดเงินจริง'
from public.v67_tambons t where t.code='BAN_LAO'
and not exists(select 1 from public.v67_funds where legacy_id='F2');
insert into public.v67_funds(legacy_id,fund_code,name,tambon_id,is_central,opening_balance,is_active,notes)
select 'F3','NONG_BUA','กองทุนเสริม หนองบัว',t.id,false,0,true,'เริ่มต้นด้วยยอดศูนย์ รอการตรวจยอดเงินจริง'
from public.v67_tambons t where t.code='NONG_BUA'
and not exists(select 1 from public.v67_funds where legacy_id='F3');
insert into public.v67_funds(legacy_id,fund_code,name,tambon_id,is_central,opening_balance,is_active,notes)
select 'F4','PA_FAEK','กองทุนสวัสดิการ ป่าแฝก-ดอนตาล',t.id,false,0,false,'ปิดกองทุนเดิมตามค่าตั้งต้น; ยอดเริ่มต้นยังไม่ได้นำเข้า'
from public.v67_tambons t where t.code='PA_FAEK'
and not exists(select 1 from public.v67_funds where legacy_id='F4');

insert into public.v67_profiles(user_id,display_name,app_role,is_active)
select u.id, coalesce(u.raw_user_meta_data->>'display_name',u.raw_user_meta_data->>'name'),
       u.raw_app_meta_data->>'app_role', true
from auth.users u
where u.raw_app_meta_data->>'app_active'='true'
  and u.raw_app_meta_data->>'app_role' in ('admin','treasurer','registrar','collector','auditor')
on conflict(user_id) do update set
 app_role=excluded.app_role,
 is_active=excluded.is_active,
 updated_at=now();
