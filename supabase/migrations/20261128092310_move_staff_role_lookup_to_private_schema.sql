
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when u.raw_app_meta_data ->> 'app_active' = 'true'
      and u.raw_app_meta_data ->> 'app_role' in ('admin','treasurer','registrar','auditor','collector')
    then u.raw_app_meta_data ->> 'app_role'
    else ''
  end
  from auth.users as u
  where u.id = (select auth.uid())
$function$;

revoke all on function private.current_app_role() from public;
revoke all on function private.current_app_role() from anon;
grant execute on function private.current_app_role() to authenticated;

create or replace function public.app_role()
returns text
language sql
stable
security invoker
set search_path = ''
as $function$
  select private.current_app_role()
$function$;

revoke all on function public.app_role() from public;
revoke all on function public.app_role() from anon;
grant execute on function public.app_role() to authenticated;
