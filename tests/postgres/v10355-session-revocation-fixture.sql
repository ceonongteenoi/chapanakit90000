CREATE SCHEMA v10355_fixture;
CREATE TABLE v10355_fixture.profiles (
  subject_id text PRIMARY KEY,
  role_name text NOT NULL CHECK (role_name IN ('admin','staff','member')),
  is_active boolean NOT NULL DEFAULT true,
  session_version bigint NOT NULL DEFAULT 1 CHECK (session_version > 0),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0)
);
CREATE TABLE v10355_fixture.session_audit (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  previous_version bigint NOT NULL,
  current_version bigint NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- A session is valid only when its embedded version matches the current
-- canonical profile version. Claimed role metadata is intentionally ignored.
CREATE OR REPLACE FUNCTION v10355_fixture.authorize(
  p_subject_id text,
  p_presented_session_version bigint,
  p_claimed_role text,
  p_required_role text
) RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM v10355_fixture.profiles p
    WHERE p.subject_id = p_subject_id
      AND p.is_active = true
      AND p.session_version = p_presented_session_version
      AND CASE p.role_name
        WHEN 'admin' THEN 3
        WHEN 'staff' THEN 2
        WHEN 'member' THEN 1
        ELSE 0
      END >= CASE p_required_role
        WHEN 'admin' THEN 3
        WHEN 'staff' THEN 2
        WHEN 'member' THEN 1
        ELSE 99
      END
  );
$$;

CREATE OR REPLACE FUNCTION v10355_fixture.transition_role(
  p_subject_id text,
  p_new_role text,
  p_expected_revision bigint
) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  v_old_version bigint;
  v_new_version bigint;
BEGIN
  SELECT session_version INTO v_old_version
  FROM v10355_fixture.profiles
  WHERE subject_id = p_subject_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile not found'; END IF;

  UPDATE v10355_fixture.profiles
  SET role_name = p_new_role,
      session_version = session_version + 1,
      revision = revision + 1
  WHERE subject_id = p_subject_id
    AND revision = p_expected_revision
  RETURNING session_version INTO v_new_version;

  IF NOT FOUND THEN RAISE EXCEPTION 'stale profile revision'; END IF;

  INSERT INTO v10355_fixture.session_audit
    (subject_id, previous_version, current_version, reason)
  VALUES (p_subject_id, v_old_version, v_new_version, 'role-change');

  RETURN v_new_version;
END;
$$;
