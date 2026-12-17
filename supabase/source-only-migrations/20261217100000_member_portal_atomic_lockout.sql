-- Serialize member portal failed-attempt counters in PostgreSQL.
-- Source-only migration. Do not apply to Production without the staged rollout approval.
create or replace function public.v67_member_portal_record_failed_attempt(p_member_id uuid)
returns table(failed_attempts integer, locked_until timestamptz, is_locked boolean)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_attempts integer;
  v_locked_until timestamptz;
  v_now timestamptz := clock_timestamp();
begin
  select c.failed_attempts, c.locked_until
    into v_attempts, v_locked_until
    from public.v67_member_portal_credentials as c
   where c.member_id = p_member_id
   for update;

  if not found then
    return query select 0, null::timestamptz, false;
    return;
  end if;

  if v_locked_until is not null and v_locked_until > v_now then
    return query select coalesce(v_attempts, 0), v_locked_until, true;
    return;
  end if;

  if v_locked_until is not null and v_locked_until <= v_now then
    v_attempts := 0;
  end if;

  v_attempts := least(coalesce(v_attempts, 0) + 1, 5);
  v_locked_until := case
    when v_attempts >= 5 then v_now + interval '15 minutes'
    else null
  end;

  update public.v67_member_portal_credentials
     set failed_attempts = v_attempts,
         locked_until = v_locked_until
   where member_id = p_member_id;

  return query select v_attempts, v_locked_until, (v_locked_until is not null);
end;
$$;

create or replace function public.v67_member_portal_record_success(p_member_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_locked_until timestamptz;
begin
  select c.locked_until
    into v_locked_until
    from public.v67_member_portal_credentials as c
   where c.member_id = p_member_id
   for update;

  if not found then
    return false;
  end if;

  if v_locked_until is not null and v_locked_until > clock_timestamp() then
    return false;
  end if;

  update public.v67_member_portal_credentials
     set failed_attempts = 0,
         locked_until = null,
         last_login_at = clock_timestamp()
   where member_id = p_member_id;

  return true;
end;
$$;

revoke all on function public.v67_member_portal_record_failed_attempt(uuid) from public, anon, authenticated;
revoke all on function public.v67_member_portal_record_success(uuid) from public, anon, authenticated;
grant execute on function public.v67_member_portal_record_failed_attempt(uuid) to service_role;
grant execute on function public.v67_member_portal_record_success(uuid) to service_role;

comment on function public.v67_member_portal_record_failed_attempt(uuid) is
  'Atomically increments a member portal failed-authentication counter and locks the credential after five attempts for fifteen minutes.';
comment on function public.v67_member_portal_record_success(uuid) is
  'Atomically clears expired/successful member portal failed-authentication counters and refuses success while a lock is active.';
