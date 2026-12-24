-- DISPOSABLE PostgreSQL 17 fixture. Synthetic data only; never run on Production.
-- PostgreSQL roles are cluster-wide, so allow the fixture to be loaded into
-- more than one disposable database in the same CI service.
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE SCHEMA auth;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY,
  raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

CREATE TABLE public.v67_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  app_role text NOT NULL DEFAULT 'member'
    CHECK (app_role IN ('admin','executive','treasurer','registrar','collector','auditor','member')),
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.v67_profiles ENABLE ROW LEVEL SECURITY;

-- SECURITY DEFINER helper avoids recursive RLS when policies inspect the actor's own profile.
CREATE OR REPLACE FUNCTION public.v10330_is_current_actor_active_admin()
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
BEGIN
  -- PL/pgSQL prevents SQL-function inlining into the policy expression, which
  -- otherwise causes PostgreSQL to detect recursive policy expansion.
  RETURN EXISTS (
    SELECT 1 FROM public.v67_profiles p
    WHERE p.user_id = auth.uid() AND p.app_role = 'admin' AND p.is_active
  );
END;
$fn$;
ALTER FUNCTION public.v10330_is_current_actor_active_admin() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.v10330_is_current_actor_active_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.v10330_is_current_actor_active_admin() TO authenticated;

CREATE POLICY v67_profiles_read ON public.v67_profiles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.v10330_is_current_actor_active_admin());
CREATE POLICY v67_profiles_admin_insert ON public.v67_profiles FOR INSERT TO authenticated
  WITH CHECK (public.v10330_is_current_actor_active_admin());
CREATE POLICY v67_profiles_admin_update ON public.v67_profiles FOR UPDATE TO authenticated
  USING (public.v10330_is_current_actor_active_admin())
  WITH CHECK (public.v10330_is_current_actor_active_admin());
CREATE POLICY v67_profiles_admin_delete ON public.v67_profiles FOR DELETE TO authenticated
  USING (public.v10330_is_current_actor_active_admin());

GRANT USAGE ON SCHEMA public, auth TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.v67_profiles TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON auth.users TO service_role;

-- The signup trigger is intentionally a narrow database-owner pathway.
CREATE OR REPLACE FUNCTION public.v67_handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE r text;
BEGIN
  r := COALESCE(NEW.raw_app_meta_data ->> 'app_role', 'member');
  IF r NOT IN ('admin','executive','treasurer','registrar','collector','auditor','member') THEN
    r := 'member';
  END IF;
  INSERT INTO public.v67_profiles(user_id, display_name, app_role)
  VALUES (NEW.id,
          COALESCE(NEW.raw_user_meta_data ->> 'display_name', NEW.raw_user_meta_data ->> 'name'),
          r)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$fn$;
ALTER FUNCTION public.v67_handle_new_user() OWNER TO postgres;
CREATE TRIGGER v67_on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.v67_handle_new_user();

CREATE TABLE public.staff_role_operations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  idempotency_key text UNIQUE NOT NULL,
  actor_id uuid NOT NULL,
  target_id uuid NOT NULL,
  requested_role text NOT NULL,
  requested_active boolean NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.staff_role_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  operation_id bigint UNIQUE NOT NULL REFERENCES public.staff_role_operations(id),
  actor_id uuid NOT NULL,
  target_id uuid NOT NULL,
  old_role text NOT NULL,
  new_role text NOT NULL,
  reason text NOT NULL
);

-- Revoke direct table writes only after the approved command exists in this disposable model.
REVOKE INSERT, UPDATE, DELETE ON public.v67_profiles FROM authenticated, service_role;
GRANT SELECT ON public.v67_profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.v10330_transition_profile(
  p_target uuid, p_role text, p_active boolean, p_reason text, p_key text
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  actor uuid := auth.uid();
  old_role text;
  old_active boolean;
  operation_id bigint;
  existing public.staff_role_operations%ROWTYPE;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'unauthenticated'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(10330, 1);
  IF NOT EXISTS (
    SELECT 1 FROM public.v67_profiles p
    WHERE p.user_id = actor AND p.app_role = 'admin' AND p.is_active
  ) THEN RAISE EXCEPTION 'actor_not_authorized'; END IF;
  IF p_role NOT IN ('admin','executive','treasurer','registrar','collector','auditor','member')
     OR p_active IS NULL OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_reason,''))) < 5
     OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_key,''))) < 8
  THEN RAISE EXCEPTION 'invalid_request'; END IF;

  SELECT * INTO existing FROM public.staff_role_operations WHERE idempotency_key=p_key;
  IF FOUND THEN
    IF existing.actor_id <> actor OR existing.target_id <> p_target
       OR existing.requested_role <> p_role OR existing.requested_active <> p_active
       OR existing.reason <> pg_catalog.btrim(p_reason)
    THEN RAISE EXCEPTION 'idempotency_conflict'; END IF;
    RETURN existing.id;
  END IF;

  SELECT app_role, is_active INTO old_role, old_active
  FROM public.v67_profiles WHERE user_id=p_target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF old_role='admin' AND old_active AND NOT (p_role='admin' AND p_active)
     AND (SELECT count(*) FROM public.v67_profiles WHERE app_role='admin' AND is_active) <= 1
  THEN RAISE EXCEPTION 'last_active_admin'; END IF;

  UPDATE public.v67_profiles SET app_role=p_role, is_active=p_active, updated_at=now()
  WHERE user_id=p_target;
  INSERT INTO public.staff_role_operations(idempotency_key,actor_id,target_id,requested_role,requested_active,reason)
  VALUES(p_key,actor,p_target,p_role,p_active,pg_catalog.btrim(p_reason))
  RETURNING id INTO operation_id;
  INSERT INTO public.staff_role_audit(operation_id,actor_id,target_id,old_role,new_role,reason)
  VALUES(operation_id,actor,p_target,old_role,p_role,pg_catalog.btrim(p_reason));
  RETURN operation_id;
END;
$fn$;
ALTER FUNCTION public.v10330_transition_profile(uuid,text,boolean,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.v10330_transition_profile(uuid,text,boolean,text,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.v10330_transition_profile(uuid,text,boolean,text,text) TO authenticated;

-- Synthetic actors are inserted by the database owner, not by application roles.
INSERT INTO auth.users(id,raw_app_meta_data,raw_user_meta_data) VALUES
('00000000-0000-0000-0000-000000003001','{"app_role":"admin"}','{"display_name":"Admin A"}'),
('00000000-0000-0000-0000-000000003002','{"app_role":"admin"}','{"display_name":"Admin B"}'),
('00000000-0000-0000-0000-000000003003','{"app_role":"registrar"}','{"display_name":"Registrar"}'),
('00000000-0000-0000-0000-000000003004','{"app_role":"member"}','{"display_name":"Member"}'),
('00000000-0000-0000-0000-000000003007','{"app_role":"admin"}','{"display_name":"Inactive Admin"}');
UPDATE public.v67_profiles SET is_active=false WHERE user_id='00000000-0000-0000-0000-000000003007';
