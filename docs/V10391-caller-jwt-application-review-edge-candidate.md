# V103.91 — Caller-JWT application review Edge Function candidate

**Status:** code/test candidate only; not deployed. V103.88 remains a disposable PostgreSQL fixture, not a live Supabase migration.

## Scope
- Adds a server-side `application-review` Edge Function candidate.
- Requires and validates the caller bearer JWT with Supabase Auth `getUser`.
- Uses only the public anon/publishable key paired with the caller JWT; no Service Role.
- Calls the audited `v10388_read_application_review_dto` RPC; database authorization and audit remain authoritative.
- Accepts only `application_id` and `request_id`, both UUIDs; body is streamed with a 4 KiB cap and strict JSON/UTF-8/Origin checks.
- Reconstructs an exact nested allowlist of application, applicant, fund and beneficiary fields; rejects unexpected fields and malformed nested DTOs.
- Returns no-store responses and does not disclose internal denial reasons or database errors.

## Required before deployment
1. Implement and review V103.88 as a real migration against the actual schema and permission model.
2. Verify all returned fields are appropriate for the authorized application-review roles and apply data minimization/retention requirements.
3. Run real Supabase Auth/PostgREST integration tests for Admin, scoped Registrar, out-of-scope Registrar, Treasurer, inactive profile and missing application.
4. Confirm no service-role secret is available to this function.
5. Integrate browser on-demand detail reads only after the endpoint and RPC are live and verified; remove raw applicant_data persistence only in a coordinated frontend change.
6. No merge/deploy or Production changes without explicit approval.

The endpoint must not be deployed against the fixture-only RPC.
