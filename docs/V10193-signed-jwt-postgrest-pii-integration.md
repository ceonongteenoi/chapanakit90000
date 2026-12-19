# V101.93 — Signed JWT PII read through disposable PostgREST

## Scope

This change adds a disposable PostgREST service to the PostgreSQL RLS runtime workflow and sends cryptographically signed HS256 bearer tokens through its HTTP API. It does not connect to Supabase Production, use real user data, create a Supabase branch, or change any live database.

## Covered at the HTTP boundary

- PostgREST validates a signed JWT and maps its `role` and `sub` claims into the database request context.
- A same-tambon Registrar with an active profile and explicit `applications.read=true` can call the narrow RPC.
- Admin can call the RPC across tambons.
- Cross-tambon Registrar and inactive Registrar requests are denied.
- A tampered JWT signature is rejected before the RPC runs.
- The returned JSON is allowlisted and masks the ID card to its last four digits.
- The authenticated API role cannot directly SELECT application or audit tables.
- Only successful PII reads append audit events; the test checks the two-event hash-chain continuity.

## Deliberate limitations

- The CI test signs short-lived HS256 tokens itself. It exercises real JWT signature verification and PostgREST request handling, but it does **not** obtain tokens from GoTrue / Supabase Auth.
- The schema, users, roles, signing key, and data are synthetic. The executor role and policies are fixture-only.
- This does not validate the production project's signing-key configuration, asymmetric JWT/JWKS rotation, live PostgREST settings, production grants, or all seven application roles.
- It does not prove concurrency behavior of PII audit appends; the existing PostgreSQL prototype and this serial HTTP test are not a substitute for a concurrent production-equivalent test.

## Release gate

Keep the production PII review endpoint disabled. Before any production implementation, add a disposable GoTrue + PostgREST integration using Auth-issued tokens and the production JWT signing mode; then test role/tambon/permission combinations, direct RPC/table denial, audit-failure rollback, concurrent audit-chain writes, and production-equivalent grants/RLS. No Production migration or frontend wiring is authorized by this test.
