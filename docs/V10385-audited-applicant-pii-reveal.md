# V103.85 — Audited applicant PII reveal boundary

Status: isolated server-side helper and unit tests only. No Supabase migration, Edge Function deployment, Vault secret, live database change, or browser integration.

## Flow

1. The calling Edge Function must invoke the V103.84 current-authorization RPC with the original user's JWT. Do not use the service-role key for this authorization call.
2. The RPC re-checks the current active profile, allowed role, application existence, and Registrar tambon scope, and records the access decision before returning.
3. Only a response with `status=allowed`, matching application ID, and matching audit request ID is accepted.
4. The audited RPC returns the original submission request ID separately from the new audit request ID. The helper uses the original ID for AES-256-GCM AAD verification, while returning the audit request ID for traceability.
5. The helper validates the encrypted envelope and decrypts it using the server-only versioned AES-256-GCM keyring. The request-bound AAD and last-four check remain enforced by the existing crypto helper.
6. The result contains the national ID only for the immediate server response path. It must not be logged, cached, persisted, or sent to analytics.

## Unit coverage

- Successful reveal after an audited allow.
- Denied authorization fails before decryption.
- Cross-application/request response mismatch fails closed.
- Missing original encryption-AAD request ID fails closed.
- Unsupported purpose is rejected before the authorization callback.
- Missing historical encryption key fails closed.

## Release limitations

- This helper is not wired into the deployed Edge Function.
- The callback must be implemented with the caller's JWT and the V103.84 RPC; service-role authorization is prohibited.
- Live Supabase Auth/PostgREST integration, key storage/rotation operational review, response DTO minimization, browser persistence cleanup, and legacy plaintext record remediation remain outstanding.
- No Production data or secrets were accessed or changed.
