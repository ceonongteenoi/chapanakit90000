-- V100.88 proposal only. Do not apply to the production project.
-- Distributed fixed-window limiter. The caller must send a server-generated
-- HMAC-SHA256 fingerprint; never pass raw ID-card numbers, PINs, IPs or tokens.

begin;

create table if not exists public.edge_rate_limit_buckets (
  scope text not null,
  key_hash text not null,
  window_start timestamptz not null,
  hit_count integer not null default 0,
  expires_at timestamptz not null,
  constraint edge_rate_limit_buckets_scope_check
    check (scope ~ '^[a-z0-9:_-]{1,64}$'),
  constraint edge_rate_limit_buckets_key_hash_check
    check (key_hash ~ '^[a-f0-9]{64}$'),
  constraint edge_rate_limit_buckets_hit_count_check
    check (hit_count >= 0),
  constraint edge_rate_limit_buckets_pk
    primary key (scope, key_hash, window_start)
);

alter table public.edge_rate_limit_buckets enable row level security;
revoke all on table public.edge_rate_limit_buckets from public, anon, authenticated;
grant select, insert, update, delete on table public.edge_rate_limit_buckets to service_role;

create or replace function public.consume_edge_rate_limit(
  p_scope text,
  p_key_hash text,
  p_window_seconds integer,
  p_limit integer
)
returns table (
  allowed boolean,
  hit_count integer,
  retry_after_seconds integer
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_hit_count integer;
begin
  if p_scope is null or p_scope !~ '^[a-z0-9:_-]{1,64}$'
     or p_key_hash is null or p_key_hash !~ '^[a-f0-9]{64}$'
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 3600
     or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid rate limit arguments'
      using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );
  v_window_end := v_window_start + make_interval(secs => p_window_seconds);

  -- Unique-key conflict handling serializes concurrent increments for the
  -- same scope, HMAC fingerprint and fixed time window across all instances.
  insert into public.edge_rate_limit_buckets as b
    (scope, key_hash, window_start, hit_count, expires_at)
  values
    (p_scope, p_key_hash, v_window_start, 1, v_window_end)
  on conflict (scope, key_hash, window_start)
  do update set
    hit_count = least(b.hit_count + 1, p_limit + 1),
    expires_at = excluded.expires_at
  returning b.hit_count into v_hit_count;

  return query
  select
    v_hit_count <= p_limit,
    v_hit_count,
    greatest(0, ceil(extract(epoch from (v_window_end - clock_timestamp())))::integer);
end;
$function$;

revoke all on function public.consume_edge_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_edge_rate_limit(text, text, integer, integer)
  to service_role;

commit;
