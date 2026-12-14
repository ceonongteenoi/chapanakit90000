-- V100.49: allow the already-implemented application entity in the sync idempotency ledger.
-- Additive compatibility fix: preserves every previously accepted entity type.
-- Apply to an isolated staging project first; do not run against Production without approval.

begin;

alter table public.v70_sync_operations
  drop constraint if exists v70_sync_operations_entity_type_check;

alter table public.v70_sync_operations
  add constraint v70_sync_operations_entity_type_check
  check (
    entity_type = any (
      array[
        'member',
        'payment',
        'expense',
        'claim',
        'member_fund',
        'beneficiary',
        'donation',
        'application'
      ]::text[]
    )
  );

commit;
