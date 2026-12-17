
-- Correct unverified decision timestamp: legacy source has no explicit approval timestamp.
update public.v67_claims set approved_at=null where legacy_id in
 (select e->>'id' from public.kv,jsonb_array_elements(data)e where key='claims')
 and claim_status in ('approved','paid');

with src as (
 select e from public.kv k cross join lateral jsonb_array_elements(k.data)e where k.key='exps'
)
insert into public.v67_expenses
 (legacy_id,expense_no,fund_id,claim_id,amount,payee,expense_type,expense_date,
  status,notes,created_at,updated_at)
select e->>'id',nullif(e->>'no',''),f.id,c.id,
 (e->>'amount')::numeric,nullif(e->>'payee',''),nullif(e->>'type',''),
 (e->>'date')::date,
 case when coalesce((e->>'voided')::boolean,false) then 'voided' else 'paid' end,
 nullif(e->>'note',''),
 coalesce(nullif(e->>'at','')::timestamptz,(e->>'date')::date::timestamptz,now()),now()
from src
left join public.v67_funds f on f.fund_code=case src.e->>'fundId'
 when 'F1' then 'CENTRAL' when 'F2' then 'BAN_LAO'
 when 'F3' then 'NONG_BUA' when 'F4' then 'PA_FAEK' else null end
left join public.v67_claims c on c.legacy_id=src.e->>'claimId'
where (e->>'amount')::numeric>0
on conflict (legacy_id) do update set
 expense_no=excluded.expense_no,fund_id=excluded.fund_id,claim_id=excluded.claim_id,
 amount=excluded.amount,payee=excluded.payee,expense_type=excluded.expense_type,
 expense_date=excluded.expense_date,status=excluded.status,notes=excluded.notes,updated_at=now();

with src as (
 select e from public.kv k cross join lateral jsonb_array_elements(k.data)e where k.key='levies'
)
insert into public.v67_levy_rounds
 (legacy_id,round_no,fund_id,claim_id,amount_per_member,eligible_member_count,
  status,issued_at,notes,created_at)
select e->>'id',nullif(e->>'no',''),f.id,c.id,(e->>'per')::numeric,
 (e->>'members')::integer,
 case e->>'status' when 'closed' then 'closed' when 'open' then 'issued' else 'draft' end,
 nullif(e->>'date','')::timestamptz,nullif(e->>'note',''),
 coalesce(nullif(e->>'date','')::timestamptz,now())
from src
left join public.v67_funds f on f.fund_code='CENTRAL'
left join public.v67_claims c on c.legacy_id=src.e->>'claimId'
on conflict (legacy_id) do update set
 round_no=excluded.round_no,fund_id=excluded.fund_id,claim_id=excluded.claim_id,
 amount_per_member=excluded.amount_per_member,
 eligible_member_count=excluded.eligible_member_count,status=excluded.status,
 issued_at=excluded.issued_at,notes=excluded.notes;
