-- V101.60: replace the forgeable custom-GUC correction bypass with a
-- transaction-bound, one-use database capability.
-- Tested only in the disposable PostgreSQL 17 CI workflow; never applied to Production here.

begin;

create table if not exists private.v67_member_fund_correction_capabilities (
  transaction_id xid8 not null,
  backend_pid integer not null,
  actor_id uuid not null,
  relationship_id uuid not null,
  old_member_id uuid not null,
  old_fund_id uuid not null,
  new_member_id uuid not null,
  new_fund_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint v67_member_fund_correction_capabilities_pk
    primary key (transaction_id, backend_pid, relationship_id),
  constraint v67_member_fund_correction_capabilities_identity_check
    check (old_member_id is distinct from new_member_id
        or old_fund_id is distinct from new_fund_id)
);

revoke all on table private.v67_member_fund_correction_capabilities
  from public, anon, authenticated, service_role;

create or replace function private.v67_guard_member_fund_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fund_active boolean;
  v_actor uuid := auth.uid();
  v_consumed boolean := false;
begin
  if tg_op = 'UPDATE'
     and (new.member_id is distinct from old.member_id
          or new.fund_id is distinct from old.fund_id) then
    if v_actor is null then
      raise exception 'member-fund identity correction requires an authenticated Admin actor'
        using errcode = '42501';
    end if;

    -- A capability is created only by the Admin correction RPC after it has
    -- checked the actor, old identity, exact target identity and reason.
    -- It is bound to this transaction, backend, actor and exact row mutation,
    -- and is consumed once. Caller-settable GUC values are never consulted.
    delete from private.v67_member_fund_correction_capabilities c
    where c.transaction_id = pg_current_xact_id()
      and c.backend_pid = pg_backend_pid()
      and c.actor_id = v_actor
      and c.relationship_id = old.id
      and c.old_member_id = old.member_id
      and c.old_fund_id = old.fund_id
      and c.new_member_id = new.member_id
      and c.new_fund_id = new.fund_id
    returning true into v_consumed;

    if not found or v_consumed is distinct from true then
      raise exception 'member-fund identity is immutable; use the audited Admin correction command'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    select f.is_active into v_fund_active
    from public.v67_funds f
    where f.id = new.fund_id
    for share;

    if not found or v_fund_active is distinct from true then
      raise exception 'new member-fund relationship requires an active fund'
        using errcode = '23514';
    end if;
  elsif tg_op = 'UPDATE'
        and new.status = 'active'
        and (old.status is distinct from 'active'
             or new.fund_id is distinct from old.fund_id) then
    select f.is_active into v_fund_active
    from public.v67_funds f
    where f.id = new.fund_id
    for share;

    if not found or v_fund_active is distinct from true then
      raise exception 'active member-fund relationship requires an active fund'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

-- Reassert the trigger binding rather than assuming an earlier migration did it.
drop trigger if exists v67_member_funds_lifecycle_guard on public.v67_member_funds;
create trigger v67_member_funds_lifecycle_guard
before insert or update on public.v67_member_funds
for each row execute function private.v67_guard_member_fund_lifecycle();

drop trigger if exists v67_member_funds_audit on public.v67_member_funds;
create trigger v67_member_funds_audit
after insert or update or delete on public.v67_member_funds
for each row execute function private.v67_audit_row();

