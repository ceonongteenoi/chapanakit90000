CREATE SCHEMA v10357_fixture;
CREATE TABLE v10357_fixture.profiles (
  subject_id text PRIMARY KEY,
  is_active boolean NOT NULL DEFAULT true,
  session_version bigint NOT NULL DEFAULT 1 CHECK (session_version > 0)
);
CREATE TABLE v10357_fixture.sessions (
  session_id text PRIMARY KEY,
  subject_id text NOT NULL REFERENCES v10357_fixture.profiles(subject_id),
  session_version bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE TABLE v10357_fixture.session_events (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  event_type text NOT NULL,
  resulting_version bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE OR REPLACE FUNCTION v10357_fixture.authorize_session(p_session_id text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM v10357_fixture.sessions s
    JOIN v10357_fixture.profiles p ON p.subject_id=s.subject_id
    WHERE s.session_id=p_session_id AND p.is_active
      AND s.session_version=p.session_version
      AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
  );
$$;

-- UPDATE acquires a row lock and increments from the latest committed version.
-- Concurrent requests therefore serialize and cannot lose a revocation.
CREATE OR REPLACE FUNCTION v10357_fixture.revoke_all_sessions(p_subject_id text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_version bigint;
BEGIN
  UPDATE v10357_fixture.profiles
  SET session_version=session_version+1
  WHERE subject_id=p_subject_id AND is_active
  RETURNING session_version INTO v_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'active profile not found'; END IF;
  INSERT INTO v10357_fixture.session_events(subject_id,event_type,resulting_version)
  VALUES (p_subject_id,'all-revoked',v_version);
  RETURN v_version;
END;
$$;
