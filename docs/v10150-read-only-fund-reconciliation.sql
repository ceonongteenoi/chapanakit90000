-- V101.50 — Read-only fund reconciliation snapshot
-- Run in Supabase SQL Editor using a read-only role/session where possible.
-- This script contains SELECT statements only. It does not update, insert, delete,
-- truncate, alter, or create any database object.
--
-- Purpose:
--   1. Inventory every fund row without assuming which two funds are membership funds.
--   2. Aggregate linked operational records by fund_id.
--   3. Surface NULL fund_id rows separately.
--   4. Keep applications/member counts by tambon separate because applications
--      do not have fund_id in the reviewed schema.
--
-- IMPORTANT:
--   Aggregate counts are not proof of the correct business classification.
--   Do not map, deactivate, merge, rename, or delete funds based on this report.
--   Confirm the three-fund register and stable identifiers with the owner first.

-- A. One row per existing fund, with aggregate related-record counts.
select
  f.id as fund_id,
  f.legacy_id,
  f.fund_code,
  f.name as fund_name,
  f.is_central,
  f.is_active,
  t.code as tambon_code,
  t.name as tambon_name,
  coalesce(mf.member_fund_rows, 0) as member_fund_rows,
  coalesce(mf.active_member_fund_rows, 0) as active_member_fund_rows,
  coalesce(p.payment_rows, 0) as payment_rows,
  coalesce(p.paid_payment_rows, 0) as paid_payment_rows,
  coalesce(p.payment_amount_paid, 0) as payment_amount_paid,
  coalesce(d.donation_rows, 0) as donation_rows,
  coalesce(d.paid_donation_rows, 0) as paid_donation_rows,
  coalesce(d.donation_amount_paid, 0) as donation_amount_paid,
  coalesce(e.expense_rows, 0) as expense_rows,
  coalesce(e.paid_expense_rows, 0) as paid_expense_rows,
  coalesce(e.expense_amount_paid, 0) as expense_amount_paid,
  coalesce(c.claim_rows, 0) as claim_rows,
  coalesce(l.levy_round_rows, 0) as levy_round_rows
from public.v67_funds f
left join public.v67_tambons t on t.id = f.tambon_id
left join lateral (
  select
    count(*) as member_fund_rows,
    count(*) filter (where status = 'active') as active_member_fund_rows
  from public.v67_member_funds x
  where x.fund_id = f.id
) mf on true
left join lateral (
  select
    count(*) as payment_rows,
    count(*) filter (where payment_status = 'paid') as paid_payment_rows,
    coalesce(sum(amount) filter (where payment_status = 'paid'), 0) as payment_amount_paid
  from public.v67_payments x
  where x.fund_id = f.id
) p on true
left join lateral (
  select
    count(*) as donation_rows,
    count(*) filter (where payment_status = 'paid') as paid_donation_rows,
    coalesce(sum(amount) filter (where payment_status = 'paid'), 0) as donation_amount_paid
  from public.v70_donations x
  where x.fund_id = f.id
) d on true
left join lateral (
  select
    count(*) as expense_rows,
    count(*) filter (where status = 'paid') as paid_expense_rows,
    coalesce(sum(amount) filter (where status = 'paid'), 0) as expense_amount_paid
  from public.v67_expenses x
  where x.fund_id = f.id
) e on true
left join lateral (
  select count(*) as claim_rows
  from public.v67_claims x
  where x.fund_id = f.id
) c on true
left join lateral (
  select count(*) as levy_round_rows
  from public.v67_levy_rounds x
  where x.fund_id = f.id
) l on true
order by f.fund_code nulls last, f.legacy_id nulls last, f.id;

-- B. Fund-linked records with no fund_id. These must remain unresolved;
--    do not assign them to a placeholder or infer from member/tambon names.
select 'payments' as source_table, count(*) as rows_without_fund
from public.v67_payments where fund_id is null
union all
select 'donations', count(*)
from public.v70_donations where fund_id is null
union all
select 'expenses', count(*)
from public.v67_expenses where fund_id is null
union all
select 'claims', count(*)
from public.v67_claims where fund_id is null
union all
select 'levy_rounds', count(*)
from public.v67_levy_rounds where fund_id is null;

-- C. Membership links that reference a fund row, grouped by fund identity/status.
select
  f.id as fund_id,
  f.fund_code,
  f.legacy_id,
  f.name as fund_name,
  mf.status as membership_link_status,
  count(*) as link_rows,
  count(distinct mf.member_id) as distinct_members
from public.v67_member_funds mf
join public.v67_funds f on f.id = mf.fund_id
group by f.id, f.fund_code, f.legacy_id, f.name, mf.status
order by f.fund_code nulls last, mf.status;

-- D. Applications and members are grouped by tambon, not assigned to funds here.
--    The reviewed v67_applications schema has tambon_id but no fund_id.
select
  t.code as tambon_code,
  t.name as tambon_name,
  coalesce(a.application_rows, 0) as application_rows,
  coalesce(a.approved_application_rows, 0) as approved_application_rows,
  coalesce(m.member_rows, 0) as member_rows,
  coalesce(m.active_member_rows, 0) as active_member_rows
from public.v67_tambons t
left join lateral (
  select
    count(*) as application_rows,
    count(*) filter (where status = 'approved') as approved_application_rows
  from public.v67_applications x
  where x.tambon_id = t.id
) a on true
left join lateral (
  select
    count(*) as member_rows,
    count(*) filter (where member_status = 'active') as active_member_rows
  from public.v67_members x
  where x.tambon_id = t.id
) m on true
order by t.code;

-- E. Rows with NULL tambon_id that need separate review (not inferred from fund name).
select 'funds' as source_table, count(*) as rows_without_tambon
from public.v67_funds where tambon_id is null
union all
select 'members', count(*)
from public.v67_members where tambon_id is null
union all
select 'applications', count(*)
from public.v67_applications where tambon_id is null
union all
select 'claims', count(*)
from public.v67_claims where tambon_id is null;
