-- V71 post-migration verification. Run only against a disposable/staging database
-- after applying 20261204000100_v71_audit_sync_entity_coverage.sql.

do $$
declare
  v_missing text[];
  v_audit_fn regprocedure := 'private.v67_audit_row()'::regprocedure;
begin
  select array_agg(expected.table_name order by expected.table_name)
    into v_missing
  from (values
    ('v67_members'),
    ('v67_payments'),
    ('v67_expenses'),
    ('v67_claims'),
    ('v67_member_funds'),
    ('v67_member_beneficiaries'),
    ('v70_donations')
  ) as expected(table_name)
  where not exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = expected.table_name
      and t.tgname = expected.table_name || '_audit'
      and not t.tgisinternal
  );

  if coalesce(array_length(v_missing, 1), 0) > 0 then
    raise exception 'Missing V71 audit triggers: %', array_to_string(v_missing, ', ');
  end if;

  if not exists (
    select 1 from pg_proc p
    where p.oid = v_audit_fn and p.prosecdef = true
  ) then
    raise exception 'private.v67_audit_row() must remain SECURITY DEFINER';
  end if;

  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'v67_audit_events'
      and t.tgname = 'v67_audit_immutable'
      and not t.tgisinternal
  ) then
    raise exception 'Audit immutability trigger is missing';
  end if;
end
$$;

-- Human-readable post-check: every supported sync entity should have an audit trigger.
select c.relname as table_name, t.tgname as audit_trigger, pg_get_triggerdef(t.oid) as trigger_definition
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
