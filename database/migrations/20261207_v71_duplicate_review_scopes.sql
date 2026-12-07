-- V71 staging-only: per-tambon authorization for duplicate-review workflow.
-- Additive migration; does not touch member records or Supabase Production.
ALTER TABLE public.v71_duplicate_review_cases
  ADD COLUMN IF NOT EXISTS tambon_scopes text[] NOT NULL DEFAULT ARRAY[]::text[];

CREATE TABLE IF NOT EXISTS public.v71_duplicate_review_user_scopes (
  user_id uuid NOT NULL,
  tambon text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (user_id, tambon),
  CONSTRAINT v71_duplicate_review_user_scopes_tambon_check
    CHECK (length(trim(tambon)) BETWEEN 1 AND 100)
);

-- Keep the allowed-tambon rule consistent for both fresh and existing staging databases.
DO $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.v71_duplicate_review_user_scopes'::regclass
      AND conname = 'v71_duplicate_review_user_scopes_allowed_tambon_check'
  ) THEN
    ALTER TABLE public.v71_duplicate_review_user_scopes
      ADD CONSTRAINT v71_duplicate_review_user_scopes_allowed_tambon_check
      CHECK (tambon IN ('บ้านเหล่า', 'หนองบัว', 'ป่าแฝก', 'ดอนตาล'));
  END IF;
END $;

CREATE INDEX IF NOT EXISTS v71_duplicate_review_user_scopes_user_idx
  ON public.v71_duplicate_review_user_scopes(user_id);

COMMENT ON TABLE public.v71_duplicate_review_user_scopes IS
  'V71 staging only: explicit per-user tambon visibility grants. Empty scope means deny all.';
COMMENT ON COLUMN public.v71_duplicate_review_cases.tambon_scopes IS
  'Tambon scopes associated with a duplicate review case; workflow metadata only, no member PII.';
