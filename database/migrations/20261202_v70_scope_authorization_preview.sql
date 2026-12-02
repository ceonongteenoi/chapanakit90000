-- v70 Development-only scope authorization.
-- Apply ONLY to the isolated Neon Development branch. Never apply to Supabase/Production.
-- Scope mappings are explicit and fail closed: no mapping means no access.

CREATE TABLE IF NOT EXISTS public.v70_dev_user_tambon_scopes (
  user_id uuid NOT NULL REFERENCES public.v70_dev_access(user_id) ON DELETE CASCADE,
  tambon_id uuid NOT NULL REFERENCES public.v67_tambons(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tambon_id)
);

CREATE TABLE IF NOT EXISTS public.v70_dev_member_tambon_scopes (
  member_id uuid PRIMARY KEY REFERENCES public.v67_members(id) ON DELETE CASCADE,
  tambon_id uuid NOT NULL REFERENCES public.v67_tambons(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.v70_dev_user_fund_scopes (
  user_id uuid NOT NULL REFERENCES public.v70_dev_access(user_id) ON DELETE CASCADE,
  fund_id uuid NOT NULL REFERENCES public.v67_funds(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, fund_id)
);

ALTER TABLE public.v70_dev_user_tambon_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.v70_dev_member_tambon_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.v70_dev_user_fund_scopes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS v70_api_user_tambon_scopes_read ON public.v70_dev_user_tambon_scopes;
CREATE POLICY v70_api_user_tambon_scopes_read
  ON public.v70_dev_user_tambon_scopes FOR SELECT TO v70_api USING (true);

DROP POLICY IF EXISTS v70_api_member_tambon_scopes_read ON public.v70_dev_member_tambon_scopes;
CREATE POLICY v70_api_member_tambon_scopes_read
  ON public.v70_dev_member_tambon_scopes FOR SELECT TO v70_api USING (true);

DROP POLICY IF EXISTS v70_api_user_fund_scopes_read ON public.v70_dev_user_fund_scopes;
CREATE POLICY v70_api_user_fund_scopes_read
  ON public.v70_dev_user_fund_scopes FOR SELECT TO v70_api USING (true);

REVOKE ALL ON public.v70_dev_user_tambon_scopes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v70_dev_member_tambon_scopes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v70_dev_user_fund_scopes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v70_dev_user_tambon_scopes TO v70_api;
GRANT SELECT ON public.v70_dev_member_tambon_scopes TO v70_api;
GRANT SELECT ON public.v70_dev_user_fund_scopes TO v70_api;

COMMENT ON TABLE public.v70_dev_user_tambon_scopes IS
  'Explicit Development-only user-to-tambon authorization map. Empty means no tambon access.';
COMMENT ON TABLE public.v70_dev_member_tambon_scopes IS
  'Explicit Development-only member-to-tambon map. Members without a row are inaccessible to scoped users.';
COMMENT ON TABLE public.v70_dev_user_fund_scopes IS
  'Explicit Development-only user-to-fund authorization map. Funded receipt lines require a matching row.';
