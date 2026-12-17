
begin;

create or replace function private.v67_has_permission(permission_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(
    case
      when p.app_role = 'admin' then true
      when p.permission_overrides ? permission_key then
        case when p.permission_overrides->>permission_key in ('true','false')
          then (p.permission_overrides->>permission_key)::boolean
          else false
        end
      else case p.app_role
        when 'executive' then permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','reports.read','approvals.decide','audit.read')
        when 'treasurer' then permission_key in ('dashboard.read','members.read','payments.read','payments.create','payments.update','claims.read','expenses.read','expenses.create','expenses.update','funds.read','reports.read','approvals.read')
        when 'registrar' then permission_key in ('dashboard.read','members.read','members.create','members.update','applications.read','applications.create','applications.update','documents.read','documents.create','claims.create','reports.read')
        when 'collector' then permission_key in ('dashboard.read','members.read','payments.read','payments.create','reports.read')
        when 'auditor' then permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','funds.read','reports.read','audit.read')
        when 'member' then permission_key in ('member_portal.read','member_requests.create')
        else false
      end
    end, false)
  from public.v67_profiles p
  where p.user_id = (select auth.uid()) and p.is_active = true
$function$;

create or replace function private.v67_user_has_permission(p_user_id uuid, p_permission_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(
    case
      when p.app_role = 'admin' then true
      when p.permission_overrides ? p_permission_key then
        case when p.permission_overrides->>p_permission_key in ('true','false')
          then (p.permission_overrides->>p_permission_key)::boolean
          else false
        end
      else case p.app_role
        when 'executive' then p_permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','reports.read','approvals.decide','audit.read')
        when 'treasurer' then p_permission_key in ('dashboard.read','members.read','payments.read','payments.create','payments.update','claims.read','expenses.read','expenses.create','expenses.update','funds.read','reports.read','approvals.read')
        when 'registrar' then p_permission_key in ('dashboard.read','members.read','members.create','members.update','applications.read','applications.create','applications.update','documents.read','documents.create','claims.create','reports.read')
        when 'collector' then p_permission_key in ('dashboard.read','members.read','payments.read','payments.create','reports.read')
        when 'auditor' then p_permission_key in ('dashboard.read','members.read','applications.read','payments.read','claims.read','expenses.read','funds.read','reports.read','audit.read')
        when 'member' then p_permission_key in ('member_portal.read','member_requests.create')
        else false
      end
    end, false)
  from public.v67_profiles p
  where p.user_id = p_user_id and p.is_active = true
$function$;

revoke all on function private.v67_user_has_permission(uuid,text) from public, anon, authenticated;

create or replace function private.v67_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
begin
  if v_actor is null or v_role is null then
    raise exception 'Approval action requires an active authenticated profile'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.requested_by is distinct from v_actor then
      raise exception 'Requester must match the authenticated user' using errcode = '42501';
    end if;
    if new.status <> 'pending' or new.decided_by is not null or new.decided_at is not null then
      raise exception 'New approval requests must start pending and undecided' using errcode = '23514';
    end if;
    if v_role not in ('admin','registrar','treasurer','collector') then
      raise exception 'Role cannot create approval requests' using errcode = '42501';
    end if;
    if new.assigned_to is not null then
      if v_role <> 'admin' then
        raise exception 'Only Admin can assign an approver during request creation' using errcode = '42501';
      end if;
      if not private.v67_user_has_permission(new.assigned_to,'approvals.decide') then
        raise exception 'Assigned user must be active and have approvals.decide permission' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if tg_op <> 'UPDATE' then
    raise exception 'Approval requests cannot be deleted through the approval workflow'
      using errcode = '42501';
  end if;

  if old.status <> 'pending' then
    raise exception 'Only pending approval requests can be changed' using errcode = '55000';
  end if;

  if new.id is distinct from old.id
     or new.entity_type is distinct from old.entity_type
     or new.entity_id is distinct from old.entity_id
     or new.action is distinct from old.action
     or new.requested_by is distinct from old.requested_by
     or new.requested_at is distinct from old.requested_at then
    raise exception 'Approval request identity fields are immutable' using errcode = '42501';
  end if;

  if new.status = 'pending' then
    if v_role <> 'admin' then
      raise exception 'Only Admin can assign or reassign an approver' using errcode = '42501';
    end if;
    if new.assigned_to is not distinct from old.assigned_to then
      raise exception 'No permitted approval workflow change was requested' using errcode = '23514';
    end if;
    if (to_jsonb(new) - 'assigned_to') is distinct from (to_jsonb(old) - 'assigned_to') then
      raise exception 'Assignment updates may only change assigned_to' using errcode = '42501';
    end if;
    if new.assigned_to is not null
       and not private.v67_user_has_permission(new.assigned_to,'approvals.decide') then
      raise exception 'Assigned user must be active and have approvals.decide permission' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.status in ('approved','rejected') then
    if new.requested_by = v_actor then
      raise exception 'A requester cannot approve or reject their own request, including Admin'
        using errcode = '42501';
    end if;
    if not private.v67_has_permission('approvals.decide') then
      raise exception 'Missing approvals.decide permission' using errcode = '42501';
    end if;
    if v_role <> 'admin' and old.assigned_to is distinct from v_actor then
      raise exception 'Only the assigned approver may decide this request' using errcode = '42501';
    end if;
    if v_role = 'admin' and old.assigned_to is distinct from v_actor
       and nullif(btrim(coalesce(new.decision_note,'')),'') is null then
      raise exception 'Admin takeover requires a decision reason' using errcode = '23514';
    end if;
    if new.assigned_to is distinct from old.assigned_to then
      raise exception 'Approver assignment cannot change during a decision' using errcode = '42501';
    end if;
    if (to_jsonb(new) - array['status','decided_by','decided_at','decision_note'])
       is distinct from
       (to_jsonb(old) - array['status','decided_by','decided_at','decision_note']) then
      raise exception 'Decision updates may only change status and decision_note' using errcode = '42501';
    end if;
    new.decided_by := v_actor;
    new.decided_at := clock_timestamp();
    return new;
  end if;

  if new.status = 'cancelled' then
    if v_role <> 'admin' then
      raise exception 'Only Admin can cancel an approval request' using errcode = '42501';
    end if;
    if (to_jsonb(new) - array['status','decided_by','decided_at','decision_note'])
       is distinct from
       (to_jsonb(old) - array['status','decided_by','decided_at','decision_note']) then
      raise exception 'Cancellation may only change status and decision_note' using errcode = '42501';
    end if;
    new.decided_by := v_actor;
    new.decided_at := clock_timestamp();
    return new;
  end if;

  raise exception 'Unsupported approval status transition' using errcode = '23514';
end;
$function$;

revoke all on function private.v67_approval_guard() from public, anon, authenticated;

drop trigger if exists v67_approval_guard on public.v67_approval_requests;
create trigger v67_approval_guard
before insert or update or delete on public.v67_approval_requests
for each row execute function private.v67_approval_guard();

drop policy if exists v67_approval_decide on public.v67_approval_requests;
create policy v67_approval_decide
on public.v67_approval_requests
for update
to authenticated
using (
  private.v67_has_permission('approvals.decide')
  and (
    private.v67_profile_role() = 'admin'
    or (
      assigned_to = (select auth.uid())
      and requested_by is distinct from (select auth.uid())
      and status = 'pending'
    )
  )
)
with check (
  private.v67_has_permission('approvals.decide')
  and (
    private.v67_profile_role() = 'admin'
    or (
      assigned_to = (select auth.uid())
      and requested_by is distinct from (select auth.uid())
    )
  )
);

revoke delete on table public.v67_approval_requests from authenticated;
revoke update, delete on table public.v67_audit_events from authenticated;

create or replace function private.v67_audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_action text;
  v_entity_id text;
  v_fields text[] := '{}';
  v_prev text;
  v_at timestamptz := clock_timestamp();
  v_actor uuid := auth.uid();
  v_role text := private.v67_profile_role();
  v_hash text;
  v_new jsonb;
  v_old jsonb;
  v_meta jsonb := '{}'::jsonb;
  v_old_hash text;
  v_new_hash text;
  v_override boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));

  if tg_op = 'INSERT' then
    v_action := 'INSERT';
    v_new := to_jsonb(new);
    v_entity_id := coalesce(v_new->>'id',v_new->>'user_id');
    select coalesce(event_hash,'GENESIS') into v_prev
      from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select array_agg(k order by k) into v_fields from jsonb_object_keys(v_new) k;
  elsif tg_op = 'UPDATE' then
    v_action := 'UPDATE';
    v_new := to_jsonb(new);
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_new->>'id',v_new->>'user_id');
    select coalesce(event_hash,'GENESIS') into v_prev
      from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select coalesce(array_agg(k order by k),'{}') into v_fields
      from jsonb_object_keys(v_new) k
      where v_new->k is distinct from v_old->k;
  else
    v_action := 'DELETE';
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_old->>'id',v_old->>'user_id');
    select coalesce(event_hash,'GENESIS') into v_prev
      from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select array_agg(k order by k) into v_fields from jsonb_object_keys(v_old) k;
  end if;

  if v_old is not null then
    v_old_hash := encode(extensions.digest(convert_to(v_old::text,'UTF8'),'sha256'),'hex');
  end if;
  if v_new is not null then
    v_new_hash := encode(extensions.digest(convert_to(v_new::text,'UTF8'),'sha256'),'hex');
  end if;

  v_meta := jsonb_build_object(
    'hash_version',2,
    'old_row_sha256',v_old_hash,
    'new_row_sha256',v_new_hash
  );

  if tg_table_name = 'v67_approval_requests' and v_action = 'UPDATE'
     and v_new->>'status' in ('approved','rejected')
     and v_role = 'admin'
     and v_old->>'assigned_to' is distinct from v_actor::text then
    v_override := true;
    v_meta := v_meta || jsonb_build_object(
      'admin_takeover',true,
      'override_reason_sha256',
      encode(extensions.digest(convert_to(coalesce(v_new->>'decision_note',''),'UTF8'),'sha256'),'hex')
    );
  end if;

  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_at::text || '|' || coalesce(v_actor::text,'SYSTEM') || '|' ||
    coalesce(v_role,'') || '|' || v_action || '|' || tg_table_name || '|' ||
    coalesce(v_entity_id,'') || '|' || array_to_string(coalesce(v_fields,'{}'),'|') ||
    '|' || v_meta::text,
    'UTF8'),'sha256'),'hex');

  insert into public.v67_audit_events(
    event_at,actor_id,actor_role,action,entity_type,entity_id,
    tambon_id,changed_fields,prev_hash,event_hash,metadata
  )
  values(
    v_at,v_actor,v_role,v_action,tg_table_name,v_entity_id,
    case when tg_table_name='v67_members' then coalesce((v_new->>'tambon_id')::uuid,(v_old->>'tambon_id')::uuid)
         when tg_table_name='v67_claims' then coalesce((v_new->>'tambon_id')::uuid,(v_old->>'tambon_id')::uuid)
         else null end,
    coalesce(v_fields,'{}'),v_prev,v_hash,v_meta
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

commit;
