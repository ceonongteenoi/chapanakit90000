# V103.90 — Caller-JWT application list Edge Function candidate

**Status:** code/test candidate only. Not deployed. The V103.89 SQL RPC currently exists only in a disposable PostgreSQL fixture; no live Supabase migration or Auth/PostgREST integration has been performed.

## Scope

Adds `supabase/functions/application-list` as a narrowly scoped caller-JWT endpoint for the V103.89 application list DTO.

- Requires a bearer JWT and validates it with Supabase Auth `getUser`.
- Uses only the public anon/publishable key together with the caller JWT; never uses a service-role key.
- Calls `v10389_read_application_list_dto`; database authorization and audit remain authoritative.
- Validates request fields, UUIDs, limit (1–100), JSON content type, UTF-8, approved Origin and a streamed 4 KiB body limit.
- Reconstructs an exact allowlisted response and rejects unexpected RPC fields.
- Sets no-store response headers and does not disclose database errors or denial reasons.

## Required environment

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`
- `APPLICATION_LIST_ALLOWED_ORIGINS` (comma-separated exact HTTPS origins; localhost HTTP is accepted for local development only)

## Blocking requirements before deployment

1. Implement and review the matching audited SQL RPC as a real migration in the intended Supabase project.
2. Confirm the real profile schema, `applications_read` permission source, application table mapping and canonical tambon scope.
3. Run real Supabase Auth/PostgREST integration tests with Admin, Registrar, Treasurer, inactive profile and cross-tambon cases.
4. Confirm the caller JWT is the only identity and no service-role secret is present in the function environment or code.
5. Integrate the browser list consumer only after the endpoint and RPC contract are live and verified.
6. Do not deploy or alter Production without explicit approval.

This endpoint must not be deployed against the fixture-only V103.89 RPC.
