\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS v10325_fixture;
DROP TABLE IF EXISTS v10325_fixture.staff_profiles CASCADE;
CREATE TABLE v10325_fixture.staff_profiles (
  user_id uuid PRIMARY KEY,
  app_role text NOT NULL,
  is_active boolean NOT NULL
);
CREATE OR REPLACE FUNCTION v10325_fixture.demote_admin(p_user_id uuid, p_hold_seconds integer DEFAULT 1)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog, v10325_fixture
AS $$
DECLARE
  v_is_admin boolean;
  v_active boolean;
  v_admin_count integer;
BEGIN
  IF p_hold_seconds < 0 OR p_hold_seconds > 5 THEN
    RAISE EXCEPTION 'invalid hold duration';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(10325, 1);
  SELECT app_role = 'admin', is_active
    INTO v_is_admin, v_active
    FROM v10325_fixture.staff_profiles
    WHERE user_id = p_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'target profile missing';
  END IF;
  IF v_is_admin AND v_active THEN
    SELECT count(*)::integer INTO v_admin_count
      FROM v10325_fixture.staff_profiles
      WHERE app_role = 'admin' AND is_active;
    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'last active admin cannot be demoted';
    END IF;
    PERFORM pg_catalog.pg_sleep(p_hold_seconds);
  END IF;
  UPDATE v10325_fixture.staff_profiles
    SET app_role = 'registrar'
    WHERE user_id = p_user_id;
  SELECT count(*)::integer INTO v_admin_count
    FROM v10325_fixture.staff_profiles
    WHERE app_role = 'admin' AND is_active;
  RETURN v_admin_count;
END;
$$;
