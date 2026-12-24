# V103.73 — Signed application submission envelope prototype

Status: isolated prototype only. Not connected to the live Edge Function or Production RPC.

## Purpose

V103.69 currently exposes an authenticated SQL submission RPC. A lookup token supplied as an ordinary RPC argument cannot be trusted because an authenticated caller can invoke the RPC directly. V103.73 prototypes a signed envelope that the database verifies independently before accepting any identity lookup token or encrypted PII envelope.

## Protocol

The Edge Function constructs a bounded payload with:
- protocol and signing-key version;
- actor UUID from a verified Supabase Auth user lookup;
- request UUID and short issue/expiry timestamps (maximum 300 seconds);
- canonical tambon UUID and sorted, unique canonical fund UUIDs;
- the complete applicant-data object, excluding all plaintext national-ID fields;
- AES-GCM ciphertext envelope metadata (ciphertext, nonce, encryption version, last four);
- versioned HMAC lookup tokens.

The payload is serialized using deterministic recursively key-sorted JSON. The HMAC input is:

`chapanakit:application-submit:signature:v1:` + canonical payload UTF-8 bytes.

The server-side Edge Function must use a 32-byte signing key. The browser must never receive it. The SQL entry point derives the actor from `auth.uid()`, compares actor/request/tambon/funds/applicant-data against its actual RPC arguments, enforces timestamp bounds, and verifies the HMAC before trusting the signed identity metadata.

## Why HMAC in this prototype

PostgreSQL's installed `pgcrypto` provides HMAC verification. A shared HMAC key allows the Edge Function to sign and a private database helper to verify without a service-role key. The same key must be provisioned separately into the Edge Function's server-only secret store and a private database secret store. This introduces a shared-secret rotation and operational risk.

The database helper must:
- run only within a tightly controlled server-owned call path;
- use a pinned empty `search_path` and fully qualified objects;
- read the signing key only inside the helper;
- never return the key, decrypted value, raw token or plaintext ID;
- have EXECUTE revoked from PUBLIC, anon, authenticated and service_role;
- be called by the outer submission function only after the caller identity and permissions are validated.

The outer function must remain authenticated-user callable only where its own authorization checks require it. Direct invocation is acceptable only because the signed envelope is verified inside the database boundary.

## Isolated test artifacts

- `supabase/functions/_shared/application-submit-envelope.mjs`: canonical payload validation and HMAC signing helper; no Supabase calls and no persistence.
- `tests/v10373-application-submit-envelope.test.mjs`: Node tests for canonicalization, tampering, actor/request/tambon/fund substitution, expiry, duplicate funds, malformed key, and plaintext-ID field rejection.
- `tests/postgres/v10373-signed-application-envelope.sql`: disposable PostgreSQL verifier and gate fixture. It uses a synthetic local key table as a Vault stand-in; it does not query or modify Supabase Vault.
- `tests/postgres/v10373-signed-application-envelope-runtime.sql`: fixed cross-runtime HMAC test vector and authorization assertions.

The SQL fixture includes a test-only clock parameter so tests remain deterministic. A Production implementation must not accept a caller-controlled clock; it must use the database clock. The fixture's key table is not a Production key-management design.

## Limitations and release blockers

1. This is not integrated into `supabase/functions/application-submit/index.ts` or either live `v67_submit_application_*` RPC.
2. The current Production atomic submit RPC still persists plaintext national ID in `v67_applications.applicant_data`; this prototype does not fix that.
3. The test-only SQL gate demonstrates verification and role separation, not a complete application-submit transaction.
4. No Supabase Auth/PostgREST/Edge Function end-to-end integration test has been performed.
5. No concurrency/idempotency, legacy SHA-256-to-HMAC dual lookup, or historical backfill behavior is implemented here.
6. Vault is Public Alpha. Before a Production decision, review whether the shared HMAC secret should be stored in Vault or use a different key-management boundary. Do not grant Vault access to API roles.
7. Key rotation must support overlap and removal only after every retained signature and indexed record has been migrated or expired.
8. A signed envelope is not replay prevention by itself. The actual submit transaction must bind actor + request ID + canonical payload digest and serialize duplicate checks atomically.

## Safety boundary

- No Production SQL/RLS/Auth/Storage/Edge Function changes.
- No Vault secret creation or key provisioning.
- No member/application rows read or modified.
- No Vercel Preview or Production deployment.
- No service-role key introduced.
- No paid resource introduced.
- Draft PR only; do not merge until the complete threat model and tests are reviewed.
