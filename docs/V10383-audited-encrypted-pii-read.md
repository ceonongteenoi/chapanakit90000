# V103.83 — Audited encrypted applicant PII read

Status: isolated PostgreSQL fixture only. This is not a Supabase migration and does not change the deployed Edge Function, Production database, Auth, Vault, or secrets.

## Contract implemented

- Authenticated Admin may request encrypted applicant identity metadata.
- Active Registrar may request it only for an application in the Registrar's assigned tambon.
- Treasurer, inactive/missing profiles, invalid purposes, and out-of-scope Registrars are denied.
- Unknown application IDs produce a persisted `not_found` audit outcome for authorized roles.
- Every completed attempt records actor, request ID, application ID where supplied, purpose, decision, reason, and timestamps.
- Same actor + request ID + same application + purpose replays the original outcome; changing purpose or target returns `request_conflict`.
- The RPC returns ciphertext, nonce, encryption-key version and last four only. It never decrypts PII or returns full applicant JSON.
- Direct authenticated table reads are revoked; only the narrow RPC is executable by authenticated.

## Disposable PostgreSQL coverage

Admin allow; same-tambon Registrar allow; out-of-scope Registrar deny; Treasurer deny; inactive profile deny; missing application audit; invalid purpose deny; replay idempotency; changed-purpose conflict; direct table/API privilege boundary.

## Limits and release blockers

- Uses synthetic rows from V103.81/V103.82 in disposable PostgreSQL.
- No live Supabase Auth/PostgREST/Edge Function integration, no Vault key retrieval, and no server-side decryption endpoint.
- A production implementation must validate purpose codes against approved business policy, add rate limits/monitoring and retention policy, and ensure the Edge Function decrypts only after the RPC authorization result.
- V103.69's live submit path still has a plaintext identity-storage issue. This fixture does not remediate existing Production records or legacy lookup hashes.
- No Production migration, Supabase mutation, secrets, Preview/Production deployment, or PR merge is included.