create or replace function public.v67_admin_correct_member_fund_relationship(
  p_relationship_id uuid,
  p_expected_member_id uuid,
  p_expected_fund_id uuid,
  p_new_member_id uuid,
  p_new_fund_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
  v_old_member_id uuid;
  v_old_fund_id uuid;
  v_status text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_fields text[] := '{}';
  v_at timestamptz;
  v_prev text;
  v_meta jsonb;
  v_hash text;
  v_target_fund_active boolean;
begin
  if v_actor is null or v_role is distinct from 'admin' then
    raise exception 'Only an active Admin may correct member-fund identity'
      using errcode = '42501';
  end if;

  if v_reason is null or char_length(v_reason) < 10 or char_length(v_reason) > 1000 then
    raise exception 'Correction reason must contain 10 to 1000 characters'
      using errcode = '22023';
  end if;

  if p_relationship_id is null or p_expected_member_id is null
     or p_expected_fund_id is null or p_new_member_id is null or p_new_fund_id is null then
    raise exception 'All relationship identity arguments are required'
      using errcode = '22023';
  end if;

  select mf.member_id, mf.fund_id, mf.status
    into v_old_member_id, v_old_fund_id, v_status
  from public.v67_member_funds mf
  where mf.id = p_relationship_id
  for update;

  if not found then
    raise exception 'Member-fund relationship not found'
      using errcode = 'P0002';
  end if;

  if v_old_member_id is distinct from p_expected_member_id
     or v_old_fund_id is distinct from p_expected_fund_id then
    raise exception 'Relationship identity changed; reload before correcting'
      using errcode = '40001';
  end if;

  if v_old_member_id = p_new_member_id and v_old_fund_id = p_new_fund_id then
    raise exception 'Correction target is identical to the current identity'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.v67_member_funds mf
    where mf.id <> p_relationship_id
      and mf.member_id = p_new_member_id
      and mf.fund_id = p_new_fund_id
  ) then
    raise exception 'Target member-fund relationship already exists'
      using errcode = '23505';
  end if;

  if not exists (
    select 1 from public.v67_members m where m.id = p_new_member_id
  ) then
    raise exception 'Target member does not exist'
      using errcode = '23503';
  end if;

  select f.is_active into v_target_fund_active
  from public.v67_funds f
  where f.id = p_new_fund_id
  for share;

  if not found then
    raise exception 'Target fund does not exist'
      using errcode = '23503';
  end if;

  if v_status = 'active' and v_target_fund_active is distinct from true then
    raise exception 'An active relationship must target an active fund'
      using errcode = '23514';
  end if;

  if v_old_member_id is distinct from p_new_member_id then
    v_fields := array_append(v_fields, 'member_id');
  end if;
  if v_old_fund_id is distinct from p_new_fund_id then
    v_fields := array_append(v_fields, 'fund_id');
  end if;

  insert into private.v67_member_fund_correction_capabilities (
    transaction_id, backend_pid, actor_id, relationship_id,
    old_member_id, old_fund_id, new_member_id, new_fund_id
  ) values (
    pg_current_xact_id(), pg_backend_pid(), v_actor, p_relationship_id,
    v_old_member_id, v_old_fund_id, p_new_member_id, p_new_fund_id
  );

  update public.v67_member_funds
  set member_id = p_new_member_id,
      fund_id = p_new_fund_id
  where id = p_relationship_id;

  -- V101.54 already binds the row-audit trigger to this table. It emits the
  -- UPDATE event in this transaction; append the reason-bearing command event
  -- to the same existing hash chain. Any failure rolls back both events + row.
  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));
  select coalesce(event_hash, 'GENESIS')
    into v_prev
  from public.v67_audit_events
  order by id desc
  limit 1;
  if v_prev is null then
    v_prev := 'GENESIS';
  end if;

  v_at := clock_timestamp();
  v_meta := jsonb_build_object(
    'hash_version', 2,
    'admin_identity_correction', true,
    'reason', v_reason,
    'old_member_id', v_old_member_id,
    'old_fund_id', v_old_fund_id,
    'new_member_id', p_new_member_id,
    'new_fund_id', p_new_fund_id
  );

  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_at::text || '|' || v_actor::text || '|' ||
    v_role || '|ADMIN_CORRECT|v67_member_funds|' || p_relationship_id::text || '|' ||
    array_to_string(v_fields, '|') || '|' || v_meta::text,
    'UTF8'), 'sha256'), 'hex');

  insert into public.v67_audit_events(
    event_at, actor_id, actor_role, action, entity_type, entity_id,
    changed_fields, prev_hash, event_hash, metadata
  ) values (
    v_at, v_actor, v_role, 'ADMIN_CORRECT', 'v67_member_funds',
    p_relationship_id::text, v_fields, v_prev, v_hash, v_meta
  );

  return p_relationship_id;
end;
$function$;

revoke all on function public.v67_admin_correct_member_fund_relationship(uuid,uuid,uuid,uuid,uuid,text)
  from public, anon;
grant execute on function public.v67_admin_correct_member_fund_relationship(uuid,uuid,uuid,uuid,uuid,text)
  to authenticated;

revoke all on function private.v67_guard_member_fund_lifecycle()
  from public, anon, authenticated;

commit;
