\set ON_ERROR_STOP on

-- V101.78 disposable prototype only. This does NOT alter application tables,
-- Production schema, RLS, grants, or migrations.
begin;
create schema v10178_fixture;

create table v10178_fixture.funds (
  legacy_id text primary key,
  purpose text not null default 'unclassified'
    check (purpose in ('membership','collection_only','unclassified')),
  is_active boolean not null default true
);
create table v10178_fixture.members (
  id text primary key
);
create table v10178_fixture.member_funds (
  member_id text not null references v10178_fixture.members(id),
  fund_legacy_id text not null references v10178_fixture.funds(legacy_id),
  status text not null check (status in ('active','inactive','ended')),
  primary key(member_id,fund_legacy_id)
);
create table v10178_fixture.member_payments (
  id text primary key,
  member_id text not null references v10178_fixture.members(id),
  fund_legacy_id text not null references v10178_fixture.funds(legacy_id)
);
create table v10178_fixture.claims (
  id text primary key,
  member_id text not null references v10178_fixture.members(id),
  fund_legacy_id text not null references v10178_fixture.funds(legacy_id)
);
create table v10178_fixture.applications (
  id text primary key,
  applicant_data jsonb not null
);
create table v10178_fixture.fund_collections (
  id text primary key,
  fund_legacy_id text not null references v10178_fixture.funds(legacy_id)
);

insert into v10178_fixture.funds(legacy_id,purpose,is_active) values
 ('SYN-MEMBER','membership',true),
 ('SYN-WELFARE','collection_only',true),
 ('SYN-INACTIVE','membership',false),
 ('SYN-UNKNOWN','unclassified',true);
insert into v10178_fixture.members values ('M-1'),('M-2');

create function v10178_fixture.require_membership_fund(p_legacy_id text)
returns void language plpgsql security invoker
set search_path = pg_catalog, v10178_fixture
as $$
declare v_purpose text; v_active boolean;
begin
  select purpose,is_active into v_purpose,v_active
  from v10178_fixture.funds where legacy_id=p_legacy_id;
  if not found or v_purpose is distinct from 'membership' or v_active is distinct from true then
    raise exception using errcode='23514', message='fund is not an active membership fund';
  end if;
end
$$;

create function v10178_fixture.guard_member_fund()
returns trigger language plpgsql
set search_path = pg_catalog, v10178_fixture
as $$
begin
  if tg_op='INSERT' or new.fund_legacy_id is distinct from old.fund_legacy_id
     or (new.status='active' and old.status is distinct from 'active') then
    perform v10178_fixture.require_membership_fund(new.fund_legacy_id);
  end if;
  return new;
end
$$;
create trigger guard_member_fund before insert or update on v10178_fixture.member_funds
for each row execute function v10178_fixture.guard_member_fund();

create function v10178_fixture.guard_member_linked_write()
returns trigger language plpgsql
set search_path = pg_catalog, v10178_fixture
as $$
begin
  perform v10178_fixture.require_membership_fund(new.fund_legacy_id);
  if not exists (
    select 1 from v10178_fixture.member_funds mf
    where mf.member_id=new.member_id
      and mf.fund_legacy_id=new.fund_legacy_id
      and mf.status in ('active','ended')
  ) then
    raise exception using errcode='23514', message='member has no eligible fund relationship';
  end if;
  return new;
end
$$;
create trigger guard_member_payment before insert or update on v10178_fixture.member_payments
for each row execute function v10178_fixture.guard_member_linked_write();
create trigger guard_claim before insert or update on v10178_fixture.claims
for each row execute function v10178_fixture.guard_member_linked_write();

create function v10178_fixture.guard_application_funds()
returns trigger language plpgsql
set search_path = pg_catalog, v10178_fixture
as $$
declare v_item jsonb; v_legacy_id text;
begin
  if jsonb_typeof(new.applicant_data->'funds') is distinct from 'array'
     or jsonb_array_length(new.applicant_data->'funds')=0 then
    raise exception using errcode='23514', message='application funds must be a non-empty array';
  end if;
  for v_item in select value from jsonb_array_elements(new.applicant_data->'funds')
  loop
    v_legacy_id := case when jsonb_typeof(v_item)='string' then v_item #>> '{}' else null end;
    if v_legacy_id is null or btrim(v_legacy_id)='' then
      raise exception using errcode='23514', message='malformed application fund key';
    end if;
    perform v10178_fixture.require_membership_fund(v_legacy_id);
  end loop;
  return new;
end
$$;
create trigger guard_application before insert or update on v10178_fixture.applications
for each row execute function v10178_fixture.guard_application_funds();

