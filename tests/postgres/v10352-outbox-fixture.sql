\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS v10352_fixture;
DROP TABLE IF EXISTS v10352_fixture.outbox CASCADE;
CREATE TABLE v10352_fixture.outbox (
  id bigserial PRIMARY KEY,
  subject_id text NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  job_kind text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','leased','completed')),
  lease_owner text,
  lease_generation bigint NOT NULL DEFAULT 0,
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  UNIQUE(subject_id, revision, job_kind)
);
CREATE OR REPLACE FUNCTION v10352_fixture.enqueue(p_subject text,p_revision bigint,p_kind text)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,v10352_fixture AS $$
DECLARE v_id bigint;
BEGIN
  IF p_subject IS NULL OR btrim(p_subject)='' OR p_revision IS NULL OR p_revision<1 OR p_kind IS NULL OR btrim(p_kind)='' THEN
    RAISE EXCEPTION 'invalid_job';
  END IF;
  INSERT INTO v10352_fixture.outbox(subject_id,revision,job_kind)
  VALUES(p_subject,p_revision,p_kind)
  ON CONFLICT(subject_id,revision,job_kind) DO NOTHING;
  SELECT id INTO v_id FROM v10352_fixture.outbox
   WHERE subject_id=p_subject AND revision=p_revision AND job_kind=p_kind;
  RETURN v_id;
END $$;
CREATE OR REPLACE FUNCTION v10352_fixture.claim(p_worker text,p_ttl_seconds integer DEFAULT 30)
RETURNS TABLE(job_id bigint,subject_id text,revision bigint,job_kind text,lease_generation bigint)
LANGUAGE plpgsql SET search_path=pg_catalog,v10352_fixture AS $$
BEGIN
 IF p_worker IS NULL OR btrim(p_worker)='' OR p_ttl_seconds<1 OR p_ttl_seconds>3600 THEN RAISE EXCEPTION 'invalid_lease'; END IF;
 RETURN QUERY
 WITH candidate AS (
   SELECT o.id FROM v10352_fixture.outbox o
   WHERE o.state='pending' OR (o.state='leased' AND o.lease_expires_at<=clock_timestamp())
   ORDER BY o.id
   FOR UPDATE SKIP LOCKED
   LIMIT 1
 )
 UPDATE v10352_fixture.outbox o
 SET state='leased',lease_owner=p_worker,lease_generation=o.lease_generation+1,
     lease_expires_at=clock_timestamp()+make_interval(secs=>p_ttl_seconds),attempts=o.attempts+1
 FROM candidate c WHERE o.id=c.id
 RETURNING o.id,o.subject_id,o.revision,o.job_kind,o.lease_generation;
END $$;
CREATE OR REPLACE FUNCTION v10352_fixture.finish(p_id bigint,p_worker text,p_generation bigint)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,v10352_fixture AS $$
DECLARE n integer;
BEGIN
 UPDATE v10352_fixture.outbox SET state='completed',lease_owner=NULL
 WHERE id=p_id AND state='leased' AND lease_owner=p_worker
   AND lease_generation=p_generation AND lease_expires_at>clock_timestamp();
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n=1;
END $$;
