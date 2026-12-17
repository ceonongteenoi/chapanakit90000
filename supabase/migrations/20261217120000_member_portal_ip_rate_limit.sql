-- Atomic per-client request limits for the public member portal actions.
-- Source-only migration. Do not apply to Production until the gateway header is verified
-- against a non-production Supabase Edge Function deployment.
create table if not exists public.v67_member_portal_ip_rate_limits (
  key_hash text primary key
    check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 1),
  updated_at timestamptz not null
);

create index if not exists v67_member_portal_ip_rate_limits_updated_at_idx
  on public.v67_member_portal_ip_rate_limits (updated_at);

alter table public.v67_member_portal_ip_rate_limits enable row level security;
revoke all on table public.v67_member_portal_ip_rate_limits from public, anon, authenticated, service_role;

create or replace function public.v67_member_portal_check_ip_rate_limit(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns table(
  allowed boolean,
  remaining integer,
  retry_after_seconds integer,
  request_count integer
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window_started_at timestamptz;
  v_request_count integer;
  v_reset_at timestamptz;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$'
     or p_limit is null or p_limit < 1 or p_limit > 1000
     or p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 3600 then
    raise exception 'invalid member portal rate limit arguments';
  end if;

  insert into public.v67_member_portal_ip_rate_limits as limits
    (key_hash, window_started_at, request_count, updated_at)
  values (p_key_hash, v_now, 1, v_now)
  on conflict (key_hash) do update
    set window_started_at = case
          when limits.window_started_at + make_interval(secs => p_window_seconds) <= v_now
            then v_now
          else limits.window_started_at
        end,
        request_count = case
          when limits.window_started_at + make_interval(secs => p_window_seconds) <= v_now
            then 1
          else least(limits.request_count + 1, p_limit + 1)
        end,
        updated_at = v_now
  returning window_started_at, request_count
       into v_window_started_at, v_request_count;

  v_reset_at := v_window_started_at + make_interval(secs => p_window_seconds);

  -- Opportunistic bounded cleanup; raw client IPs are never stored.
  if mod(hashtextextended(p_key_hash, 0), 100) = 0 then
    delete from public.v67_member_portal_ip_rate_limits
     where updated_at < v_now - interval '1 day';
  end if;

  return query
    select v_request_count <= p_limit,
           greatest(p_limit - v_request_count, 0),
           greatest(ceil(extract(epoch from (v_reset_at - v_now)))::integer, 1),
           v_request_count;
end;
$$;

revoke all on function public.v67_member_portal_check_ip_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.v67_member_portal_check_ip_rate_limit(text, integer, integer)
  to service_role;

comment on table public.v67_member_portal_ip_rate_limits is
  'Hashed per-client rate-limit counters for public member portal login and activation; contains no raw IP addresses.';
comment on function public.v67_member_portal_check_ip_rate_limit(text, integer, integer) is
  'Atomically enforces a fixed-window per-client request limit. Callable only by service_role.';
