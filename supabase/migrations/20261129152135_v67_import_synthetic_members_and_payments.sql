
-- v67 one-time import of synthetic legacy test members and payments.
-- Preserve public.kv; do not copy raw national ID values into v67.
with src as (
  select e from public.kv k cross join lateral jsonb_array_elements(k.data) e
  where k.key='members'
),
mapped as (
  select e->>'id' legacy_id, nullif(e->>'code','') member_code,
    nullif(e->>'prefix','') prefix,
    coalesce(nullif(e->>'first',''),'ไม่ระบุ') first_name,
    coalesce(nullif(e->>'last',''),'ไม่ระบุ') last_name,
    regexp_replace(coalesce(e->>'idc',''),'[^0-9]','','g') id_digits,
    nullif(e->>'dob','')::date date_of_birth,
    nullif(e->>'phone','') phone,
    jsonb_build_object('moo',e->'moo','tambon_name',e->'tambon') address,
    t.id tambon_id,
    case e->>'status' when 'ปกติ' then 'active' when 'เสียชีวิต' then 'deceased'
      when 'ตัดสิทธิ์' then 'suspended' when 'เก็บถาวร' then 'archived'
      when 'รออนุมัติ' then 'pending' else 'pending' end member_status,
    nullif(e->>'appliedAt','')::date applied_at,
    nullif(e->>'coverageStart','')::date coverage_start,
    nullif(e->>'deathDate','')::date deceased_at,
    nullif(e->>'notes','') notes,
    coalesce(nullif(e->>'createdAt','')::timestamptz,now()) created_at
  from src left join public.v67_tambons t on t.name=src.e->>'tambon'
)
insert into public.v67_members
 (legacy_id,member_code,prefix,first_name,last_name,id_card_hash,id_card_last4,
  date_of_birth,phone,address,tambon_id,member_status,applied_at,coverage_start,
  deceased_at,notes,created_at,updated_at)
select legacy_id,member_code,prefix,first_name,last_name,
  case when length(id_digits)=13 then encode(extensions.digest(id_digits,'sha256'),'hex') end,
  case when length(id_digits)=13 then right(id_digits,4) end,
  date_of_birth,phone,address,tambon_id,member_status,applied_at,coverage_start,
  deceased_at,notes,created_at,now()
from mapped
on conflict (legacy_id) do update set
 member_code=excluded.member_code,prefix=excluded.prefix,first_name=excluded.first_name,
 last_name=excluded.last_name,id_card_hash=excluded.id_card_hash,
 id_card_last4=excluded.id_card_last4,date_of_birth=excluded.date_of_birth,
 phone=excluded.phone,address=excluded.address,tambon_id=excluded.tambon_id,
 member_status=excluded.member_status,applied_at=excluded.applied_at,
 coverage_start=excluded.coverage_start,deceased_at=excluded.deceased_at,
 notes=excluded.notes,updated_at=now();

with src as (
 select e from public.kv k cross join lateral jsonb_array_elements(k.data)e where k.key='pays'
),
mapped as (
 select e->>'id' legacy_id,nullif(e->>'no','') receipt_no,m.id member_id,f.id fund_id,
  case e->>'type' when 'entry' then 'entry' when 'due' then 'annual_due'
    when 'levy' then 'levy' else 'other' end payment_type,
  nullif(e->>'period','') payment_period,
  nullif(e->>'amount','')::numeric amount,
  nullif(e->>'method','') payment_method,
  case when coalesce((e->>'voided')::boolean,false) then 'voided' else 'paid' end payment_status,
  nullif(e->>'date','')::date::timestamptz paid_at,
  nullif(e->>'note','') notes,
  coalesce(nullif(e->>'at','')::timestamptz,nullif(e->>'date','')::date::timestamptz,now()) created_at
 from src
 left join public.v67_members m on m.legacy_id=src.e->>'memberId'
 left join public.v67_funds f on f.fund_code=case src.e->>'fundId'
   when 'F1' then 'CENTRAL' when 'F2' then 'BAN_LAO'
   when 'F3' then 'NONG_BUA' when 'F4' then 'PA_FAEK' else null end
 where m.id is not null
)
insert into public.v67_payments
 (legacy_id,receipt_no,member_id,fund_id,payment_type,payment_period,amount,
  payment_method,payment_status,paid_at,notes,created_at,updated_at)
select legacy_id,receipt_no,member_id,fund_id,payment_type,payment_period,amount,
 payment_method,payment_status,paid_at,notes,created_at,now()
from mapped where amount>0
on conflict (legacy_id) do update set
 receipt_no=excluded.receipt_no,member_id=excluded.member_id,fund_id=excluded.fund_id,
 payment_type=excluded.payment_type,payment_period=excluded.payment_period,
 amount=excluded.amount,payment_method=excluded.payment_method,
 payment_status=excluded.payment_status,paid_at=excluded.paid_at,
 notes=excluded.notes,updated_at=now();
