-- V103.66 candidate: normalize the many-to-many fund selection on an application.
-- This migration is intentionally isolated on a feature branch; it is not applied to Production.
-- Fund identity is resolved only by exact legacy_id or fund_code matches. No tambon/name inference.
-- Application eligibility is explicit in the database; the collection-only legacy fund F5 is disabled.

alter table public.v67_funds
  add column if not exists accepts_applications boolean not null default true;
update public.v67_funds set accepts_applications = false where legacy_id = 'F5';

create table if not exists public.v67_application_funds (
  application_id uuid not null references public.v67_applications(id) on delete cascade,
  fund_id uuid not null references public.v67_funds(id) on delete restrict,
  source_fund_key text not null,
  linked_at timestamptz not null default now(),
  primary key (application_id, fund_id)
);

create index if not exists v67_application_funds_fund_idx
  on public.v67_application_funds(fund_id);

create table if not exists public.v67_application_fund_mapping_issues (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.v67_applications(id) on delete cascade,
  source_fund_key text,
  issue_code text not null check (issue_code in ('unmapped_fund_key','ambiguous_fund_key','malformed_fund_list','malformed_fund_key','fund_not_application_eligible')),
  detected_at timestamptz not null default now()
);

create unique index if not exists v67_application_fund_mapping_issues_dedupe_idx
  on public.v67_application_fund_mapping_issues
  (application_id, coalesce(source_fund_key, ''), issue_code);

create index if not exists v67_application_fund_mapping_issues_application_idx
  on public.v67_application_fund_mapping_issues(application_id);

alter table public.v67_application_funds enable row level security;
alter table public.v67_application_fund_mapping_issues enable row level security;

-- The tables are server-side staging/index structures only. Do not expose them
-- directly to browser roles until a dedicated application/document scope policy exists.
revoke all on public.v67_application_funds, public.v67_application_fund_mapping_issues
  from public, anon, authenticated;
grant all on public.v67_application_funds, public.v67_application_fund_mapping_issues
  to service_role;

with source_items as (
  select a.id as application_id, item.value #>> '{}' as source_fund_key
  from public.v67_applications a
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(a.applicant_data -> 'funds') = 'array'
      then a.applicant_data -> 'funds' else '[]'::jsonb end
  ) as item(value)
  where jsonb_typeof(item.value) = 'string'
), candidates as (
  select
    s.application_id,
    s.source_fund_key,
    count(distinct f.id) as matched_count,
    count(distinct f.id) filter (where f.accepts_applications) as eligible_count,
    (array_agg(distinct f.id order by f.id) filter (where f.accepts_applications))[1] as candidate_fund_id
  from (select distinct application_id, source_fund_key from source_items) s
  left join public.v67_funds f
    on f.legacy_id = s.source_fund_key
    or f.fund_code = s.source_fund_key
  group by s.application_id, s.source_fund_key
)
insert into public.v67_application_funds(application_id, fund_id, source_fund_key)
select application_id, candidate_fund_id, source_fund_key
from candidates
where matched_count = 1 and eligible_count = 1
on conflict (application_id, fund_id) do nothing;

with source_items as (
  select a.id as application_id, item.value #>> '{}' as source_fund_key
  from public.v67_applications a
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(a.applicant_data -> 'funds') = 'array'
      then a.applicant_data -> 'funds' else '[]'::jsonb end
  ) as item(value)
  where jsonb_typeof(item.value) = 'string'
), candidates as (
  select
    s.application_id,
    s.source_fund_key,
    count(distinct f.id) as matched_count,
    count(distinct f.id) filter (where f.accepts_applications) as eligible_count
  from (select distinct application_id, source_fund_key from source_items) s
  left join public.v67_funds f
    on f.legacy_id = s.source_fund_key
    or f.fund_code = s.source_fund_key
  group by s.application_id, s.source_fund_key
)
insert into public.v67_application_fund_mapping_issues(application_id, source_fund_key, issue_code)
select application_id, source_fund_key,
       case when matched_count = 0 then 'unmapped_fund_key'
            when matched_count = 1 and eligible_count = 0 then 'fund_not_application_eligible'
            else 'ambiguous_fund_key' end
from candidates
where matched_count <> 1 or eligible_count <> 1
on conflict do nothing;

insert into public.v67_application_fund_mapping_issues(application_id, source_fund_key, issue_code)
select distinct a.id, null, 'malformed_fund_key'
from public.v67_applications a
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(a.applicant_data -> 'funds') = 'array'
    then a.applicant_data -> 'funds' else '[]'::jsonb end
) as item(value)
where jsonb_typeof(item.value) <> 'string'
on conflict do nothing;

insert into public.v67_application_fund_mapping_issues(application_id, source_fund_key, issue_code)
select a.id, null, 'malformed_fund_list'
from public.v67_applications a
where a.applicant_data ? 'funds'
  and jsonb_typeof(a.applicant_data -> 'funds') <> 'array'
on conflict do nothing;
