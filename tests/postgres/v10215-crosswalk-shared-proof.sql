-- V102.15 disposable PostgreSQL prototype only.
-- Uses TEMP tables and rolls back. It does not create persistent schema objects.
BEGIN;

CREATE TEMP TABLE v10215_payments (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL,
  fund_id uuid NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  payment_status text NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE v10215_crosswalk (
  source_system text NOT NULL,
  source_record_id text NOT NULL,
  payment_id uuid NOT NULL UNIQUE REFERENCES v10215_payments(id) ON DELETE RESTRICT,
  mapping_status text NOT NULL CHECK (mapping_status IN ('proposed','verified','quarantined','retired')),
  PRIMARY KEY (source_system, source_record_id)
) ON COMMIT DROP;

CREATE TEMP TABLE v10215_assets (
  id uuid PRIMARY KEY,
  source_system text NOT NULL,
  source_asset_key text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  asset_status text NOT NULL CHECK (asset_status IN ('pending','verified','quarantined')),
  UNIQUE (source_system, source_asset_key)
) ON COMMIT DROP;

CREATE TEMP TABLE v10215_associations (
  id uuid PRIMARY KEY,
  asset_id uuid NOT NULL REFERENCES v10215_assets(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES v10215_payments(id) ON DELETE RESTRICT,
  version_no integer NOT NULL CHECK (version_no > 0),
  association_status text NOT NULL CHECK (association_status IN ('active','superseded','quarantined')),
  UNIQUE (payment_id, version_no)
) ON COMMIT DROP;

CREATE UNIQUE INDEX v10215_one_active_proof_per_payment
  ON v10215_associations(payment_id)
  WHERE association_status = 'active';

CREATE TEMP VIEW v10215_authorized_fixture_proofs AS
SELECT a.id AS association_id, a.payment_id, a.asset_id
FROM v10215_associations a
JOIN v10215_assets asset ON asset.id = a.asset_id AND asset.asset_status = 'verified'
JOIN v10215_crosswalk x ON x.payment_id = a.payment_id AND x.mapping_status = 'verified'
WHERE a.association_status = 'active';

INSERT INTO v10215_payments VALUES
('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',100,'received'),
('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002',200,'received'),
('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003',300,'received');

INSERT INTO v10215_crosswalk VALUES
('legacy-kv-v1','legacy-payment-a','10000000-0000-4000-8000-000000000001','verified'),
('legacy-kv-v1','legacy-payment-b','10000000-0000-4000-8000-000000000002','verified'),
('legacy-kv-v1','legacy-payment-c','10000000-0000-4000-8000-000000000003','quarantined');

INSERT INTO v10215_assets VALUES
('40000000-0000-4000-8000-000000000001','legacy-kv-v1','shared-proof-a',
 repeat('a',64),'verified');

-- One source asset is shared by two distinct verified payment associations.
INSERT INTO v10215_associations VALUES
('50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',1,'active'),
('50000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',1,'active'),
('50000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003',1,'active');

DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM v10215_authorized_fixture_proofs;
  IF n <> 2 THEN RAISE EXCEPTION 'Expected exactly two verified payment associations, got %', n; END IF;

  IF (SELECT count(DISTINCT asset_id) FROM v10215_associations) <> 1 THEN
    RAISE EXCEPTION 'Shared proof should remain one asset';
  END IF;

  BEGIN
    INSERT INTO v10215_crosswalk VALUES
      ('legacy-kv-v1','legacy-payment-a','10000000-0000-4000-8000-000000000003','verified');
    RAISE EXCEPTION 'duplicate source key unexpectedly accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO v10215_crosswalk VALUES
      ('legacy-kv-v1','legacy-payment-d','10000000-0000-4000-8000-000000000001','verified');
    RAISE EXCEPTION 'payment mapped from second source key unexpectedly accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO v10215_associations VALUES
      ('50000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',2,'active');
    RAISE EXCEPTION 'second active proof unexpectedly accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    DELETE FROM v10215_payments WHERE id='10000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'payment deletion unexpectedly cascaded through financial evidence';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  IF (SELECT count(*) FROM v10215_assets) <> 1 OR
     (SELECT count(*) FROM v10215_associations) <> 3 THEN
    RAISE EXCEPTION 'Shared asset or its payment associations were unexpectedly removed';
  END IF;
END $$;

ROLLBACK;
