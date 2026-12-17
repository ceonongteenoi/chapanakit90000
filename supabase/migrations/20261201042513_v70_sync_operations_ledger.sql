
create table public.v70_sync_operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_key text not null check (char_length(operation_key) between 8 and 128),
  entity_type text not null check (entity_type in (
    'member','payment','expense','claim','member_fund','beneficiary','donation'
  )),
  operation_type text not null check (operation_type in ('insert','update','delete')),
  entity_id uuid,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','completed','failed')),
  response jsonb,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 days'),
  constraint v70_sync_operations_user_key_unique unique (user_id, operation_key)
);

create index v70_sync_operations_created_at_idx
  on public.v70_sync_operations (created_at desc);

create index v70_sync_operations_status_idx
  on public.v70_sync_operations (status, updated_at);

alter table public.v70_sync_operations enable row level security;

revoke all on table public.v70_sync_operations from anon, authenticated;
grant all on table public.v70_sync_operations to service_role;

comment on table public.v70_sync_operations is
  'Server-only idempotency ledger for v70 sync operations. Never expose directly to browser clients.';
