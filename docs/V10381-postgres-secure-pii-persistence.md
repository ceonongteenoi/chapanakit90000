# V103.81 — PostgreSQL secure PII persistence fixture

Status: disposable PostgreSQL integration fixture only. It is not a Supabase migration and is not connected to the live application submit endpoint.

## What is exercised

- The exact HMAC signature contract used by the JavaScript canonical-envelope signer is checked against a deterministic synthetic payload.
- PostgreSQL independently verifies the signature using the isolated V103.73 verifier and its test-only signing-key table.
- The authenticated caller is bound to the signed actor UUID through `auth.uid()`.
- Encrypted applicant ciphertext, 96-bit nonce, encryption-key version, last four digits, applicant JSON, canonical fund IDs and versioned HMAC lookup token are persisted atomically.
- The full identity value is never supplied to this fixture and identity-key fields are rejected by the verifier.
- Identical actor/request/payload replay returns the original application.
- A correctly signed changed payload using the same actor/request is rejected.
- Invalid signatures and actor substitution fail closed.
- Authenticated cannot read persistence tables or execute the private verifier directly.

## Boundaries not covered

- The fixture's signing key table is a local stand-in, not Supabase Vault or a production secret source.
- It does not validate canonical fund existence, fund status, central/local scope, registrar/tambon authorization, or Treasurer assignment. Those are separate V103.79 concerns and must be composed in the eventual production RPC.
- It does not decrypt applicant data or implement audited PII reads.
- It does not backfill legacy plaintext applications or migrate legacy unkeyed member hashes.
- It does not call Supabase Auth, PostgREST, the deployed Edge Function, or the real application tables.

## Production gate

Do not apply this fixture as a migration. Production work requires a separately reviewed migration, Vault-backed key custody, database-side verification, authorization composition, duplicate checks across legacy and keyed records, audited PII reads, rollback/reconciliation, and end-to-end tests. Existing V103.69 still stores plaintext identity data.
