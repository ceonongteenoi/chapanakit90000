CREATE SCHEMA v10353_fixture;
CREATE TABLE v10353_fixture.profiles (
  subject_id text PRIMARY KEY,
  revision bigint NOT NULL,
  role_name text NOT NULL
);
CREATE TABLE v10353_fixture.outbox (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  revision bigint NOT NULL,
  job_kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (subject_id, revision, job_kind)
);
CREATE OR REPLACE FUNCTION v10353_fixture.apply_transition(
  p_subject_id text,
  p_revision bigint,
  p_role_name text,
  p_fail_after_profile boolean DEFAULT false
) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO v10353_fixture.profiles(subject_id, revision, role_name)
  VALUES (p_subject_id, p_revision, p_role_name)
  ON CONFLICT (subject_id) DO UPDATE
    SET revision = EXCLUDED.revision, role_name = EXCLUDED.role_name
    WHERE v10353_fixture.profiles.revision < EXCLUDED.revision;

  IF p_fail_after_profile THEN
    RAISE EXCEPTION 'injected failure between profile and outbox writes';
  END IF;

  INSERT INTO v10353_fixture.outbox(subject_id, revision, job_kind)
  VALUES (p_subject_id, p_revision, 'role-transition')
  ON CONFLICT (subject_id, revision, job_kind) DO NOTHING;
END;
$$;
