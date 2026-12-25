# V103.84 — Server-side audited applicant PII reveal adapter

Status: unmerged implementation candidate. No Supabase secrets, database mutation, Edge Function deployment, or Production deployment.

## What this increment adds

- A Supabase Edge Function handler that validates the caller JWT and request shape.
- Uses the caller's public/anon key plus bearer JWT for both Auth validation and the narrow audited RPC. It never uses service_role.
- Calls \`public.v10383_read_encrypted_applicant_pii\` before loading the keyring.
- Decrypts only after an \`allowed\` RPC result; denied, missing, conflicting, malformed, or mismatched envelopes never reach the key loader/decryptor.
- Uses \`encryption_aad_request_id\` from the stored application submission, not the separate audit request ID. This distinction is required because AES-GCM additional authenticated data was bound to the original submission request.
- Returns the full identity only in a no-store response after successful decryption; does not log key material, ciphertext, or plaintext.
- Restricts browser origins using an explicit allowlist.

## Configuration contract (not configured here)

- \`APPLICANT_PII_READ_ALLOWED_ORIGINS\`: comma-separated exact HTTPS origins.
- \`APPLICANT_PII_KEYRING_JSON\`: server-only JSON keyring; must be stored as an Edge Function secret, never in frontend code.
- Supabase URL and public/anon key are standard Edge Function environment values.

## Tests

Node unit tests cover caller JWT forwarding, audit-before-decrypt ordering, original submission AAD request ID, denial/no-key access, malformed envelope, origin restrictions, not-found and replay conflict.

The PostgreSQL fixture now exposes a public-schema RPC adapter and returns the original encryption AAD request ID. That adapter remains fixture-only.

## Release blockers

- No production migration creates \`public.v10383_read_encrypted_applicant_pii\`; the Edge Function cannot be deployed usefully until the reviewed RPC migration is applied.
- The current V103.83 fixture uses isolated \`v10383_fixture\` tables and synthetic data. It is not a live schema.
- Keyring secret format is documented but no secret is created or populated.
- No live Supabase Auth/PostgREST/Edge Function integration test, rate limit, monitoring, audit retention policy, or key rotation/backfill is included.
- Existing V103.69 submission still has a plaintext identity persistence issue that must be remediated before Production release.
- No Production DB/Supabase mutation, secret write, Preview deployment, Production deployment, or merge is included.
