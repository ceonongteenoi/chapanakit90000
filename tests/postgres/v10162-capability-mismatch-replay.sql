\set ON_ERROR_STOP on

-- V101.62: capability mismatch/replay negative matrix.
-- Synthetic fixtures only; run after V101.60 in disposable PostgreSQL 17.
-- All attempted identity writes are rolled back.

select set_config('test.v10162_relationship_id',
  (select id::text from public.v67_member_funds
   where member_id=(select id from public.v67_members where first_name='Fixture' and last_name='BanLao')
     and fund_id=(select id from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO')), false);
select set_config('test.v10162_old_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao'), false);
select set_config('test.v10162_old_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-BAN-LAO'), false);
select set_config('test.v10162_new_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao2'), false);
select set_config('test.v10162_new_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-CENTRAL'), false);
select set_config('test.v10162_other_member_id',
  (select id::text from public.v67_members where first_name='Fixture' and last_name='BanLao3'), false);
select set_config('test.v10162_other_fund_id',
  (select id::text from public.v67_funds where fund_code='RLS-LOCAL-NONG-REE'), false);

-- Wrong actor: capability is bound to a Treasurer, but request actor is Admin.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '55555555-5555-4555-8555-555555555555'::uuid,
  current_setting('test.v10162_relationship_id')::uuid,
  current_setting('test.v10162_old_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_new_fund_id')::uuid
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_new_member_id')::uuid,
        fund_id=current_setting('test.v10162_new_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Wrong-actor capability unexpectedly authorized identity change';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;

-- Wrong backend: capability PID differs from the backend executing the UPDATE.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid() + 100000,
  '11111111-1111-4111-8111-111111111111'::uuid,
  current_setting('test.v10162_relationship_id')::uuid,
  current_setting('test.v10162_old_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_new_fund_id')::uuid
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_new_member_id')::uuid,
        fund_id=current_setting('test.v10162_new_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Wrong-backend capability unexpectedly authorized identity change';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;

-- Wrong relationship: the capability is bound to another relationship ID.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '11111111-1111-4111-8111-111111111111'::uuid,
  '99999999-9999-4999-8999-999999999999'::uuid,
  current_setting('test.v10162_old_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_new_fund_id')::uuid
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_new_member_id')::uuid,
        fund_id=current_setting('test.v10162_new_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Wrong-relationship capability unexpectedly authorized identity change';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;

-- Wrong old identity: old member does not match the row at trigger time.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '11111111-1111-4111-8111-111111111111'::uuid,
  current_setting('test.v10162_relationship_id')::uuid,
  current_setting('test.v10162_other_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_new_fund_id')::uuid
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_new_member_id')::uuid,
        fund_id=current_setting('test.v10162_new_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Wrong-old-identity capability unexpectedly authorized identity change';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;

-- Wrong new identity: capability target differs from the requested new fund.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '11111111-1111-4111-8111-111111111111'::uuid,
  current_setting('test.v10162_relationship_id')::uuid,
  current_setting('test.v10162_old_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_other_fund_id')::uuid
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_new_member_id')::uuid,
        fund_id=current_setting('test.v10162_new_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Wrong-new-identity capability unexpectedly authorized identity change';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;

-- Wrong transaction: commit a capability, then attempt to use it in a later transaction.
begin;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '11111111-1111-4111-8111-111111111111'::uuid,
  current_setting('test.v10162_relationship_id')::uuid,
  current_setting('test.v10162_old_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_new_fund_id')::uuid
);
commit;

begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_new_member_id')::uuid,
        fund_id=current_setting('test.v10162_new_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Prior-transaction capability unexpectedly authorized identity change';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;
delete from private.v67_member_fund_correction_capabilities
where relationship_id=current_setting('test.v10162_relationship_id')::uuid;

-- Replay: a valid capability is consumed by the first UPDATE; a second identity
-- mutation in the same transaction must fail without a second capability.
begin;
grant update (member_id, fund_id) on table public.v67_member_funds to authenticated;
insert into private.v67_member_fund_correction_capabilities (
  transaction_id, backend_pid, actor_id, relationship_id,
  old_member_id, old_fund_id, new_member_id, new_fund_id
) values (
  pg_current_xact_id(), pg_backend_pid(),
  '11111111-1111-4111-8111-111111111111'::uuid,
  current_setting('test.v10162_relationship_id')::uuid,
  current_setting('test.v10162_old_member_id')::uuid,
  current_setting('test.v10162_old_fund_id')::uuid,
  current_setting('test.v10162_new_member_id')::uuid,
  current_setting('test.v10162_new_fund_id')::uuid
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
update public.v67_member_funds
set member_id=current_setting('test.v10162_new_member_id')::uuid,
    fund_id=current_setting('test.v10162_new_fund_id')::uuid
where id=current_setting('test.v10162_relationship_id')::uuid;
do $test$
begin
  begin
    update public.v67_member_funds
    set member_id=current_setting('test.v10162_old_member_id')::uuid,
        fund_id=current_setting('test.v10162_old_fund_id')::uuid
    where id=current_setting('test.v10162_relationship_id')::uuid;
    raise exception 'Consumed capability was replayed for a second identity mutation';
  exception when insufficient_privilege then null;
  end;
end
$test$;
reset role;
rollback;
