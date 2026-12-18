-- V101.55: provide an audited Admin-only correction path for member-fund identity.
-- This migration is exercised only in disposable PostgreSQL CI until separately approved.

begin;

create or replace function private.v67_guard_member_fund_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fund_active boolean;
  v_correction_reason text := nullif(btrim(current_setting('app.v67_member_fund_correction_reason', true)), '');
  v_correction_mode boolean := coalesce(current_setting('app.v67_member_fund_correction', true), '') = 'on';
begin
  if tg_op = 'UPDATE' then
    if new.member_id is distinct from old.member_id
       or new.fund_id is distinct from old.fund_id then
      if not v_correction_mode
         or private.v67_profile_role() is distinct from 'admin'
         or v_correction_reason is null then
        raise exception 'member-fund identity is immutable; use the audited Admin correction command'
          using errcode = '42501';
      end if;
    end if;
  end if;

  -- New links, reactivation, and corrections that leave a relationship active
  -- must target an active fund. Historical inactive/ended links remain correctable.
  if tg_op = 'INSERT' then
    select f.is_active into v_fund_active
    from public.v67_funds f
    where f.id = new.fund_id;

    if not found or v_fund_active is distinct from true then
      raise exception 'new member-fund relationship requires an active fund'
        using errcode = '23514';
    end if;
  elsif new.status = 'active'
        and (old.status is distinct from 'active' or new.fund_id is distinct from old.fund_id) then
    select f.is_active into v_fund_active
    from public.v67_funds f
    where f.id = new.fund_id;

    if not found or v_fund_active is distinct from true then
      raise exception 'active member-fund relationship requires an active fund'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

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

  if not exists (select 1 from public.v67_members m where m.id = p_new_member_id) then
    raise exception 'Target member does not exist'
      using errcode = '23503';
  end if;

  if not exists (select 1 from public.v67_funds f where f.id = p_new_fund_id) then
    raise exception 'Target fund does not exist'
      using errcode = '23503';
  end if;

  if v_status = 'active'
     and not exists (
       select 1 from public.v67_funds f
       where f.id = p_new_fund_id and f.is_active = true
     ) then
    raise exception 'An active relationship must target an active fund'
      using errcode = '23514';
  end if;

  if v_old_member_id is distinct from p_new_member_id then
    v_fields := array_append(v_fields, 'member_id');
  end if;
  if v_old_fund_id is distinct from p_new_fund_id then
    v_fields := array_append(v_fields, 'fund_id');
  end if;

  perform set_config('app.v67_member_fund_correction', 'on', true);
  perform set_config('app.v67_member_fund_correction_reason', v_reason, true);

  update public.v67_member_funds
  set member_id = p_new_member_id,
      fund_id = p_new_fund_id
  where id = p_relationship_id;

  -- The row trigger has already appended its normal UPDATE event in this
  -- transaction. Append a second command event with the human reason, chained
  -- to that row event. Any failure rolls back both audit rows and the mutation.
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
  )
  values (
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

commit;
