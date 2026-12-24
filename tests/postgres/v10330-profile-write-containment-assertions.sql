\set ON_ERROR_STOP on
-- Provisioning trigger remains able to create a member profile after application DML revocation.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.v67_profiles WHERE user_id='00000000-0000-0000-0000-000000003004' AND app_role='member') THEN
    RAISE EXCEPTION 'signup provisioning failed';
  END IF;
  INSERT INTO auth.users(id,raw_app_meta_data,raw_user_meta_data)
  VALUES('00000000-0000-0000-0000-000000003005','{"app_role":"root"}','{"display_name":"Fallback User"}');
  IF NOT EXISTS (SELECT 1 FROM public.v67_profiles WHERE user_id='00000000-0000-0000-0000-000000003005' AND app_role='member') THEN
    RAISE EXCEPTION 'invalid metadata role did not fall back to member';
  END IF;
END $$;

-- Authenticated Admin cannot directly write the profile table but can use the narrow command.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003001',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    INSERT INTO public.v67_profiles(user_id,app_role) VALUES('00000000-0000-0000-0000-000000003006','member');
    RAISE EXCEPTION 'authenticated direct INSERT unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.v67_profiles SET app_role='member' WHERE user_id='00000000-0000-0000-0000-000000003002';
    RAISE EXCEPTION 'authenticated direct UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM public.v67_profiles WHERE user_id='00000000-0000-0000-0000-000000003002';
    RAISE EXCEPTION 'authenticated direct DELETE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.v10330_transition_profile(
    '00000000-0000-0000-0000-000000003004','registrar',true,'verified role change','v10330-key-01'
  );
END $$;
COMMIT;

-- Service role direct DML is denied too; it is not granted command execution.
SET ROLE service_role;
DO $$
BEGIN
  BEGIN
    UPDATE public.v67_profiles SET app_role='member' WHERE user_id='00000000-0000-0000-0000-000000003002';
    RAISE EXCEPTION 'service_role direct UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- First remove the second Admin while the first remains active, then prove the sole Admin cannot demote itself.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003001',true);
SET LOCAL ROLE authenticated;
SELECT public.v10330_transition_profile('00000000-0000-0000-0000-000000003002','registrar',true,'remove second admin','v10330-key-02');
DO $$
BEGIN
  BEGIN
    PERFORM public.v10330_transition_profile(
      '00000000-0000-0000-0000-000000003001','registrar',true,'last admin check','v10330-key-03'
    );
    RAISE EXCEPTION 'last active Admin demotion unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'last_active_admin' THEN RAISE; END IF;
  END;
END $$;
COMMIT;

-- Actor attribution must come from auth.uid(), not caller-supplied input.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_role_audit
    WHERE actor_id='00000000-0000-0000-0000-000000003001'
      AND target_id='00000000-0000-0000-0000-000000003004'
  ) THEN RAISE EXCEPTION 'audit actor attribution failed'; END IF;
END $$;


-- The command is not executable by anon or service_role, even though service_role bypasses RLS.
DO $$
BEGIN
  IF has_function_privilege('anon',
       'public.v10330_transition_profile(uuid,text,boolean,text,text)', 'EXECUTE')
     OR has_function_privilege('service_role',
       'public.v10330_transition_profile(uuid,text,boolean,text,text)', 'EXECUTE')
  THEN RAISE EXCEPTION 'untrusted role unexpectedly has command EXECUTE'; END IF;
  IF NOT has_function_privilege('authenticated',
       'public.v10330_transition_profile(uuid,text,boolean,text,text)', 'EXECUTE')
  THEN RAISE EXCEPTION 'authenticated command EXECUTE missing'; END IF;
END $$;

-- Missing auth.uid() and a non-Admin actor must both be rejected by the command.
BEGIN;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.v10330_transition_profile(
      '00000000-0000-0000-0000-000000003004','registrar',true,'missing identity','v10330-noauth-01'
    );
    RAISE EXCEPTION 'unauthenticated command unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'unauthenticated' THEN RAISE; END IF;
  END;
END $$;
COMMIT;

BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003003',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.v10330_transition_profile(
      '00000000-0000-0000-0000-000000003004','registrar',true,'registrar denied','v10330-nonadmin-01'
    );
    RAISE EXCEPTION 'non-Admin command unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'actor_not_authorized' THEN RAISE; END IF;
  END;
END $$;
COMMIT;

-- Read visibility remains scoped: members see only their own profile; Admins can inspect the roster.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003004',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE visible_rows integer;
BEGIN
  SELECT count(*) INTO visible_rows FROM public.v67_profiles;
  IF visible_rows <> 1 THEN
    RAISE EXCEPTION 'member profile visibility is not self-only; visible rows=%', visible_rows;
  END IF;
  BEGIN
    UPDATE public.v67_profiles SET display_name='unauthorized' WHERE user_id='00000000-0000-0000-0000-000000003004';
    RAISE EXCEPTION 'member direct UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
COMMIT;

BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003001',true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE visible_rows integer;
BEGIN
  SELECT count(*) INTO visible_rows FROM public.v67_profiles;
  IF visible_rows < 5 THEN
    RAISE EXCEPTION 'Admin roster visibility unexpectedly restricted; visible rows=%', visible_rows;
  END IF;
END $$;
COMMIT;

-- An inactive Admin profile must not authorize the command.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003007',true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.v10330_transition_profile(
      '00000000-0000-0000-0000-000000003004','registrar',true,'inactive admin denied','v10330-inactive-01'
    );
    RAISE EXCEPTION 'inactive Admin command unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'actor_not_authorized' THEN RAISE; END IF;
  END;
END $$;
COMMIT;

-- Replaying an identical request returns the original operation; changing its payload conflicts.
-- Run this assertion as the fixture owner so the test does not grant application roles
-- read access to the private operation ledger merely to inspect its generated identifier.
DO $$
DECLARE first_id bigint; replay_id bigint;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003001',false);
  SELECT id INTO first_id FROM public.staff_role_operations WHERE idempotency_key='v10330-key-01';
  replay_id := public.v10330_transition_profile(
    '00000000-0000-0000-0000-000000003004','registrar',true,'verified role change','v10330-key-01'
  );
  IF first_id IS NULL OR replay_id <> first_id THEN
    RAISE EXCEPTION 'idempotent replay did not return original operation';
  END IF;
  BEGIN
    PERFORM public.v10330_transition_profile(
      '00000000-0000-0000-0000-000000003004','collector',true,'verified role change','v10330-key-01'
    );
    RAISE EXCEPTION 'idempotency payload mismatch unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'idempotency_conflict' THEN RAISE; END IF;
  END;
END $$;


-- An audit-write failure must roll back both the profile mutation and operation ledger row.
CREATE OR REPLACE FUNCTION public.v10330_force_audit_failure()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $fn$
BEGIN
  RAISE EXCEPTION 'injected_audit_failure';
END;
$fn$;
CREATE TRIGGER v10330_injected_audit_failure
BEFORE INSERT ON public.staff_role_audit
FOR EACH ROW EXECUTE FUNCTION public.v10330_force_audit_failure();

DO $$
DECLARE before_role text; after_role text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000003001',false);
  SELECT app_role INTO before_role FROM public.v67_profiles
  WHERE user_id='00000000-0000-0000-0000-000000003005';
  BEGIN
    PERFORM public.v10330_transition_profile(
      '00000000-0000-0000-0000-000000003005','auditor',true,'rollback audit failure','v10330-rollback-01'
    );
    RAISE EXCEPTION 'audit failure did not abort transition';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'injected_audit_failure' THEN RAISE; END IF;
  END;
  SELECT app_role INTO after_role FROM public.v67_profiles
  WHERE user_id='00000000-0000-0000-0000-000000003005';
  IF after_role IS DISTINCT FROM before_role THEN
    RAISE EXCEPTION 'profile mutation survived audit failure';
  END IF;
  IF EXISTS (SELECT 1 FROM public.staff_role_operations WHERE idempotency_key='v10330-rollback-01') THEN
    RAISE EXCEPTION 'operation ledger row survived audit failure';
  END IF;
END $$;

DROP TRIGGER v10330_injected_audit_failure ON public.staff_role_audit;
DROP FUNCTION public.v10330_force_audit_failure();
