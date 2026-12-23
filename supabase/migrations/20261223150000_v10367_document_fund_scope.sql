-- V103.67 candidate: derive document visibility from exact parent-to-fund relationships.
-- Requires V103.60 Treasurer assignments and V103.66 application/fund junction.
-- No Storage object is readable to scoped staff unless its exact bucket/path has one metadata row.

create table if not exists private.v67_document_funds (
  document_id uuid not null references public.v67_documents(id) on delete cascade,
  fund_id uuid not null references public.v67_funds(id) on delete restrict,
  source_parent text not null check (source_parent in ('application','claim','member')),
  linked_at timestamptz not null default now(),
  primary key (document_id, fund_id)
);
create index if not exists v67_document_funds_fund_idx
  on private.v67_document_funds(fund_id, document_id);
alter table private.v67_document_funds enable row level security;

create table if not exists private.v67_document_fund_issues (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.v67_documents(id) on delete cascade,
  issue_code text not null check (issue_code in ('missing_parent_fund','ambiguous_member_funds','unmapped_application_funds')),
  detected_at timestamptz not null default now(),
  unique (document_id, issue_code)
);
alter table private.v67_document_fund_issues enable row level security;
revoke all on private.v67_document_funds, private.v67_document_fund_issues
  from public, anon, authenticated;
grant all on private.v67_document_funds, private.v67_document_fund_issues to service_role;

-- Backfill from canonical parent relationships only. No tambon, filename, or path inference.
insert into private.v67_document_funds(document_id, fund_id, source_parent)
select d.id, c.fund_id, 'claim'
from public.v67_documents d
join public.v67_claims c on c.id = d.claim_id
where d.claim_id is not null and c.fund_id is not null
on conflict do nothing;

insert into private.v67_document_funds(document_id, fund_id, source_parent)
select d.id, af.fund_id, 'application'
from public.v67_documents d
join public.v67_application_funds af on af.application_id = d.application_id
where d.application_id is not null
on conflict do nothing;

with member_counts as (
  select d.id as document_id, count(mf.fund_id) as fund_count,
         (array_agg(mf.fund_id order by mf.fund_id))[1] as fund_id
  from public.v67_documents d
  left join public.v67_member_funds mf
    on mf.member_id = d.member_id and mf.status = 'active'
  where d.member_id is not null
  group by d.id
)
insert into private.v67_document_funds(document_id, fund_id, source_parent)
select document_id, fund_id, 'member'
from member_counts where fund_count = 1
on conflict do nothing;

insert into private.v67_document_fund_issues(document_id, issue_code)
select d.id, 'missing_parent_fund'
from public.v67_documents d
where (d.claim_id is not null and not exists (
        select 1 from private.v67_document_funds x where x.document_id=d.id))
   or (d.application_id is not null and not exists (
        select 1 from private.v67_document_funds x where x.document_id=d.id))
   or (d.member_id is not null and not exists (
        select 1 from public.v67_member_funds mf
        where mf.member_id=d.member_id and mf.status='active'))
on conflict do nothing;

insert into private.v67_document_fund_issues(document_id, issue_code)
select d.id, 'unmapped_application_funds'
from public.v67_documents d
where d.application_id is not null
  and not exists (select 1 from private.v67_document_funds x where x.document_id=d.id)
on conflict do nothing;

insert into private.v67_document_fund_issues(document_id, issue_code)
select d.id, 'ambiguous_member_funds'
from public.v67_documents d
where d.member_id is not null
  and (select count(*) from public.v67_member_funds mf
       where mf.member_id=d.member_id and mf.status='active') > 1
on conflict do nothing;

create or replace function private.v67_refresh_document_fund_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
  v_fund_id uuid;
