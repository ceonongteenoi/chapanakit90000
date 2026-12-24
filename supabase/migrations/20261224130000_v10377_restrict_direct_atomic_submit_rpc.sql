-- V103.77: the low-level atomic submit function is an internal implementation detail.
-- Authenticated clients must enter through the canonical legacy-key wrapper only.
-- The wrapper is SECURITY DEFINER and its owner retains implicit EXECUTE privilege.
begin;

revoke all on function public.v67_submit_application_atomic(uuid,text,uuid,jsonb,uuid,uuid[])
  from public, anon, authenticated, service_role;

commit;
