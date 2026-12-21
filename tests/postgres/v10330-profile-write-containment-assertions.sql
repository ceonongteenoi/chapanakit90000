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
