# V104.20 — Caller-JWT Application Number Search Edge Handler

**Status:** isolated Edge handler candidate; not deployed.

- Accepts only \`request_id\`, \`query\` and optional \`limit\`.
- Enforces 4 KiB streamed request cap, JSON content type, fatal UTF-8, exact request keys, UUID and bounded application-number prefix syntax.
- Validates the caller JWT with Supabase Auth and forwards the same JWT to the V104.19 RPC.
- Uses only a public anon/publishable key; rejects service-role and secret keys.
- Uses a strict Origin allowlist, no-store responses and exact minimal response allowlists.
- Returns application number, internal application UUID, canonical status/tambon UUID and timestamps only.
- Never reads applicant JSON or exposes applicant name, ID, phone, beneficiaries, files, signature or OCR.

## Validation

Mocked Node tests cover caller JWT forwarding, RPC mapping, CORS, method, request validation, body size/UTF-8, invalid session, denied RPC, malformed DTOs and secret-key rejection.

## Not integrated

No Supabase Edge deployment, Vault/secret setup, hosted Auth/PostgREST test, browser client, command-palette integration, merge to \`main\`, or Preview/Production deployment. This endpoint depends on the V104.19 migration candidate and must not be deployed until that migration is reviewed and applied under separate approval.
