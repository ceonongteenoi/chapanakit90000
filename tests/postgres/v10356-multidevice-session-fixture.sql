CREATE SCHEMA v10356_fixture;
CREATE TABLE v10356_fixture.profiles (
  subject_id text PRIMARY KEY,
  is_active boolean NOT NULL DEFAULT true,
  session_version bigint NOT NULL DEFAULT 1 CHECK (session_version > 0)
);
CREATE TABLE v10356_fixture.sessions (
  session_id text PRIMARY KEY,
  subject_id text NOT NULL REFERENCES v10356_fixture.profiles(subject_id),
  device_id text NOT NULL,
  session_version bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE v10356_fixture.session_events (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('device-revoked','all-revoked')),
  device_id text,
  session_version bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE OR REPLACE FUNCTION v10356_fixture.authorize_session(p_session_id text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1
    FROM v10356_fixture.sessions s
    JOIN v10356_fixture.profiles p ON p.subject_id = s.subject_id
    WHERE s.session_id = p_session_id
      AND p.is_active = true
      AND s.session_version = p.session_version
      AND s.revoked_at IS NULL
      AND s.expires_at > clock_timestamp()
  );
$$;

CREATE OR REPLACE FUNCTION v10356_fixture.revoke_device_session(
  p_subject_id text, p_device_id text
) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE v_count integer;
BEGIN
  UPDATE v10356_fixture.sessions
  SET revoked_at = clock_timestamp()
  WHERE subject_id = p_subject_id
    AND device_id = p_device_id
    AND revoked_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  INSERT INTO v10356_fixture.session_events(subject_id,event_type,device_id,session_version)
  SELECT p_subject_id,'device-revoked',p_device_id,session_version
  FROM v10356_fixture.profiles WHERE subject_id=p_subject_id;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION v10356_fixture.revoke_all_sessions(p_subject_id text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_version bigint;
BEGIN
  UPDATE v10356_fixture.profiles
  SET session_version = session_version + 1
  WHERE subject_id = p_subject_id
  RETURNING session_version INTO v_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile not found'; END IF;
  INSERT INTO v10356_fixture.session_events(subject_id,event_type,session_version)
  VALUES (p_subject_id,'all-revoked',v_version);
  RETURN v_version;
END;
$$;
