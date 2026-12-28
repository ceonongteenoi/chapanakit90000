# V103.97 — Caller-JWT application list Edge handler candidate

**Status:** branch candidate. This handler is not deployed and must not be deployed against Production until the V103.96 migration is reviewed/applied in a controlled Supabase environment and real GoTrue/PostgREST integration tests pass.

## Implementation

Adapts the existing `application-list` Edge Function candidate to the canonical V103.96 RPC:

- Calls `public.v10396_read_application_list`.
- Uses only the caller's bearer JWT and the public anon/publishable key; no Service Role key or service-role client.
- Validates the caller session through `auth.getUser(token)` before RPC access.
- Enforces exact Origin allowlist, POST/OPTIONS methods, JSON content type, and streamed 4 KiB request-body limit.
- Rejects malformed UTF-8, malformed JSON, unknown request keys, invalid UUIDs, invalid status values, and out-of-range pagination before Supabase client creation.
- Forwards only `request_id`, optional tambon/status filters, and bounded limit/offset.
- Validates the exact V103.96 response shape, DTO keys, timestamp fields, string limits, and a maximum of ten fund entries per application.
- Returns no-store responses and generic denial/database errors without exposing internal policy or database details.

## Test coverage

The Node test fixture uses synthetic IDs and mocked Supabase client methods only. It covers caller JWT/public key forwarding, RPC name/arguments, request validation, oversized and malformed bodies, origin/content-type/auth checks, invalid session/configuration, DTO allowlisting, nested fund/timestamp bounds, and denial/error non-disclosure.

## Limits

- Node tests are not GoTrue/PostgREST integration tests.
- No Supabase migration, Auth, RLS, secrets, Vault, Edge Function deployment, Preview deployment, or Production change is performed.
- V103.96 remains a candidate migration; its legacy plaintext ID-at-rest issue remains a separate release blocker.
