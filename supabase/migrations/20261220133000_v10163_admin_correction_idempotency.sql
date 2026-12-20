-- V101.63: response-idempotent, transaction-bound Admin member-fund correction.
-- Disposable PostgreSQL 17 CI only until the separate Production release gate is approved.

begin;

create or replace function public.v67_admin_correct_member_fund_relationship_v2(
  p_relationship_id uuid,
  p_expected_member_id uuid,
  p_expected_fund_id uuid,
  p_new_member_id uuid,
  p_new_fund_id uuid,
  p_reason text,
  p_operation_key text
)
returns jsonb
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
  v_operation_key text;
  v_payload_hash text;
  v_ledger_id uuid;
  v_existing public.v70_sync_operations%rowtype;
  v_response jsonb;
  v_fields text[] := '{}';
  v_at timestamptz;
  v_prev text;
  v_meta jsonb;
  v_hash text;
  v_target_fund_active boolean;
begin
  -- Authorization precedes replay so a deactivated/non-Admin actor cannot
  -- retrieve a previously stored correction response.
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

  -- The slash makes this namespace invalid under generic v70-sync's public
  -- operation-key grammar, preventing browser Sync requests from squatting keys.
  -- The caller portion is capped so the final key remains <= 128 characters.
  if p_operation_key is null
     or char_length(p_operation_key) < 8
     or char_length(p_operation_key) > 123
     or p_operation_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'Operation key must be 8-123 allowed characters'
      using errcode = '22023';
  end if;

  v_operation_key := 'amfc/' || p_operation_key;
  v_payload_hash := encode(extensions.digest(convert_to(
    jsonb_build_object(
      'command', 'v67_admin_correct_member_fund_relationship_v2',
      'version', 1,
      'relationship_id', p_relationship_id,
      'expected_member_id', p_expected_member_id,
      'expected_fund_id', p_expected_fund_id,
      'new_member_id', p_new_member_id,
      'new_fund_id', p_new_fund_id,
      'reason', v_reason
    )::text,
    'UTF8'), 'sha256'), 'hex');

  -- Reservation and all subsequent work share this RPC's database transaction.
  insert into public.v70_sync_operations (
    user_id, operation_key, entity_type, operation_type, entity_id,
    payload_hash, status
  ) values (
    v_actor, v_operation_key, 'member_fund', 'update', p_relationship_id,
    v_payload_hash, 'pending'
  )
  on conflict (user_id, operation_key) do nothing
  returning id into v_ledger_id;

  if v_ledger_id is null then
    select * into v_existing
    from public.v70_sync_operations
    where user_id = v_actor and operation_key = v_operation_key
    for update;

    if not found then
      raise exception 'Idempotency ledger row could not be read after key conflict'
        using errcode = '40001';
    end if;

    if v_existing.entity_type is distinct from 'member_fund'
       or v_existing.operation_type is distinct from 'update'
       or v_existing.entity_id is distinct from p_relationship_id
       or v_existing.payload_hash is distinct from v_payload_hash then
      raise exception 'OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD'
        using errcode = '22023';
    end if;

    if v_existing.status = 'completed' then
      if v_existing.response is null then
        raise exception 'OPERATION_RESULT_MISSING'
          using errcode = '55000';
      end if;
      return v_existing.response;
    elsif v_existing.status = 'pending' then
      raise exception 'OPERATION_PENDING'
        using errcode = '55P03';
    elsif v_existing.status = 'failed' then
      raise exception 'OPERATION_PREVIOUSLY_FAILED'
        using errcode = '55000';
    else
      raise exception 'OPERATION_STATUS_INVALID'
        using errcode = '55000';
    end if;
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

  -- Preserve the existing hash-chain ordering: row audit first, command audit second.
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
    'new_fund_id', p_new_fund_id,
    'operation_key', v_operation_key,
    'payload_hash', v_payload_hash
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

  v_response := jsonb_build_object(
    'operation_key', p_operation_key,
    'relationship_id', p_relationship_id,
    'member_id', p_new_member_id,
    'fund_id', p_new_fund_id,
    'status', 'completed'
  );

  update public.v70_sync_operations
  set status = 'completed',
      response = v_response,
      error_code = null,
      updated_at = clock_timestamp(),
      completed_at = clock_timestamp()
  where id = v_ledger_id and user_id = v_actor and status = 'pending';

  if not found then
    raise exception 'Idempotency ledger completion failed'
      using errcode = '55000';
  end if;

  return v_response;
end;
$function$;

-- The old six-argument endpoint would bypass idempotency, so remove its
-- authenticated EXECUTE grant in the same migration that installs V2.
revoke all on function public.v67_admin_correct_member_fund_relationship(uuid,uuid,uuid,uuid,uuid,text)
  from public, anon, authenticated;

revoke all on function public.v67_admin_correct_member_fund_relationship_v2(uuid,uuid,uuid,uuid,uuid,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.v67_admin_correct_member_fund_relationship_v2(uuid,uuid,uuid,uuid,uuid,text,text)
  to authenticated;

commit;
