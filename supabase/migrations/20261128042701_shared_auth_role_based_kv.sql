
create table if not exists public.kv (
  key text primary key,
  data jsonb not null,
  rev integer not null default 1 check (rev > 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.kv enable row level security;
alter table public.kv force row level security;
revoke all on public.kv from anon, public;
grant select, insert, update, delete on public.kv to authenticated;

create or replace function public.app_role()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select auth.jwt() -> 'app_metadata' ->> 'app_role'), '')
$$;
revoke all on function public.app_role() from public, anon;
grant execute on function public.app_role() to authenticated;

drop policy if exists kv_read on public.kv;
drop policy if exists kv_insert on public.kv;
drop policy if exists kv_update on public.kv;
drop policy if exists kv_delete on public.kv;

create policy kv_read on public.kv for select to authenticated
using (
  public.app_role() = 'admin'
  or (public.app_role() = 'auditor' and key <> 'users')
  or (public.app_role() = 'treasurer' and key in ('members','apps','pays','exps','claims','levies','funds','counters','settings','audit','notes'))
  or (public.app_role() = 'registrar' and key in ('members','apps','claims','funds','counters','settings','audit','notes'))
  or (public.app_role() = 'collector' and key in ('members','pays','funds','counters','settings'))
);

create policy kv_insert on public.kv for insert to authenticated
with check (
  public.app_role() = 'admin'
  or (public.app_role() = 'treasurer' and key in ('pays','exps','levies','counters','audit','notes'))
  or (public.app_role() = 'registrar' and key in ('members','apps','claims','counters','audit','notes'))
  or (public.app_role() = 'collector' and key in ('pays','counters','audit'))
);

create policy kv_update on public.kv for update to authenticated
using (
  public.app_role() = 'admin'
  or (public.app_role() = 'treasurer' and key in ('pays','exps','levies','counters','audit','notes'))
  or (public.app_role() = 'registrar' and key in ('members','apps','claims','counters','audit','notes'))
  or (public.app_role() = 'collector' and key in ('pays','counters','audit'))
)
with check (
  public.app_role() = 'admin'
  or (public.app_role() = 'treasurer' and key in ('pays','exps','levies','counters','audit','notes'))
  or (public.app_role() = 'registrar' and key in ('members','apps','claims','counters','audit','notes'))
  or (public.app_role() = 'collector' and key in ('pays','counters','audit'))
);

create policy kv_delete on public.kv for delete to authenticated
using (public.app_role() = 'admin');

insert into storage.buckets (id, name, public)
values ('docs','docs',false)
on conflict (id) do update set public = false;

drop policy if exists docs_read on storage.objects;
drop policy if exists docs_insert on storage.objects;
drop policy if exists docs_update on storage.objects;
drop policy if exists docs_delete on storage.objects;

create policy docs_read on storage.objects for select to authenticated
using (bucket_id = 'docs' and public.app_role() in ('admin','treasurer','registrar','auditor'));
create policy docs_insert on storage.objects for insert to authenticated
with check (bucket_id = 'docs' and public.app_role() in ('admin','treasurer','registrar'));
create policy docs_update on storage.objects for update to authenticated
using (bucket_id = 'docs' and public.app_role() in ('admin','treasurer','registrar'))
with check (bucket_id = 'docs' and public.app_role() in ('admin','treasurer','registrar'));
create policy docs_delete on storage.objects for delete to authenticated
using (bucket_id = 'docs' and public.app_role() = 'admin');

do $$
begin
  alter publication supabase_realtime add table public.kv;
exception when duplicate_object then null;
end $$;
