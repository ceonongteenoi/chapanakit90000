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
begin
  if p_member_id is null or p_pin_valid is null then
    raise exception 'member id and PIN result are required'
      using errcode = '22023';
  end if;

  -- One UPDATE is the serialization point. PostgreSQL row locking ensures
  -- concurrent requests evaluate the increment against the latest row value.
  return query
  update public.v67_member_portal_credentials as c
  set
    failed_attempts = case
      when c.locked_until is not null and c.locked_until > clock_timestamp()
        then coalesce(c.failed_attempts, 0)
      when p_pin_valid then 0
      when c.locked_until is not null and c.locked_until <= clock_timestamp()
        then 1
      else least(coalesce(c.failed_attempts, 0) + 1, 5)
    end,
    locked_until = case
      when c.locked_until is not null and c.locked_until > clock_timestamp()
        then c.locked_until
      when p_pin_valid
        then null
      when (
        case
          when c.locked_until is not null and c.locked_until <= clock_timestamp()
            then 1
          else coalesce(c.failed_attempts, 0) + 1
        end
      ) >= 5
        then clock_timestamp() + interval '15 minutes'
      else null
    end,
    last_login_at = case
      when p_pin_valid
        and (c.locked_until is null or c.locked_until <= clock_timestamp())
        then clock_timestamp()
      else c.last_login_at
    end
  where c.member_id = p_member_id
  returning
    (p_pin_valid and c.locked_until is null),
    (c.locked_until is not null and c.locked_until > clock_timestamp()),
    c.failed_attempts,
    c.locked_until;

end;
$function$;

-- This RPC must never be callable by browser roles. Edge Functions use the
-- server-side service-role client; SECURITY INVOKER preserves that boundary.
revoke all on function public.record_member_pin_attempt(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.record_member_pin_attempt(uuid, boolean)
  to service_role;

commit;
