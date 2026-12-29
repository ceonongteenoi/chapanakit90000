# V104.12 — Dashboard Aggregate Browser Client

**Status:** isolated client candidate; not wired into `index.html`.

- Calls the V104.11 `dashboard-aggregate-v10411` Edge Function.
- Obtains the current access token through an injected callback for every request.
- Uses only a public anon/publishable key and caller JWT.
- Never reads or writes localStorage/sessionStorage and does not persist tokens or aggregate results.
- Uses `credentials: omit`, `cache: no-store`, and `redirect: error`.
- Validates request UUID, first-of-month date, timezone length and optional canonical tambon UUID.
- Enforces a 64 KiB response limit and exact aggregate-only response allowlist.
- Rejects applicant-level fields, invalid counts, duplicate tambon groups and mismatched month/timezone.
- Normalizes network and HTTP failures without exposing backend details.

## Validation boundary

Node tests use synthetic values and mocked fetch. They do not prove real Supabase Auth, Edge Runtime, CORS, PostgREST or live database integration. The module is not imported by the application entrypoint. No Supabase, Auth, secret, migration, deployment, merge or production data changes are performed.
