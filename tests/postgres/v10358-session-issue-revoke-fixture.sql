CREATE SCHEMA v10358_fixture;
CREATE TABLE v10358_fixture.profiles (
  subject_id text PRIMARY KEY,
  is_active boolean NOT NULL DEFAULT true,
  session_version bigint NOT NULL DEFAULT 1 CHECK (session_version > 0)
);
CREATE TABLE v10358_fixture.sessions (
  session_id text PRIMARY KEY,
  subject_id text NOT NULL REFERENCES v10358_fixture.profiles(subject_id),
  session_version bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE TABLE v10358_fixture.session_events (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('issued','all-revoked')),
  session_id text,
  session_version bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Both issue and revoke serialize on the canonical profile row.
CREATE OR REPLACE FUNCTION v10358_fixture.issue_session(
  p_subject_id text, p_session_id text
) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_version bigint; v_active boolean;
BEGIN
  SELECT session_version,is_active INTO v_version,v_active
  FROM v10358_fixture.profiles
  WHERE subject_id=p_subject_id
  FOR UPDATE;
  IF NOT FOUND OR NOT v_active THEN RAISE EXCEPTION 'active profile not found'; END IF;

  INSERT INTO v10358_fixture.sessions(session_id,subject_id,session_version,expires_at)
  VALUES(p_session_id,p_subject_id,v_version,clock_timestamp()+interval '1 hour');

  INSERT INTO v10358_fixture.session_events(subject_id,event_type,session_id,session_version)
  VALUES(p_subject_id,'issued',p_session_id,v_version);
  RETURN v_version;
END;
$$;

CREATE OR REPLACE FUNCTION v10358_fixture.revoke_all_sessions(p_subject_id text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_version bigint;
BEGIN
  UPDATE v10358_fixture.profiles
  SET session_version=session_version+1
  WHERE subject_id=p_subject_id AND is_active
  RETURNING session_version INTO v_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'active profile not found'; END IF;

  INSERT INTO v10358_fixture.session_events(subject_id,event_type,session_version)
  VALUES(p_subject_id,'all-revoked',v_version);
  RETURN v_version;
END;
$$;

CREATE OR REPLACE FUNCTION v10358_fixture.authorize_session(p_session_id text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM v10358_fixture.sessions s
    JOIN v10358_fixture.profiles p ON p.subject_id=s.subject_id
    WHERE s.session_id=p_session_id
      AND p.is_active
      AND s.session_version=p.session_version
      AND s.revoked_at IS NULL
      AND s.expires_at>clock_timestamp()
  );
$$;