-- Explicit non-superuser roles prove that an Admin-like caller cannot bypass
-- the database purpose trigger merely because it has broad table privileges.
create role v10178_admin nologin;
create role v10178_registrar nologin;
grant usage on schema v10178_fixture to v10178_admin, v10178_registrar;
grant select on v10178_fixture.funds, v10178_fixture.member_funds to v10178_admin, v10178_registrar;
grant insert on v10178_fixture.member_funds, v10178_fixture.member_payments,
  v10178_fixture.claims, v10178_fixture.applications,
  v10178_fixture.fund_collections to v10178_admin, v10178_registrar;
grant execute on function v10178_fixture.require_membership_fund(text)
  to v10178_admin, v10178_registrar;

-- Positive: membership fund relationship and linked operations.
insert into v10178_fixture.member_funds values ('M-1','SYN-MEMBER','active');
insert into v10178_fixture.member_payments values ('PAY-1','M-1','SYN-MEMBER');
insert into v10178_fixture.claims values ('CLM-1','M-1','SYN-MEMBER');
insert into v10178_fixture.applications values ('APP-1','{"funds":["SYN-MEMBER"]}');

-- Collection-only remains usable through the separate fund-level collection path.
insert into v10178_fixture.fund_collections values ('COL-1','SYN-WELFARE');

-- Negative cases: these must fail even if the caller is conceptually Admin.
do $$
begin
  begin
    insert into v10178_fixture.member_funds values ('M-1','SYN-WELFARE','active');
    raise exception 'FAIL: collection-only member_funds unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.member_payments values ('PAY-W','M-1','SYN-WELFARE');
    raise exception 'FAIL: collection-only member payment unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.claims values ('CLM-W','M-1','SYN-WELFARE');
    raise exception 'FAIL: collection-only claim unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.applications values ('APP-W','{"funds":["SYN-WELFARE"]}');
    raise exception 'FAIL: collection-only application unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.member_funds values ('M-1','SYN-UNKNOWN','active');
    raise exception 'FAIL: unclassified fund unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.member_funds values ('M-1','DOES-NOT-EXIST','active');
    raise exception 'FAIL: unknown fund unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.member_funds values ('M-1','SYN-INACTIVE','active');
    raise exception 'FAIL: inactive fund unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.applications values ('APP-MALFORMED','{"funds":"SYN-MEMBER"}');
    raise exception 'FAIL: malformed application funds unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.applications values ('APP-UNKNOWN','{"funds":["NO-SUCH-FUND"]}');
    raise exception 'FAIL: unknown application fund unexpectedly accepted';
  exception when check_violation then null; end;
  begin
    insert into v10178_fixture.member_payments values ('PAY-NOLINK','M-2','SYN-MEMBER');
    raise exception 'FAIL: member payment without relationship unexpectedly accepted';
  exception when check_violation then null; end;
end
$$;

-- The same purpose boundary must apply to every authenticated business role.
-- These roles have direct INSERT grants; the trigger, not UI/Sync, rejects F5.
set local role v10178_admin;
do $$ begin
  begin
    insert into v10178_fixture.member_funds values ('M-2','SYN-WELFARE','active');
    raise exception 'FAIL: Admin-like role bypassed collection-only purpose';
  exception when check_violation then null; end;
  insert into v10178_fixture.fund_collections values ('COL-ADMIN','SYN-WELFARE');
end $$;
reset role;

set local role v10178_registrar;
do $$ begin
  begin
    insert into v10178_fixture.member_funds values ('M-2','SYN-WELFARE','active');
    raise exception 'FAIL: Registrar-like role bypassed collection-only purpose';
  exception when check_violation then null; end;
  insert into v10178_fixture.fund_collections values ('COL-REG','SYN-WELFARE');
end $$;
reset role;

-- Historical ended relationship is retained and remains eligible in this
-- prototype; this is a deliberately explicit test assumption, not a policy decision.
update v10178_fixture.member_funds
set status='ended'
where member_id='M-1' and fund_legacy_id='SYN-MEMBER';
insert into v10178_fixture.member_payments values ('PAY-HIST','M-1','SYN-MEMBER');

do $$
begin
  if (select count(*) from v10178_fixture.member_funds) <> 1 then
    raise exception 'Unexpected relationship fixture count';
  end if;
  if (select count(*) from v10178_fixture.member_payments) <> 2 then
    raise exception 'Expected current and historical payment fixtures';
  end if;
  if (select count(*) from v10178_fixture.claims) <> 1 then
    raise exception 'Expected one membership claim fixture';
  end if;
  if (select count(*) from v10178_fixture.applications) <> 1 then
    raise exception 'Expected one membership application fixture';
  end if;
  if (select count(*) from v10178_fixture.fund_collections) <> 3 then
    raise exception 'Expected original and Admin/Registrar collection fixtures';
  end if;
end
$$;

rollback;
