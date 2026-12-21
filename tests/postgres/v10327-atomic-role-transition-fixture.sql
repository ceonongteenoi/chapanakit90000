-- DISPOSABLE TEST FIXTURE ONLY. Never apply to Supabase Production.
CREATE SCHEMA auth;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

CREATE TABLE public.staff_profiles (
  id uuid PRIMARY KEY,
  app_role text NOT NULL CHECK (app_role IN ('admin','registrar','member')),
  is_active boolean NOT NULL DEFAULT true,
  can_manage_staff boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1
);

CREATE TABLE public.staff_role_operations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  actor_id uuid NOT NULL,
  target_id uuid NOT NULL,
  requested_role text NOT NULL,
  requested_active boolean NOT NULL,
  reason text NOT NULL,
  result_version integer NOT NULL,
  result_role text NOT NULL,
  result_active boolean NOT NULL,
  active_admin_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.staff_role_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  operation_id bigint NOT NULL UNIQUE REFERENCES public.staff_role_operations(id),
  actor_id uuid NOT NULL,
  target_id uuid NOT NULL,
  old_role text NOT NULL,
  new_role text NOT NULL,
  old_active boolean NOT NULL,
  new_active boolean NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.v10327_transition_staff_role(
  p_target_id uuid,
  p_role text,
  p_active boolean,
  p_reason text,
  p_idempotency_key text,
  p_expected_version integer
)
RETURNS TABLE(operation_id bigint, target_version integer, active_admin_count integer, replayed boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $fn$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.staff_role_operations%ROWTYPE;
  v_target public.staff_profiles%ROWTYPE;
  v_old_role text;
  v_old_active boolean;
  v_admin_count integer;
  v_operation_id bigint;
  v_version integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  PERFORM pg_advisory_xact_lock(10327, 1);

  IF NOT EXISTS (
    SELECT 1 FROM public.staff_profiles
    WHERE id = v_actor AND app_role = 'admin' AND is_active AND can_manage_staff
  ) THEN RAISE EXCEPTION 'actor_not_authorized'; END IF;

  IF p_target_id IS NULL OR p_role NOT IN ('admin','registrar','member')
     OR p_active IS NULL OR length(btrim(coalesce(p_reason,''))) < 5
     OR length(btrim(coalesce(p_idempotency_key,''))) < 8 THEN
    RAISE EXCEPTION 'invalid_request';
  END IF;

  SELECT * INTO v_existing
  FROM public.staff_role_operations
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.actor_id <> v_actor
       OR v_existing.target_id <> p_target_id
       OR v_existing.requested_role <> p_role
       OR v_existing.requested_active <> p_active
       OR v_existing.reason <> btrim(p_reason) THEN
      RAISE EXCEPTION 'idempotency_conflict';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.result_version,
                        v_existing.active_admin_count, true;
    RETURN;
  END IF;

  SELECT * INTO v_target FROM public.staff_profiles WHERE id = p_target_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF v_target.version <> p_expected_version THEN RAISE EXCEPTION 'stale_version'; END IF;

  v_old_role := v_target.app_role;
  v_old_active := v_target.is_active;
  SELECT count(*) INTO v_admin_count
  FROM public.staff_profiles WHERE app_role = 'admin' AND is_active;

  IF v_old_role = 'admin' AND v_old_active
     AND NOT (p_role = 'admin' AND p_active)
     AND v_admin_count <= 1 THEN
    RAISE EXCEPTION 'last_active_admin';
  END IF;

  UPDATE public.staff_profiles
  SET app_role = p_role, is_active = p_active, version = version + 1
  WHERE id = p_target_id
  RETURNING version INTO v_version;

  -- Failure injection is controlled only by the disposable test session.
  IF current_setting('app.v10327_fail_after_update', true) = 'on' THEN
    RAISE EXCEPTION 'injected_failure';
  END IF;

  SELECT count(*) INTO v_admin_count
  FROM public.staff_profiles WHERE app_role = 'admin' AND is_active;

  INSERT INTO public.staff_role_operations (
    idempotency_key, actor_id, target_id, requested_role, requested_active,
    reason, result_version, result_role, result_active, active_admin_count
  ) VALUES (
    p_idempotency_key, v_actor, p_target_id, p_role, p_active,
    btrim(p_reason), v_version, p_role, p_active, v_admin_count
  ) RETURNING id INTO v_operation_id;

  INSERT INTO public.staff_role_audit (
    operation_id, actor_id, target_id, old_role, new_role,
    old_active, new_active, reason
  ) VALUES (
    v_operation_id, v_actor, p_target_id, v_old_role, p_role,
    v_old_active, p_active, btrim(p_reason)
  );

  RETURN QUERY SELECT v_operation_id, v_version, v_admin_count, false;
END;
$fn$;

INSERT INTO public.staff_profiles (id, app_role, is_active, can_manage_staff) VALUES
('00000000-0000-0000-0000-000000001001','admin',true,true),
('00000000-0000-0000-0000-000000001002','admin',true,true),
('00000000-0000-0000-0000-000000001003','registrar',true,false),
('00000000-0000-0000-0000-000000001004','member',true,false);

-- The fixture is intentionally isolated and uses synthetic identities only.
