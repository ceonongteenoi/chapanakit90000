-- v70 Development-only scope authorization.
-- Apply ONLY to the isolated Neon Development branch. Never apply to Supabase/Production.
-- Scope mappings are explicit and fail closed: no user mapping means no scoped access.
-- Member tambon is read from the canonical v67_members.tambon_id column.

CREATE TABLE IF NOT EXISTS public.v70_dev_user_tambon_scopes (
  user_id uuid NOT NULL REFERENCES public.v70_dev_access(user_id) ON DELETE CASCADE,
  tambon_id uuid NOT NULL REFERENCES public.v67_tambons(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tambon_id)
);

CREATE TABLE IF NOT EXISTS public.v70_dev_user_fund_scopes (
  user_id uuid NOT NULL REFERENCES public.v70_dev_access(user_id) ON DELETE CASCADE,
  fund_id uuid NOT NULL REFERENCES public.v67_funds(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, fund_id)
);

ALTER TABLE public.v70_dev_user_tambon_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.v70_dev_user_fund_scopes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS v70_api_user_tambon_scopes_read ON public.v70_dev_user_tambon_scopes;
CREATE POLICY v70_api_user_tambon_scopes_read
  ON public.v70_dev_user_tambon_scopes FOR SELECT TO v70_api USING (true);

DROP POLICY IF EXISTS v70_api_user_fund_scopes_read ON public.v70_dev_user_fund_scopes;
CREATE POLICY v70_api_user_fund_scopes_read
  ON public.v70_dev_user_fund_scopes FOR SELECT TO v70_api USING (true);

REVOKE ALL ON public.v70_dev_user_tambon_scopes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v70_dev_user_fund_scopes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v70_dev_user_tambon_scopes TO v70_api;
GRANT SELECT ON public.v70_dev_user_fund_scopes TO v70_api;

-- The API checks canonical member/fund tambon ownership and the user's explicit scopes.
GRANT SELECT (tambon_id) ON public.v67_members TO v70_api;
GRANT SELECT (tambon_id) ON public.v67_funds TO v70_api;

COMMENT ON TABLE public.v70_dev_user_tambon_scopes IS
  'Explicit Development-only user-to-tambon authorization map. Empty means no tambon access.';
COMMENT ON TABLE public.v70_dev_user_fund_scopes IS
  'Explicit Development-only user-to-fund authorization map. Funded receipt lines require a matching row.';
