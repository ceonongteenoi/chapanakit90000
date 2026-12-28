# V103.99 — Browser client for the audited application list

**Status:** isolated client candidate. It is not imported by `index.html`, not activated in Production, and does not replace the existing broad read path yet.

## Purpose

Provide a small browser-side caller-JWT adapter for the V103.97 `application-list` Edge Function so the frontend can consume the minimized V103.96 list DTO without receiving raw `applicant_data`.

## Contract

File: `supabase/functions/_shared/application-list-client.mjs`

- Requires an explicit root Supabase HTTPS URL (or localhost HTTP for tests), a public anon/publishable key, fetch implementation, and an access-token callback. It rejects secret-prefixed keys and legacy JWT keys whose role is not `anon`.
- Reads the current access token through the supplied callback on every request; does not read or write localStorage/sessionStorage and does not cache credentials.
- Calls only `POST /functions/v1/application-list`.
- Sends the caller JWT and public key; never accepts or stores a Service Role key.
- Uses `credentials: omit`, `cache: no-store`, and `redirect: error`.
- Validates request UUID, optional tambon/status filters, and bounded pagination before reading the access token or making a request.
- Bounds the streamed response body to 128 KiB before JSON parsing.
- Accepts only the exact minimized response shape: application ID/number/status/tambon/timestamps/name and up to ten fund IDs/names.
- Rejects unexpected fields, raw applicant JSON, full ID fields, invalid timestamps, malformed JSON, and non-JSON success responses.
- Converts network/HTTP errors to stable generic error codes without exposing Edge/PostgREST/database response bodies.

## Test coverage

Node tests use synthetic identifiers and mocked fetch responses. They cover caller-token freshness, request payload and endpoint, public key forwarding, credential omission, no-store behavior, invalid request short-circuiting, missing session, generic error handling, strict response allowlisting, bounds, URL configuration, secret/service-role key rejection, bounded streamed response parsing, and network failures. CI run [#52316934724](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52316934724) passed both the V103.99 browser client tests and the V103.97 Edge handler tests.

CI runs through the existing V101 PostgreSQL RLS workflow on the V103.97 feature base. The base-branch workflow was updated to run both the V103.97 Edge handler contract and this V103.99 browser-client contract when these files change.

## Deliberate non-activation

This client is intentionally not connected to the current `V67Adapter.load()` or application drawer:

- The V103.97 Edge Function has not been deployed to a controlled Supabase integration environment.
- The V103.96 migration is not applied to a verified disposable Supabase stack.
- The current detail drawer expects fields that the list DTO deliberately omits. Wiring the list DTO directly into that UI would create incomplete or misleading detail views.
- The legacy direct PostgREST projection and Admin legacy-KV fallback remain separate PII exposure paths and must be removed/replaced in a dedicated frontend migration.
- Full-ID reveal, PII-bearing print/export, and encrypted-at-rest migration remain release blockers.

Do not enable the client or remove the old loader until a separate audited detail/review endpoint and a tested UI migration are ready. Do not deploy this candidate to Preview or Production as part of this PR.

## Safety

No live Supabase connection, user data, Auth/RLS/Storage/Vault change, Edge Function deployment, Preview deployment, Production deployment, or merge is performed by this candidate.
