
create or replace function private.v67_redact_legacy_json(p_value jsonb)
returns jsonb
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  result jsonb;
begin
  if p_value is null then return null; end if;
  if jsonb_typeof(p_value) = 'object' then
    select coalesce(jsonb_object_agg(key, private.v67_redact_legacy_json(value)), '{}'::jsonb)
      into result
    from jsonb_each(p_value)
    where lower(key) !~ '(idc|id.?card|citizen|national|bank.?account|account.?no|password|secret|token|signature|^sig$|^card$|photo|image|document|^docs$|file)';
    return result;
  elsif jsonb_typeof(p_value) = 'array' then
    select coalesce(jsonb_agg(private.v67_redact_legacy_json(value)), '[]'::jsonb)
      into result
    from jsonb_array_elements(p_value);
    return result;
  else
    return p_value;
  end if;
end;
$$;

with src as (
 select e from public.kv k cross join lateral jsonb_array_elements(k.data)e where k.key='apps'
)
insert into public.v67_applications
 (legacy_id,application_no,applicant_data,tambon_id,status,submitted_at,decided_at,decision_note,created_at,updated_at)
select
 e->>'id',nullif(e->>'no',''),
 private.v67_redact_legacy_json(e->'data'),
 t.id,
 case e->>'status'
   when 'approved' then 'approved'
   when 'rejected' then 'rejected'
   when 'draft' then 'draft'
   when 'withdrawn' then 'cancelled'
   else 'submitted'
 end,
 coalesce(nullif(e->>'createdAt','')::timestamptz,now()),
 case when e->>'status' in ('approved','rejected','returned','withdrawn')
      then coalesce(nullif(e->>'updatedAt','')::timestamptz,nullif(e->>'createdAt','')::timestamptz) end,
 nullif(e->>'decision',''),
 coalesce(nullif(e->>'createdAt','')::timestamptz,now()),
 coalesce(nullif(e->>'updatedAt','')::timestamptz,now())
from src
left join public.v67_tambons t on t.name=src.e->'data'->>'tambon'
on conflict (legacy_id) do update set
 application_no=excluded.application_no,applicant_data=excluded.applicant_data,
 tambon_id=excluded.tambon_id,status=excluded.status,submitted_at=excluded.submitted_at,
 decided_at=excluded.decided_at,decision_note=excluded.decision_note,updated_at=now();

with src as (
 select e from public.kv k cross join lateral jsonb_array_elements(k.data)e where k.key='claims'
)
insert into public.v67_claims
 (legacy_id,claim_no,member_id,fund_id,tambon_id,death_date,cause_code,
  requested_amount,approved_amount,claim_status,submitted_at,approved_at,paid_at,notes,created_at,updated_at)
select
 e->>'id',nullif(e->>'no',''),m.id,f.id,m.tambon_id,
 (e->>'deathDate')::date,nullif(e->>'cause',''),
 coalesce(nullif(e->>'approved','')::numeric,0),
 nullif(e->>'approved','')::numeric,
 case e->>'status' when 'verified' then 'under_review'
   when 'submitted' then 'submitted' when 'approved' then 'approved'
   when 'paid' then 'paid' when 'rejected' then 'rejected' else 'draft' end,
 coalesce(nullif(e->>'createdAt','')::timestamptz,now()),
 case when e->>'status' in ('approved','paid') then coalesce(nullif(e->>'createdAt','')::timestamptz,now()) end,
 case when e->>'status'='paid' then nullif(e->'payout'->>'date','')::timestamptz end,
 case when nullif(e->>'approved','') is null
      then 'นำเข้าจากข้อมูลทดสอบเดิม: ไม่พบยอดคำขอเป็นตัวเลข ต้องตรวจสอบก่อนอนุมัติหรือจ่าย'
      else nullif(e->>'override','') end,
 coalesce(nullif(e->>'createdAt','')::timestamptz,now()),now()
from src
join public.v67_members m on m.legacy_id=e->>'memberId'
left join public.v67_funds f on f.fund_code=case e->>'fundId'
  when 'F1' then 'CENTRAL' when 'F2' then 'BAN_LAO'
  when 'F3' then 'NONG_BUA' when 'F4' then 'PA_FAEK' else null end
on conflict (legacy_id) do update set
 claim_no=excluded.claim_no,member_id=excluded.member_id,fund_id=excluded.fund_id,
 tambon_id=excluded.tambon_id,death_date=excluded.death_date,cause_code=excluded.cause_code,
 requested_amount=excluded.requested_amount,approved_amount=excluded.approved_amount,
 claim_status=excluded.claim_status,submitted_at=excluded.submitted_at,
 approved_at=excluded.approved_at,paid_at=excluded.paid_at,notes=excluded.notes,updated_at=now();

insert into public.v67_claim_beneficiaries
 (claim_id,full_name,relationship,id_card_hash,bank_name,created_at)
select c.id, e->>'beneName',nullif(e->>'beneRel',''),
 case when length(regexp_replace(coalesce(e->>'beneIdc',''),'[^0-9]','','g'))=13
      then encode(extensions.digest(regexp_replace(e->>'beneIdc','[^0-9]','','g'),'sha256'),'hex') end,
 nullif(e->>'bank',''),
 coalesce(nullif(e->>'createdAt','')::timestamptz,now())
from public.kv k
cross join lateral jsonb_array_elements(k.data)e
join public.v67_claims c on c.legacy_id=e->>'id'
where k.key='claims' and nullif(e->>'beneName','') is not null
  and not exists(select 1 from public.v67_claim_beneficiaries b where b.claim_id=c.id);
