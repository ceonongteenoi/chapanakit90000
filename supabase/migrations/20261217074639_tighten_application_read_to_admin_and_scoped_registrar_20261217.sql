BEGIN;
DROP POLICY IF EXISTS v67_applications_read ON public.v67_applications;
CREATE POLICY v67_applications_read
ON public.v67_applications
FOR SELECT
TO authenticated
USING (
  private.v67_profile_role() = 'admin'
  OR (
    private.v67_profile_role() = 'registrar'
    AND private.v67_has_permission('applications.read'::text)
    AND tambon_id = private.v67_profile_tambon()
  )
);
COMMIT;