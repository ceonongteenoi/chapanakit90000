\set ON_ERROR_STOP on
-- Authentication and authorization boundaries.
BEGIN;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$ BEGIN
  PERFORM * FROM public.v10327_transition_staff_role(
    '00000000-0000-0000-0000-000000001004','registrar',true,'test reason','unauth-key-001',1
  );
  RAISE EXCEPTION 'expected unauthenticated rejection';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'unauthenticated' THEN RAISE; END IF;
END $$;
COMMIT;

BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001004',true);
DO $$ BEGIN
  PERFORM * FROM public.v10327_transition_staff_role(
    '00000000-0000-0000-0000-000000001003','registrar',true,'test reason','member-key-001',1
  );
  RAISE EXCEPTION 'expected actor_not_authorized rejection';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'actor_not_authorized' THEN RAISE; END IF;
END $$;
COMMIT;

-- Client cannot supply actor identity: command signature has no actor parameter.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n
  FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
  WHERE ns.nspname='public' AND p.proname='v10327_transition_staff_role'
    AND p.pronargs=6;
  IF n <> 1 THEN RAISE EXCEPTION 'unexpected command signature'; END IF;
END $$;

-- Idempotency replay returns the same operation and does not increment version twice.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001001',true);
CREATE TEMP TABLE first_result AS
SELECT * FROM public.v10327_transition_staff_role(
  '00000000-0000-0000-0000-000000001003','registrar',true,'role assignment review','idem-key-0001',1
);
CREATE TEMP TABLE replay_result AS
SELECT * FROM public.v10327_transition_staff_role(
  '00000000-0000-0000-0000-000000001003','registrar',true,'role assignment review','idem-key-0001',1
);
DO $$ BEGIN
  IF (SELECT operation_id FROM first_result) <> (SELECT operation_id FROM replay_result)
     OR (SELECT replayed FROM replay_result) IS NOT TRUE
     OR (SELECT version FROM public.staff_profiles WHERE id='00000000-0000-0000-0000-000000001003') <> 2
  THEN RAISE EXCEPTION 'idempotency replay failed'; END IF;
END $$;
COMMIT;

-- Reusing the same key with a changed payload is rejected.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001001',true);
DO $$ BEGIN
  PERFORM * FROM public.v10327_transition_staff_role(
    '00000000-0000-0000-0000-000000001003','member',true,'role assignment review','idem-key-0001',2
  );
  RAISE EXCEPTION 'expected idempotency_conflict';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'idempotency_conflict' THEN RAISE; END IF;
END $$;
COMMIT;

-- Stale version and injected failure both leave profile, operation, and audit unchanged.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001001',true);
DO $$ BEGIN
  PERFORM * FROM public.v10327_transition_staff_role(
    '00000000-0000-0000-0000-000000001003','registrar',true,'stale version test','stale-key-001',1
  );
  RAISE EXCEPTION 'expected stale_version';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'stale_version' THEN RAISE; END IF;
END $$;
SELECT set_config('app.v10327_fail_after_update','on',true);
DO $$ BEGIN
  PERFORM * FROM public.v10327_transition_staff_role(
    '00000000-0000-0000-0000-000000001004','registrar',true,'failure rollback test','fail-key-001',1
  );
  RAISE EXCEPTION 'expected injected_failure';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'injected_failure' THEN RAISE; END IF;
END $$;
SELECT set_config('app.v10327_fail_after_update','off',true);
DO $$ BEGIN
  IF (SELECT app_role FROM public.staff_profiles WHERE id='00000000-0000-0000-0000-000000001004') <> 'member'
     OR (SELECT version FROM public.staff_profiles WHERE id='00000000-0000-0000-0000-000000001004') <> 1
     OR EXISTS (SELECT 1 FROM public.staff_role_operations WHERE idempotency_key='fail-key-001')
     OR EXISTS (SELECT 1 FROM public.staff_role_audit WHERE target_id='00000000-0000-0000-0000-000000001004')
  THEN RAISE EXCEPTION 'failure rollback was not atomic'; END IF;
END $$;
COMMIT;

-- Sole active Admin cannot be demoted.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000001001',true);
SELECT public.v10327_transition_staff_role(
  '00000000-0000-0000-0000-000000001002','member',true,'remove second admin','demote-key-001',1
);
DO $$ BEGIN
  PERFORM * FROM public.v10327_transition_staff_role(
    '00000000-0000-0000-0000-000000001001','registrar',true,'last admin protection','last-key-001',1
  );
  RAISE EXCEPTION 'expected last_active_admin';
EXCEPTION WHEN OTHERS THEN
  IF SQLERRM <> 'last_active_admin' THEN RAISE; END IF;
END $$;
COMMIT;

DO $$ BEGIN
  IF (SELECT count(*) FROM public.staff_profiles WHERE app_role='admin' AND is_active) <> 1
  THEN RAISE EXCEPTION 'last Admin invariant failed'; END IF;
END $$;
