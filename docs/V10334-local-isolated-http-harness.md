# V103.34 — Local Isolated HTTP Authorization Harness

## Objective
Add an actual local HTTP server test boundary for the staff authorization contract, without connecting to Supabase or sending requests outside the local loopback interface.

## What is implemented
- A Node.js HTTP server binds only to `127.0.0.1` on an ephemeral port.
- Synthetic fixture tokens map to synthetic user IDs; they are not signed JWTs and are not credentials.
- A synthetic canonical-profile fixture is consulted for each request.
- Current profile role and active state determine access; stale token metadata is not consulted.
- Missing/invalid token, missing/duplicate profile, profile lookup outage, and non-Admin role fail closed.
- Caller-supplied actor, role, active flag, capability, and Admin-count fields do not grant access.
- Legacy route behavior is modeled as HTTP 410 in this local harness only.
- Tests cover active Admin, downgraded Admin with the same stale fixture token, inactive Admin, Registrar, Member, missing/invalid token, missing/ambiguous profile, lookup outage, spoofed request fields, legacy paths, and method restriction.

## Security boundaries
- The harness binds to loopback only and uses no externally reachable listener.
- It does not read `SUPABASE_URL`, service-role keys, user JWTs, CI secrets, or member data.
- It does not invoke Supabase, PostgREST, Auth, Edge Functions, or any remote API.
- It does not create or modify Production data, schema, grants, RLS, functions, users, sessions, secrets, or configuration.
- The fixture is intentionally small and deterministic; it is not a production-grade HTTP gateway or cryptographic JWT verifier.

## What this does NOT prove
- It does not prove the deployed `v67-user-admin` function performs these checks.
- It does not prove Production `admin-users` or `staff-admin` are retired. A local 410 response is only a harness assertion.
- It does not test Supabase `verify_jwt`, JWT signature/issuer/audience/expiry, RLS, PostgREST exposure, service-role privileges, real profile schema, or Auth session revocation.
- It does not test the atomic role-transition database command or last-Admin concurrency.
- A passing result is a local contract test only, not an integration test or Production release approval.

## Required next gate
Direct HTTP integration tests remain blocked until a separate non-Production Supabase project is explicitly approved and provisioned, with synthetic-only accounts and dedicated secrets. The only currently visible Supabase project is the known Production project `yskgbuytmmwhpdgdvgzz`; do not use it for these tests.

## Verification
Run:
```sh
node --test tests/v10334-local-isolated-http-harness.test.mjs
```

## Change boundary
This stage adds test and documentation files on an isolated Git branch. No Pull Request is opened, to avoid triggering Vercel Preview workflows. No Merge, Preview, Deploy, Supabase change, or Production operation is performed.

## Local verification record

The authoring-session Node.js run executed this exact test file's HTTP harness logic with Node's built-in test runner: 9 tests passed, 0 failed. This local run is separate from GitHub Actions; CI status must be checked independently.
