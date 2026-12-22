# V103.42 — Auth Reconciliation Recovery Contract

## Purpose
Exercise synthetic recovery semantics for Auth metadata reconciliation after a canonical staff-profile transition. This is an in-memory contract only; it does not call Supabase Auth or Production.

## Invariants
- Reconciliation reads the latest canonical profile revision, not stale job payload.
- Provider failure remains retryable and is never reported as completed.
- A later retry applies the newest canonical role/active state.
- Missing target-user JWT means global session revocation is reported as unavailable, never successful.
- When a target JWT is available, the synthetic result may record confirmed revocation.
- Auth app_metadata is not an authorization source; canonical profile state decides access.
- Inactive canonical profiles are denied even if stale Auth metadata says admin.
- Completed jobs cannot be replayed as fresh work.
- Audit completion is recorded only after successful reconciliation.

## Production boundary
These tests model expected behavior and do not prove deployed Edge Function, Auth API, database, or worker parity. Production still requires a separate non-Production Supabase project, live schema/writer inventory, direct HTTP tests, and explicit rollout approval.

## Safety
No Production Supabase objects, Auth users/sessions, secrets, member/fund records, Vercel Preview, Merge, or Deploy are changed.
