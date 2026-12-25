# V103.86 — Caller-JWT applicant PII read Edge Function candidate

Status: isolated candidate only. Not deployed and not connected to Production.

## Endpoint contract
- Edge Function path: `application-pii-read`.
- POST body accepts only `application_id`, `request_id`, and `purpose_code`.
- Requires a valid Bearer JWT and verifies it with Supabase Auth.
- Creates the Supabase client with the anon/publishable key and forwards the same caller JWT.
- Invokes `v10383_read_encrypted_applicant_pii`; it never uses a service-role key.
- Decrypts only after the audited RPC returns `status=allowed`.
- Uses the original submission request ID returned by the RPC for AES-GCM AAD; the separate request ID is retained for the reveal audit.
- Returns only the explicitly requested national ID, last four digits, and audit request ID; response is `no-store`.
- Rejects unapproved browser origins and malformed/extra request fields.

## Required server configuration (not created)
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`
- `APPROVED_WEB_ORIGINS`
- `APPLICANT_PII_KEYRING_JSON` containing active and retained encryption/lookup keys.

No secret is generated, added, or changed by this PR.

## Hard blockers before live use
1. V103.83/V103.84 RPC and persistence schema currently exist as disposable PostgreSQL fixtures, not an approved live Supabase migration.
2. The existing `application-submit` Edge Function still calls the legacy `v67_submit_application_by_legacy_keys` RPC and does not persist the secure encrypted envelope.
3. Existing browser reads still include `v67_applications.applicant_data`; the frontend has not been changed to use this read endpoint or prevent local persistence of plaintext IDs.
4. Key custody, rotation, access policy, audit retention, live Auth/PostgREST integration and end-to-end tests require review.

This candidate must not be deployed until those prerequisites are addressed and explicitly approved.
