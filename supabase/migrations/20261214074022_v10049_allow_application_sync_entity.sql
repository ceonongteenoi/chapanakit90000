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