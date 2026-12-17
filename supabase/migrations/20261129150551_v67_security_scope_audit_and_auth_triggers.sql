
drop policy if exists v67_documents_insert on public.v67_documents;
create policy v67_documents_insert on public.v67_documents for insert to authenticated
 with check (
   private.v67_profile_role()='admin'
   or (
     private.v67_profile_role() in ('registrar','treasurer')
     and (
       (member_id is not null and exists(select 1 from public.v67_members m where m.id=member_id and m.tambon_id=private.v67_profile_tambon()))
       or (application_id is not null and exists(select 1 from public.v67_applications a where a.id=application_id and a.tambon_id=private.v67_profile_tambon()))
       or (claim_id is not null and exists(select 1 from public.v67_claims c where c.id=claim_id and c.tambon_id=private.v67_profile_tambon()))
     )
   )
 );

drop policy if exists v67_claim_beneficiaries_manage on public.v67_claim_beneficiaries;
create policy v67_claim_beneficiaries_insert on public.v67_claim_beneficiaries for insert to authenticated
 with check (
   private.v67_profile_role()='admin'
   or exists(select 1 from public.v67_claims c where c.id=claim_id and
     (private.v67_profile_role()='executive' or
      (private.v67_profile_role()='registrar' and c.tambon_id=private.v67_profile_tambon())))
 );
create policy v67_claim_beneficiaries_update on public.v67_claim_beneficiaries for update to authenticated
 using (
   private.v67_profile_role()='admin'
   or exists(select 1 from public.v67_claims c where c.id=claim_id and
     (private.v67_profile_role()='executive' or
      (private.v67_profile_role()='registrar' and c.tambon_id=private.v67_profile_tambon())))
 )
 with check (
   private.v67_profile_role()='admin'
   or exists(select 1 from public.v67_claims c where c.id=claim_id and
     (private.v67_profile_role()='executive' or
      (private.v67_profile_role()='registrar' and c.tambon_id=private.v67_profile_tambon())))
 );
create policy v67_claim_beneficiaries_delete on public.v67_claim_beneficiaries for delete to authenticated
 using (private.v67_profile_role()='admin');

drop policy if exists v67_member_requests_update on public.v67_member_requests;
create policy v67_member_requests_update on public.v67_member_requests for update to authenticated
 using (
   private.v67_profile_role()='admin' or
   private.v67_profile_role()='executive' or
   (private.v67_profile_role()='registrar' and exists(
     select 1 from public.v67_members m where m.id=member_id and m.tambon_id=private.v67_profile_tambon()
   ))
 )
 with check (
   private.v67_profile_role()='admin' or
   private.v67_profile_role()='executive' or
   (private.v67_profile_role()='registrar' and exists(
     select 1 from public.v67_members m where m.id=member_id and m.tambon_id=private.v67_profile_tambon()
   ))
 );

create or replace function private.v67_touch_updated_at()
returns trigger language plpgsql set search_path=''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
 foreach t in array array[
  'v67_members','v67_profiles','v67_funds','v67_applications','v67_payments',
  'v67_claims','v67_expenses','v67_member_requests'
 ] loop
  execute format('drop trigger if exists %I on public.%I',t||'_touch_updated_at',t);
  execute format('create trigger %I before update on public.%I for each row execute function private.v67_touch_updated_at()',t||'_touch_updated_at',t);
 end loop;
end $$;

create or replace function private.v67_audit_row()
returns trigger language plpgsql security definer set search_path=''
as $$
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
begin
  perform pg_advisory_xact_lock(hashtext('v67_audit_chain'));
  if tg_op='INSERT' then
    v_action := 'INSERT';
    v_new := to_jsonb(new);
    v_entity_id := coalesce(v_new->>'id',v_new->>'user_id');
    select coalesce(event_hash,'GENESIS') into v_prev from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select array_agg(k order by k) into v_fields from jsonb_object_keys(v_new) k;
  elsif tg_op='UPDATE' then
    v_action := 'UPDATE';
    v_new := to_jsonb(new);
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_new->>'id',v_new->>'user_id');
    select coalesce(event_hash,'GENESIS') into v_prev from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select coalesce(array_agg(k order by k),'{}') into v_fields
    from jsonb_object_keys(v_new) k
    where v_new->k is distinct from v_old->k;
  else
    v_action := 'DELETE';
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_old->>'id',v_old->>'user_id');
    select coalesce(event_hash,'GENESIS') into v_prev from public.v67_audit_events order by id desc limit 1;
    if v_prev is null then v_prev := 'GENESIS'; end if;
    select array_agg(k order by k) into v_fields from jsonb_object_keys(v_old) k;
  end if;

  v_hash := encode(extensions.digest(convert_to(
    v_prev || '|' || v_at::text || '|' || coalesce(v_actor::text,'SYSTEM') || '|' ||
    coalesce(v_role,'') || '|' || v_action || '|' || tg_table_name || '|' ||
    coalesce(v_entity_id,'') || '|' || array_to_string(coalesce(v_fields,'{}'),'|'),
    'UTF8'),'sha256'),'hex');

  insert into public.v67_audit_events(event_at,actor_id,actor_role,action,entity_type,entity_id,
    tambon_id,changed_fields,prev_hash,event_hash,metadata)
  values(v_at,v_actor,v_role,v_action,tg_table_name,v_entity_id,
    case when tg_table_name='v67_members' then coalesce((v_new->>'tambon_id')::uuid,(v_old->>'tambon_id')::uuid)
         when tg_table_name='v67_claims' then coalesce((v_new->>'tambon_id')::uuid,(v_old->>'tambon_id')::uuid)
         else null end,
    coalesce(v_fields,'{}'),v_prev,v_hash,'{}'::jsonb);

  if tg_op='DELETE' then return old; else return new; end if;
end;
$$;

do $$
declare t text;
begin
 foreach t in array array[
  'v67_members','v67_profiles','v67_funds','v67_applications','v67_payments',
  'v67_claims','v67_expenses','v67_approval_requests','v67_member_requests'
 ] loop
  execute format('drop trigger if exists %I on public.%I',t||'_audit',t);
  execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.v67_audit_row()',t||'_audit',t);
 end loop;
end $$;

create or replace function private.v67_prevent_audit_mutation()
returns trigger language plpgsql set search_path=''
as $$
begin
 raise exception 'v67 audit events are immutable';
end;
$$;
drop trigger if exists v67_audit_immutable on public.v67_audit_events;
create trigger v67_audit_immutable before update or delete on public.v67_audit_events
for each row execute function private.v67_prevent_audit_mutation();

create or replace function private.v67_handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
declare r text;
begin
 r := new.raw_app_meta_data->>'app_role';
 if r not in ('admin','executive','treasurer','registrar','collector','auditor','member') then r := 'member'; end if;
 insert into public.v67_profiles(user_id,display_name,app_role,is_active)
 values(new.id,coalesce(new.raw_user_meta_data->>'display_name',new.raw_user_meta_data->>'name'),r,true)
 on conflict(user_id) do nothing;
 return new;
end;
$$;
drop trigger if exists v67_on_auth_user_created on auth.users;
create trigger v67_on_auth_user_created after insert on auth.users
for each row execute function private.v67_handle_new_user();

