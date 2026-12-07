-- V71 duplicate-review collaboration tables
-- Apply only to the Neon v71-staging branch. Never apply to Supabase Production.
-- The tables contain workflow metadata only; do not store member names, ID-card numbers,
-- phone numbers, or other direct personal data here.

CREATE TABLE IF NOT EXISTS public.v71_duplicate_review_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','reviewing','closed','escalated')),
  assigned_to text,
  assigned_by text,
  assigned_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS v71_dup_review_cases_status_idx
  ON public.v71_duplicate_review_cases(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS v71_dup_review_cases_assigned_idx
  ON public.v71_duplicate_review_cases(assigned_to, status);

CREATE TABLE IF NOT EXISTS public.v71_duplicate_review_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.v71_duplicate_review_cases(id) ON DELETE CASCADE,
  note_text text NOT NULL CHECK (length(btrim(note_text)) BETWEEN 1 AND 4000),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS v71_dup_review_notes_case_idx
  ON public.v71_duplicate_review_notes(case_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.v71_duplicate_review_activity (
  id bigserial PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES public.v71_duplicate_review_cases(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('case_created','status_changed','assigned','note_added')),
  old_value text,
  new_value text,
  detail text,
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS v71_dup_review_activity_case_idx
  ON public.v71_duplicate_review_activity(case_id, created_at DESC);

COMMENT ON TABLE public.v71_duplicate_review_cases IS
  'V71 staging only: duplicate-review workflow metadata; no member PII';
COMMENT ON TABLE public.v71_duplicate_review_notes IS
  'V71 staging only: reviewer notes; do not store full national ID numbers or sensitive member data';
COMMENT ON TABLE public.v71_duplicate_review_activity IS
  'V71 staging only: append-only activity history for duplicate-review workflow';

GRANT SELECT, INSERT, UPDATE ON public.v71_duplicate_review_cases TO v70_api;
REVOKE DELETE ON public.v71_duplicate_review_cases FROM v70_api;
GRANT SELECT, INSERT ON public.v71_duplicate_review_notes TO v70_api;
REVOKE UPDATE, DELETE ON public.v71_duplicate_review_notes FROM v70_api;
GRANT SELECT, INSERT ON public.v71_duplicate_review_activity TO v70_api;
REVOKE UPDATE, DELETE ON public.v71_duplicate_review_activity FROM v70_api;
GRANT USAGE, SELECT ON SEQUENCE public.v71_duplicate_review_activity_id_seq TO v70_api;
