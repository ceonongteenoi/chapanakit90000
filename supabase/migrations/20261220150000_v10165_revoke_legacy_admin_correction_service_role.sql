-- V101.65: remove the residual service_role grant from the legacy
-- six-argument Admin correction RPC. V101.63 supersedes this endpoint with V2.
-- This is intentionally narrow: do not alter global default privileges.

begin;

revoke all on function public.v67_admin_correct_member_fund_relationship(
  uuid, uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;

commit;
