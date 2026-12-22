# V103.40 — Auth Transition Release Gate

## Purpose
A fail-closed release checklist for any future staff-role transition implementation. This is a synthetic contract only; it does not deploy or enable role changes.

## Mandatory evidence
1. Canonical active profile is the only authorization authority.
2. All profile writers and callers are inventoried.
3. Deployed legacy Admin endpoints are contained and direct HTTP behavior is verified.
4. Atomic DB command is tested against the actual schema in an isolated non-Production project.
5. Direct authenticated and service-role DML paths are contained without breaking signup provisioning.
6. Auth metadata reconciliation and session revocation semantics are verified.
7. Audit and idempotency rollback behavior is verified.
8. Last-active-Admin invariants pass concurrent tests.
9. Direct HTTP tests run against a separate non-Production Supabase project.
10. Rollback and recovery plan is reviewed and explicitly approved.

## Hard blockers
- Only Production Supabase project is available.
- Data API exposed-schema configuration remains unknown.
- Any service-role profile writer remains unresolved.
- Any mandatory evidence is missing or not explicitly true.

## Current known project constraints
The previous read-only inventory found only the Production Supabase project, no profile revision column or transition ledger, active legacy deployed Edge Functions, and an unresolved Data API exposure question. Disposable PostgreSQL and local HTTP models do not establish Production parity. Therefore this gate must remain closed until a separate non-Production environment and live-equivalent evidence are available.

## Safety
No SQL, RLS, Auth, Edge Function, secret, user, member, or fund data changes are authorized by this document. No Preview, Merge, or Deploy is performed. Do not treat CI success of this model as release approval.
