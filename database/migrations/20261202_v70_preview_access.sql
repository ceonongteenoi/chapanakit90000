-- v70 preview-only access isolation.
-- Apply only to the Neon Development branch, never to Supabase/Production.
CREATE TABLE IF NOT EXISTS public.v70_dev_access (
  user_id uuid PRIMARY KEY,
  app_role text NOT NULL CHECK (app_role = ANY (ARRAY['admin','executive','treasurer','registrar','collector','auditor','member'])),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.v70_dev_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS v70_api_dev_access_read ON public.v70_dev_access;
CREATE POLICY v70_api_dev_access_read ON public.v70_dev_access
  FOR SELECT TO v70_api USING (true);
GRANT SELECT ON public.v70_dev_access TO v70_api;
REVOKE SELECT ON public.v67_profiles FROM v70_api;

-- The development journal/audit tables are empty when this migration is introduced.
-- Keep actor references limited to the development allowlist, not production profiles.
ALTER TABLE public.v70_journal_entries DROP CONSTRAINT IF EXISTS v70_journal_entries_created_by_fkey;
ALTER TABLE public.v70_journal_entries
  ADD CONSTRAINT v70_journal_entries_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.v70_dev_access(user_id);
ALTER TABLE public.v70_journal_entries DROP CONSTRAINT IF EXISTS v70_journal_entries_posted_by_fkey;
ALTER TABLE public.v70_journal_entries
  ADD CONSTRAINT v70_journal_entries_posted_by_fkey
  FOREIGN KEY (posted_by) REFERENCES public.v70_dev_access(user_id);
ALTER TABLE public.v70_audit_events DROP CONSTRAINT IF EXISTS v70_audit_events_actor_user_id_fkey;
ALTER TABLE public.v70_audit_events
  ADD CONSTRAINT v70_audit_events_actor_user_id_fkey
  FOREIGN KEY (actor_user_id) REFERENCES public.v70_dev_access(user_id);

-- event_id is a BY DEFAULT identity column; grant sequence access for the API insert.
GRANT USAGE, SELECT ON SEQUENCE public.v70_audit_events_event_id_seq TO v70_api;
