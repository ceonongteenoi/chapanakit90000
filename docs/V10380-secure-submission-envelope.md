# V103.80 — Secure submission envelope builder

Status: server-only preparation helper and unit tests. Not connected to the live Edge Function or database RPC. No migration, secret creation, Supabase mutation, deployment, or Production change.

## What this increment does

- Consumes the applicant ID from the root applicant payload and excludes it from the signed public applicant JSON.
- Uses the existing AES-256-GCM keyring helper with a fresh 96-bit nonce and request-bound AAD.
- Produces HMAC-SHA-256 lookup tokens for every active/retiring lookup-key version.
- Signs the canonical envelope with a separate 256-bit signing key.
- Rejects signing-key reuse with any encryption or lookup key.
- Rejects beneficiary identity fields until a separate encrypted beneficiary path exists.
- Returns only the canonical signed payload, signature, encrypted PII envelope and versioned lookup tokens; it does not call Supabase.

## Required next database integration

The database must independently verify the signature using a signing key available only to a database-owned verification function (for example, a tightly ACL-protected Vault secret). It must then validate actor = auth.uid(), request expiry, canonical fund scope, fund eligibility and role/tambon authorization; verify the envelope fields; persist ciphertext and HMAC tokens atomically; and use lookup tokens for same-fund duplicate checks. The database must not trust a client-supplied token without signature verification.

Legacy compatibility still requires a deliberate bridge for existing plaintext application rows and unkeyed member hashes. Do not store a legacy hash derived from the ID as a new long-lived identifier unless the migration threat model explicitly accepts it.

## Key and crypto boundaries

- Encryption, lookup and signing keys are separate 32-byte keys and have independent versions.
- Signing and PII keys are server-only; no browser code or localStorage may receive them.
- AES-GCM uses request-bound AAD. The eventual database verifier must bind actor, request, fund IDs, tambon, encrypted envelope and applicant data in the signed canonical payload.
- A successful unit test proves only this helper's behavior, not database verification, authorization, audit, decryption authorization or Production readiness.

## Release gates

No live endpoint switch, migration, Vault secret creation, Auth/RLS/Storage change, Supabase operation, deployment or merge is included in this increment.