begin
  delete from private.v67_document_funds where document_id = new.id;
  delete from private.v67_document_fund_issues where document_id = new.id;

  if new.claim_id is not null then
    select c.fund_id into v_fund_id from public.v67_claims c where c.id = new.claim_id;
    if v_fund_id is null then
      insert into private.v67_document_fund_issues(document_id,issue_code)
      values (new.id,'missing_parent_fund') on conflict do nothing;
    else
      insert into private.v67_document_funds(document_id,fund_id,source_parent)
      values (new.id,v_fund_id,'claim') on conflict do nothing;
    end if;
  elsif new.application_id is not null then
    insert into private.v67_document_funds(document_id,fund_id,source_parent)
    select new.id,af.fund_id,'application'
    from public.v67_application_funds af
    where af.application_id = new.application_id
    on conflict do nothing;
    if not exists (select 1 from private.v67_document_funds x where x.document_id=new.id) then
      insert into private.v67_document_fund_issues(document_id,issue_code)
      values (new.id,'unmapped_application_funds') on conflict do nothing;
    end if;
  elsif new.member_id is not null then
    select count(*), (array_agg(mf.fund_id order by mf.fund_id))[1]
      into v_count, v_fund_id
    from public.v67_member_funds mf
    where mf.member_id = new.member_id and mf.status = 'active';
    if v_count = 1 then
      insert into private.v67_document_funds(document_id,fund_id,source_parent)
      values (new.id,v_fund_id,'member') on conflict do nothing;
    elsif v_count > 1 then
      insert into private.v67_document_fund_issues(document_id,issue_code)
      values (new.id,'ambiguous_member_funds') on conflict do nothing;
    else
      insert into private.v67_document_fund_issues(document_id,issue_code)
      values (new.id,'missing_parent_fund') on conflict do nothing;
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function private.v67_refresh_document_fund_links() from public, anon, authenticated;

