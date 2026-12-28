# V104.01 — Caller-JWT application review Edge handler

**Status:** Edge Function candidate only. Not deployed.

## Contract

- Exposes a separate `application-review-v10401` handler for the V104.00 audited review RPC.
- Accepts only `application_id` and `request_id`; purpose is fixed server-side to `application_review`.
- Uses caller bearer JWT and public anon/publishable key only; validates caller session with `auth.getUser(token)`.
- Rejects secret-prefixed keys and legacy JWT keys whose role is not `anon`.
- Requires a root HTTPS Supabase URL (localhost HTTP only for local testing), without credentials, path, query or fragment.
- Enforces exact configured Origin allowlist, POST/OPTIONS, JSON content type, streamed 4 KiB body cap, strict UTF-8/JSON parsing, UUID validation and unknown-key rejection.
- Calls only `v10400_read_application_review`.
- Strictly validates the exact application/applicant/fund/beneficiary response shape and field bounds. Rejects full IDs, raw applicant JSON, health, documents, signatures, OCR, beneficiary contact details and unexpected fields.
- Returns no-store responses and generic errors without exposing Postgres/PostgREST policy details.

## Test coverage

Synthetic Node tests cover caller JWT/public key forwarding, RPC arguments, request bounds, CORS, content type, authentication, secret/service-role key rejection, exact response allowlists, PII leak rejection, timestamps, funds/beneficiary bounds and generic denial handling. CI run [#52318547146](https://github.com/ceonongteenoi/chapanakit90000/actions/runs/52318547146) passed all eight handler tests.

## Limits

- Tests mock Supabase client methods; they do not prove GoTrue/PostgREST integration.
- V104.00 migration has passed disposable PostgreSQL full replay, but has not been applied to a real Supabase project.
- No browser detail UI is wired to this endpoint.
- Full applicant ID reveal, beneficiary ID/contact, health, documents/signatures, print/export remain separate gated workflows.
- V103.69 plaintext ID-at-rest and broad legacy browser read blockers remain unresolved.

## Safety

No live Supabase connection, secrets, Auth/RLS/Storage/Vault changes, Edge deployment, Preview/Production deployment or merge.
