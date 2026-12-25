-- V103.76 assertions for isolated disposable PostgreSQL fixture.
\set ON_ERROR_STOP on

do $$
declare
  v_count integer;
  v_application_id uuid;
begin
  select count(*) into v_count
    from v10376_replay_fixture.replay_requests
   where request_id = '55555555-5555-4555-8555-555555555555';
  if v_count <> 1 then raise exception 'expected exactly one replay row, got %', v_count; end if;

  select count(*) into v_count
    from v10376_replay_fixture.applications
   where request_id = '55555555-5555-4555-8555-555555555555';
  if v_count <> 1 then raise exception 'expected exactly one application, got %', v_count; end if;

  select application_id into v_application_id
    from v10376_replay_fixture.replay_requests
   where request_id = '55555555-5555-4555-8555-555555555555'
     and status = 'completed';
  if v_application_id is null then raise exception 'replay row is not completed'; end if;

  if (select count(distinct application_id)
        from v10376_replay_fixture.replay_requests
       where request_id = '55555555-5555-4555-8555-555555555555') <> 1 then
    raise exception 'concurrent callers did not converge on one application ID';
  end if;
end
$$;

-- A different actor or payload may not reuse the same request UUID.
do $$
begin
  begin
    perform v10376_replay_fixture.submit(
      '55555555-5555-4555-8555-555555555555',
      '66666666-6666-4666-8666-666666666666',
      repeat('a', 64)
    );
    raise exception 'expected actor conflict';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'REPLAY_CONFLICT' then raise; end if;
  end;

  begin
    perform v10376_replay_fixture.submit(
      '55555555-5555-4555-8555-555555555555',
      '11111111-1111-4111-8111-111111111111',
      repeat('b', 64)
    );
    raise exception 'expected payload conflict';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'REPLAY_CONFLICT' then raise; end if;
  end;
end
$$;

-- A failure after reservation must roll back the reservation as well.
do $$
declare
  v_count integer;
begin
  select count(*) into v_count
    from v10376_replay_fixture.replay_requests
   where request_id = '77777777-7777-4777-8777-777777777777';
  if v_count <> 0 then raise exception 'rollback fixture request unexpectedly exists'; end if;
end
$$;

select 'V103.76 assertions passed' as result;
