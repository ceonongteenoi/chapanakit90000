CREATE SCHEMA v10354_fixture;
CREATE TABLE v10354_fixture.profiles (
  subject_id text PRIMARY KEY,
  role_name text NOT NULL CHECK (role_name IN ('admin','staff','member')),
  is_active boolean NOT NULL DEFAULT true,
  revision bigint NOT NULL CHECK (revision > 0)
);
CREATE TABLE v10354_fixture.auth_claims_shadow (
  subject_id text PRIMARY KEY,
  app_metadata_role text NOT NULL
);
CREATE TABLE v10354_fixture.role_audit (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  actor_id text NOT NULL,
  old_role text NOT NULL,
  new_role text NOT NULL,
  revision bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE v10354_fixture.outbox (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  revision bigint NOT NULL,
  job_kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(subject_id, revision, job_kind)
);

-- The profiles row is the only authority for this contract. Shadow auth claims
-- are deliberately present to prove that stale metadata is not consulted.
CREATE OR REPLACE FUNCTION v10354_fixture.apply_role_transition(
  p_subject_id text,
  p_revision bigint,
  p_new_role text,
  p_actor_id text
) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_old_role text;
  v_active boolean;
  v_current_revision bigint;
  v_other_admins bigint;
BEGIN
  -- Serialize role transitions so concurrent demotions cannot both pass
  -- the last-active-admin invariant.
  PERFORM pg_advisory_xact_lock(hashtext('v10354-role-transition-global-lock'));

  SELECT role_name, is_active, revision
    INTO v_old_role, v_active, v_current_revision
    FROM v10354_fixture.profiles
    WHERE subject_id = p_subject_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found';
  END IF;
  IF NOT v_active THEN
    RAISE EXCEPTION 'inactive profile cannot transition';
  END IF;
  IF p_revision <= v_current_revision THEN
    RAISE EXCEPTION 'stale or non-increasing revision';
  END IF;
  IF p_new_role NOT IN ('admin','staff','member') THEN
    RAISE EXCEPTION 'unsupported role';
  END IF;

  IF v_old_role = 'admin' AND p_new_role <> 'admin' THEN
    SELECT count(*) INTO v_other_admins
      FROM v10354_fixture.profiles
      WHERE role_name = 'admin'
        AND is_active = true
        AND subject_id <> p_subject_id;
    IF v_other_admins = 0 THEN
      RAISE EXCEPTION 'cannot demote the last active admin';
    END IF;
  END IF;

  UPDATE v10354_fixture.profiles
    SET role_name = p_new_role, revision = p_revision
    WHERE subject_id = p_subject_id;

  INSERT INTO v10354_fixture.role_audit
    (subject_id, actor_id, old_role, new_role, revision)
  VALUES (p_subject_id, p_actor_id, v_old_role, p_new_role, p_revision);

  INSERT INTO v10354_fixture.outbox(subject_id, revision, job_kind)
  VALUES (p_subject_id, p_revision, 'role-transition')
  ON CONFLICT (subject_id, revision, job_kind) DO NOTHING;
END;
$$;
