# V103.32 — Direct HTTP Authorization Contract Tests

## Purpose
Exercise a local, deterministic HTTP boundary model for the three known staff-related Edge Function routes:
- `admin-users` (Production snapshot: v5, legacy metadata-authorized endpoint)
- `staff-admin` (Production snapshot: v3, legacy metadata-authorized endpoint)
- `v67-user-admin` (Production snapshot: v9, canonical-profile check observed, but service-role profile writes and non-atomic transition behavior remain release risks)

This is a mock contract suite. It does not send HTTP requests to Supabase, use real JWTs, read member records, or prove deployed Production behavior.

## Contract under test
1. Legacy `admin-users` and `staff-admin` routes must fail closed (HTTP 410 in the repository retirement design); stale `app_metadata` must never grant access.
2. `v67-user-admin` must derive actor identity from the verified bearer-token subject, then read the current canonical profile on every request.
3. Current profile role and active status override stale JWT/app_metadata claims:
   - active canonical Admin + required capability: allowed;
   - downgraded Registrar, Member, inactive, missing, or ambiguous profile: denied.
4. No caller-supplied actor ID, role, capability, active flag, or Admin count may influence authorization.
5. Missing/invalid bearer token, failed token verification, unavailable profile lookup, or ambiguous profile lookup must fail closed.
6. A role downgrade is effective immediately at the authorization boundary even if Auth metadata/session reconciliation is delayed.

## Important limitations
- The tests use synthetic users and an in-memory fake HTTP adapter.
- They do not test Supabase gateway behavior, `verify_jwt`, deployed function versions, actual Auth JWT signatures, PostgREST exposure, RLS, service-role ACLs, or Auth session revocation.
- They do not replace direct HTTP negative tests against a controlled non-production Supabase project.
- Production inventory previously showed `admin-users` v5 and `staff-admin` v3 still ACTIVE, while GitHub contains retirement stubs. Do not describe them as retired in Production without fresh Supabase read-back and controlled direct HTTP tests.
- Production `v67-user-admin` v9 must not be treated as release-safe solely because this mock suite passes.

## Release gates before any Production change
1. Obtain explicit approval for a controlled non-production endpoint test and identify dedicated synthetic test accounts.
2. Re-read deployed function versions/configuration and verify endpoint URLs.
3. Test direct HTTP calls using controlled tokens for active Admin, downgraded Admin with stale token, Registrar, Member, inactive user, missing profile, invalid token, and legacy routes.
4. Confirm authorization consults the canonical profile on every request and fails closed on lookup errors.
5. Replace the non-atomic role writer with the approved atomic transition command before enabling role changes.
6. Retest Auth metadata reconciliation and session behavior independently.
7. Obtain explicit approval before any Production SQL, Edge Function deployment, Auth/session change, Preview, PR, Merge, or Deploy.

## Change boundary
Documentation and test harness only. No Supabase SQL, table grants, RLS, Auth users/sessions, Edge Functions, secrets, member data, Vercel Preview, or deployment are changed.
