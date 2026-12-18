-- V101.54: harden member-fund relationship identity, lifecycle and audit.
-- This migration is intended for reviewed deployment only. It is exercised first
-- against the disposable PostgreSQL 17 runtime; it is NOT applied to Production here.

begin;

-- Ordinary authenticated clients may update lifecycle fields only.
-- member_id and fund_id are immutable through direct PostgREST updates for all
-- authenticated roles, including Admin. Exceptional corrections need a separate
-- audited command and are intentionally not provided by this migration.
revoke update on table public.v67_member_funds from authenticated;
grant update (status, joined_at) on table public.v67_member_funds to authenticated;

-- Routine hard deletion is disabled for authenticated users. Historical rows are
-- retained through inactive/ended status transitions.
revoke delete on table public.v67_member_funds from authenticated;
drop policy if exists v67_member_funds_delete on public.v67_member_funds;

create or replace function private.v67_guard_member_fund_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fund_active boolean;
begin
  if tg_op = 'UPDATE' then
    if new.member_id is distinct from old.member_id
       or new.fund_id is distinct from old.fund_id then
      raise exception 'member-fund identity is immutable; use an audited correction workflow'
        using errcode = '23514';
    end if;
  end if;

  -- A new relationship must always target an active fund. Reactivation also
  -- requires an active fund; ending/inactivating historical rows remains allowed.
  if tg_op = 'INSERT' then
    select f.is_active into v_fund_active
    from public.v67_funds f
    where f.id = new.fund_id;

    if not found or v_fund_active is distinct from true then
      raise exception 'new member-fund relationship requires an active fund'
        using errcode = '23514';
    end if;
  elsif new.status = 'active' and old.status is distinct from 'active' then
    select f.is_active into v_fund_active
    from public.v67_funds f
    where f.id = new.fund_id;

    if not found or v_fund_active is distinct from true then
      raise exception 'reactivated member-fund relationship requires an active fund'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists v67_member_funds_lifecycle_guard on public.v67_member_funds;
create trigger v67_member_funds_lifecycle_guard
before insert or update on public.v67_member_funds
for each row execute function private.v67_guard_member_fund_lifecycle();

-- Reuse the existing transaction-bound hash-chain audit function. DELETE is
-- included so parent-member FK cascades also leave relationship audit evidence.
drop trigger if exists v67_member_funds_audit on public.v67_member_funds;
create trigger v67_member_funds_audit
after insert or update or delete on public.v67_member_funds
for each row execute function private.v67_audit_row();

commit;
