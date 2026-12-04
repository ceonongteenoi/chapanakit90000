-- V71 post-migration verification. Run only against a disposable/staging database
-- after applying 20261204000100_v71_audit_sync_entity_coverage.sql.
--
-- This is a catalog-level contract test. It does not create or mutate business rows
-- and does not replace authenticated role/tambon integration tests.

do $$
declare
  v_missing text[];
  v_fn regprocedure := 'private.v67_audit_row()'::regprocedure;
begin
  -- Every currently supported v70-sync entity must have an enabled AFTER ROW
  -- trigger for INSERT, UPDATE and DELETE (not merely a trigger with a matching name).
  select array_agg(expected.table_name order by expected.table_name)
    into v_missing
  from (values
    ('v67_members', 'v67_members_audit'),
    ('v67_payments', 'v67_payments_audit'),
    ('v67_expenses', 'v67_expenses_audit'),
    ('v67_claims', 'v67_claims_audit'),
    ('v67_member_funds', 'v67_member_funds_audit'),
    ('v67_member_beneficiaries', 'v67_member_beneficiaries_audit'),
    ('v70_donations', 'v70_donations_audit')
  ) as expected(table_name, trigger_name)
  where not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = expected.table_name
      and t.tgname = expected.trigger_name
      and not t.tgisinternal
      and t.tgenabled <> 'D'
      and (t.tgtype & 1) = 1       -- FOR EACH ROW
      and (t.tgtype & 2) = 0       -- AFTER, not BEFORE
      and (t.tgtype & 4) = 4       -- INSERT
      and (t.tgtype & 8) = 8       -- DELETE
      and (t.tgtype & 16) = 16     -- UPDATE
  );

  if coalesce(array_length(v_missing, 1), 0) > 0 then
    raise exception 'Missing or incorrectly configured V71 audit triggers: %',
      array_to_string(v_missing, ', ');
  end if;

  -- Audit insertion must remain privileged because clients cannot write the
  -- immutable audit table directly. Keep the function search_path pinned.
  if not exists (
    select 1 from pg_proc p
    where p.oid = v_fn
      and p.prosecdef = true
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
  ) then
    raise exception 'private.v67_audit_row() must remain SECURITY DEFINER with a pinned search_path';
  end if;

  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'v67_audit_events'
      and t.tgname = 'v67_audit_immutable'
      and not t.tgisinternal
      and t.tgenabled <> 'D'
  ) then
    raise exception 'Enabled audit immutability trigger is missing';
  end if;
end
$$;

-- Human-readable post-check: show the exact event coverage and trigger state.
select c.relname as table_name,
       t.tgname as audit_trigger,
       t.tgenabled as trigger_state,
       t.tgtype as trigger_event_bits,
       pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and t.tgname in (
    'v67_members_audit',
    'v67_payments_audit',
    'v67_expenses_audit',
    'v67_claims_audit',
    'v67_member_funds_audit',
    'v67_member_beneficiaries_audit',
    'v70_donations_audit'
  )
  and not t.tgisinternal
order by c.relname;
