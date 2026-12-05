-- V71: complete transactional audit coverage for entities written by v70-sync.
-- Apply only after review in a staging project. Do not run against production as an ad-hoc patch.
-- The audit trigger runs in the same PostgreSQL transaction as the business-row write:
-- if audit insertion fails, the business write is rolled back as well.

create or replace function private.v67_audit_row()
returns trigger
language plpgsql
security definer
set search_path to ''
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
  v_tambon uuid;
  v_related_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));

  if tg_op = 'INSERT' then
    v_action := 'INSERT';
    v_new := to_jsonb(new);
    v_entity_id := coalesce(v_new->>'id', v_new->>'user_id');
    select coalesce(event_hash, 'GENESIS') into v_prev
      from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select array_agg(k order by k) into v_fields from jsonb_object_keys(v_new) k;
  elsif tg_op = 'UPDATE' then
    v_action := 'UPDATE';
    v_new := to_jsonb(new);
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_new->>'id', v_new->>'user_id');
    select coalesce(event_hash, 'GENESIS') into v_prev
      from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select coalesce(array_agg(k order by k), '{}') into v_fields
      from jsonb_object_keys(v_new) k
      where v_new->k is distinct from v_old->k;
  else
    v_action := 'DELETE';
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_old->>'id', v_old->>'user_id');
    select coalesce(event_hash, 'GENESIS') into v_prev
      from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select array_agg(k order by k) into v_fields from jsonb_object_keys(v_old) k;
  end if;

  -- Resolve the tambon for child entities so audit records remain attributable
  -- to the correct four-tambon scope, without storing sensitive field values.
  if tg_table_name in ('v67_members', 'v67_claims', 'v67_applications', 'v67_funds', 'v67_profiles') then
    v_tambon := coalesce((v_new->>'tambon_id')::uuid, (v_old->>'tambon_id')::uuid);
  elsif tg_table_name in ('v67_member_funds', 'v67_member_beneficiaries') then
    v_related_id := coalesce((v_new->>'member_id')::uuid, (v_old->>'member_id')::uuid);
    select m.tambon_id into v_tambon
      from public.v67_members m where m.id = v_related_id;
  elsif tg_table_name = 'v70_donations' then
    v_related_id := coalesce((v_new->>'fund_id')::uuid, (v_old->>'fund_id')::uuid);
    select f.tambon_id into v_tambon
      from public.v67_funds f where f.id = v_related_id;
  elsif tg_table_name = 'v67_member_requests' then
    v_related_id := coalesce((v_new->>'member_id')::uuid, (v_old->>'member_id')::uuid);
    select m.tambon_id into v_tambon
      from public.v67_members m where m.id = v_related_id;
  end if;

  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_at::text || '|' || coalesce(v_actor::text, 'SYSTEM') || '|' ||
    coalesce(v_role, '') || '|' || v_action || '|' || tg_table_name || '|' ||
    coalesce(v_entity_id, '') || '|' || array_to_string(coalesce(v_fields, '{}'), '|'),
    'UTF8'), 'sha256'), 'hex');

  insert into public.v67_audit_events(
    event_at, actor_id, actor_role, action, entity_type, entity_id,
    tambon_id, changed_fields, prev_hash, event_hash, metadata
  )
  values (
    v_at, v_actor, v_role, v_action, tg_table_name, v_entity_id,
    v_tambon, coalesce(v_fields, '{}'), v_prev, v_hash, '{}'::jsonb
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$function$;

-- These are the three v70-sync entities that did not yet have audit triggers.
drop trigger if exists v67_member_funds_audit on public.v67_member_funds;
create trigger v67_member_funds_audit
  after insert or update or delete on public.v67_member_funds
  for each row execute function private.v67_audit_row();

drop trigger if exists v67_member_beneficiaries_audit on public.v67_member_beneficiaries;
create trigger v67_member_beneficiaries_audit
  after insert or update or delete on public.v67_member_beneficiaries
  for each row execute function private.v67_audit_row();

drop trigger if exists v70_donations_audit on public.v70_donations;
create trigger v70_donations_audit
  after insert or update or delete on public.v70_donations
  for each row execute function private.v67_audit_row();
