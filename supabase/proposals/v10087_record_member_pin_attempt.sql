-- V100.87 proposal only. Do not apply to the production project.
-- Create a CLI-generated migration only after isolated PostgreSQL concurrency tests pass.
-- The Edge Function calls this RPC with the service-role client only.

begin;

create or replace function public.record_member_pin_attempt(
  p_member_id uuid,
  p_pin_valid boolean
)
returns table (
  accepted boolean,
  locked boolean,
  failed_attempts integer,
  locked_until timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_old_failed_attempts integer;
  v_old_locked_until timestamptz;
  v_now timestamptz;
begin
  if p_member_id is null or p_pin_valid is null then
    raise exception 'member id and PIN result are required'
      using errcode = '22023';
  end if;

  -- Acquire the row lock before taking the timestamp. Concurrent calls wait,
  -- then evaluate against the latest committed credential state.
  select coalesce(c.failed_attempts, 0), c.locked_until
    into v_old_failed_attempts, v_old_locked_until
  from public.v67_member_portal_credentials as c
  where c.member_id = p_member_id
  for update;

  if not found then
    return;
  end if;

  v_now := clock_timestamp();

  update public.v67_member_portal_credentials as c
  set
    failed_attempts = case
      when v_old_locked_until is not null and v_old_locked_until > v_now
        then v_old_failed_attempts
      when p_pin_valid then 0
      when v_old_locked_until is not null and v_old_locked_until <= v_now
        then 1
      else least(v_old_failed_attempts + 1, 5)
    end,
    locked_until = case
      when v_old_locked_until is not null and v_old_locked_until > v_now
        then v_old_locked_until
      when p_pin_valid
        then null
      when (
        case
          when v_old_locked_until is not null and v_old_locked_until <= v_now
            then 1
          else v_old_failed_attempts + 1
        end
      ) >= 5
        then v_now + interval '15 minutes'
      else null
    end,
    last_login_at = case
      when p_pin_valid
        and (v_old_locked_until is null or v_old_locked_until <= v_now)
        then v_now
      else c.last_login_at
    end
  where c.member_id = p_member_id
  returning
    (p_pin_valid and c.locked_until is null),
    (c.locked_until is not null and c.locked_until > v_now),
    c.failed_attempts,
    c.locked_until
  into accepted, locked, failed_attempts, locked_until;

  return next;
end;
$function$;

-- This RPC must never be callable by browser roles. Edge Functions use the
-- server-side service-role client; SECURITY INVOKER preserves that boundary.
revoke all on function public.record_member_pin_attempt(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.record_member_pin_attempt(uuid, boolean)
  to service_role;

commit;