-- Rebuild document links whenever a canonical parent relationship changes.
create or replace function private.v67_touch_documents_for_parent(
  p_parent_type text,
  p_parent_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_parent_id is null then return; end if;
  if p_parent_type = 'application' then
    update public.v67_documents set application_id=application_id where application_id=p_parent_id;
  elsif p_parent_type = 'member' then
    update public.v67_documents set member_id=member_id where member_id=p_parent_id;
  elsif p_parent_type = 'claim' then
    update public.v67_documents set claim_id=claim_id where claim_id=p_parent_id;
  end if;
end;
$function$;
revoke all on function private.v67_touch_documents_for_parent(text,uuid) from public, anon, authenticated;

create or replace function private.v67_refresh_application_document_links()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if tg_op <> 'INSERT' then
    perform private.v67_touch_documents_for_parent('application',old.application_id);
  end if;
  if tg_op <> 'DELETE' then
    perform private.v67_touch_documents_for_parent('application',new.application_id);
  end if;
  return null;
end;
$function$;
revoke all on function private.v67_refresh_application_document_links() from public, anon, authenticated;

create or replace function private.v67_refresh_member_document_links()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if tg_op <> 'INSERT' then
    perform private.v67_touch_documents_for_parent('member',old.member_id);
  end if;
  if tg_op <> 'DELETE' then
    perform private.v67_touch_documents_for_parent('member',new.member_id);
  end if;
  return null;
end;
$function$;
revoke all on function private.v67_refresh_member_document_links() from public, anon, authenticated;

create or replace function private.v67_refresh_claim_document_links()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  perform private.v67_touch_documents_for_parent('claim',new.id);
  return null;
end;
$function$;
revoke all on function private.v67_refresh_claim_document_links() from public, anon, authenticated;

drop trigger if exists v67_application_funds_refresh_document_links on public.v67_application_funds;
create trigger v67_application_funds_refresh_document_links
after insert or update or delete on public.v67_application_funds
for each row execute function private.v67_refresh_application_document_links();

drop trigger if exists v67_member_funds_refresh_document_links on public.v67_member_funds;
create trigger v67_member_funds_refresh_document_links
after insert or update or delete on public.v67_member_funds
for each row execute function private.v67_refresh_member_document_links();

drop trigger if exists v67_claims_refresh_document_links on public.v67_claims;
create trigger v67_claims_refresh_document_links
after update of fund_id on public.v67_claims
for each row execute function private.v67_refresh_claim_document_links();

drop trigger if exists v67_documents_refresh_fund_links on public.v67_documents;
create trigger v67_documents_refresh_fund_links
after insert or update of member_id, application_id, claim_id
on public.v67_documents
for each row execute function private.v67_refresh_document_fund_links();

create or replace function private.v67_document_has_fund_access(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.v67_document_funds df
    where df.document_id = p_document_id
      and private.v67_treasurer_has_fund_access(
        df.fund_id,
        case when df.source_parent = 'claim' then 'claims.read' else 'members.read' end
      )
  );
$function$;
revoke all on function private.v67_document_has_fund_access(uuid) from public, anon;
grant execute on function private.v67_document_has_fund_access(uuid) to authenticated;

create or replace function private.v67_storage_document_read_access(
  p_bucket text,
  p_path text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_doc public.v67_documents%rowtype;
  v_count integer;
begin
  if auth.uid() is null or p_bucket is null or p_path is null then
    return false;
  end if;

  -- Preserve the existing global Admin/Auditor review path, including orphan remediation.
  if private.v67_profile_role() in ('admin','auditor') then
    return true;
  end if;

  select count(*) into v_count
  from public.v67_documents d
  where d.storage_bucket = p_bucket and d.storage_path = p_path;
  if v_count <> 1 then
    return false;
  end if;

  select d.* into v_doc
  from public.v67_documents d
  where d.storage_bucket = p_bucket and d.storage_path = p_path
  limit 1;

  if private.v67_profile_role() = 'registrar'
     and private.v67_has_permission('documents.read')
     and (
       (v_doc.member_id is not null and exists (
         select 1 from public.v67_members m
         where m.id=v_doc.member_id and m.tambon_id=private.v67_profile_tambon()
       ))
       or (v_doc.application_id is not null and exists (
         select 1 from public.v67_applications a
         where a.id=v_doc.application_id and a.tambon_id=private.v67_profile_tambon()
       ))
       or (v_doc.claim_id is not null and exists (
         select 1 from public.v67_claims c
         where c.id=v_doc.claim_id and c.tambon_id=private.v67_profile_tambon()
       ))
     ) then
    return true;
  end if;

  if private.v67_profile_role() = 'treasurer' then
    return exists (
      select 1
      from private.v67_document_funds df
      where df.document_id = v_doc.id
        and private.v67_treasurer_has_fund_access(
          df.fund_id,
          case when df.source_parent = 'claim' then 'claims.read' else 'members.read' end
        )
    );
  end if;
  return false;
end;
$function$;
revoke all on function private.v67_storage_document_read_access(text,text) from public, anon;
grant execute on function private.v67_storage_document_read_access(text,text) to authenticated;

drop policy if exists v67_documents_read on public.v67_documents;
create policy v67_documents_read on public.v67_documents
for select to authenticated
using (
  private.v67_profile_role() = any (array['admin','executive','auditor']::text[])
  or member_id = private.v67_profile_member()
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('documents.read')
    and (
      (member_id is not null and exists (
        select 1 from public.v67_members m
        where m.id=v67_documents.member_id and m.tambon_id=private.v67_profile_tambon()
      ))
      or (application_id is not null and exists (
        select 1 from public.v67_applications a
        where a.id=v67_documents.application_id and a.tambon_id=private.v67_profile_tambon()
      ))
      or (claim_id is not null and exists (
        select 1 from public.v67_claims c
        where c.id=v67_documents.claim_id and c.tambon_id=private.v67_profile_tambon()
      ))
    )
  )
  or (
    private.v67_profile_role() = 'treasurer'
    and private.v67_document_has_fund_access(v67_documents.id)
  )
);

-- Storage object reads require one exact metadata match. Orphan objects stay unreadable to scoped staff.
do $storage_policy$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists docs_read on storage.objects';
    execute 'create policy docs_read on storage.objects for select to authenticated using (bucket_id = ''docs'' and private.v67_storage_document_read_access(bucket_id,name))';
  end if;
end;
$storage_policy$;
