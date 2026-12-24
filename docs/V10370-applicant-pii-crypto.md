# V103.70 — Applicant ID cryptographic primitives

Status: cryptographic utility and isolated tests added; not integrated into application submission and not deployable as a complete feature.

## Implemented in this branch

- `supabase/functions/_shared/applicant-pii.mjs` normalizes and checksum-validates a Thai 13-digit ID.
- Encrypts the normalized value with AES-256-GCM using a fresh 96-bit nonce and a 128-bit authentication tag.
- Binds ciphertext to a versioned domain and submission request UUID using authenticated additional data.
- Computes a domain-separated HMAC-SHA-256 lookup token using an independent 256-bit key; rejects accidental reuse of the encryption key.
- Returns only ciphertext, nonce, HMAC token, key version and last four digits.
- Rejects absent/malformed keys and invalid key versions. No key material is embedded in source.

## Deliberately not integrated yet

The current V103.69 SQL RPC accepts applicant JSON and still expects `idc` for its existing validation and duplicate-check flow. Simply calling the new helper without changing the SQL contract would either keep passing plaintext or lose the canonical duplicate checks. Therefore this module is not imported by the submit Edge Function and does not change persistence behavior.

## Required next implementation

1. Add a private application-PII table keyed by application UUID, with ciphertext, nonce, HMAC lookup token, key version and last four digits. No raw ID or key material.
2. Replace the current submission RPC contract with an authenticated-only transaction that accepts the encrypted PII envelope and HMAC token separately from the allowlisted application JSON.
3. Include the HMAC token in the idempotency payload hash and enforce same-person/same-fund duplicate checks atomically.
4. Preserve compatibility with existing member rows that use legacy SHA-256 only after a reviewed dual-lookup design; do not globally rewrite member hashes or assume existing ciphertext is decryptable.
5. Add a separately authorized, audited reveal path. Default list/review DTOs return no full ID.
6. Provision versioned encryption and HMAC secrets only through approved Supabase secret management. The two keys must be independent 32-byte random values. No secrets have been created or changed.
7. Test key rotation, key absence, ciphertext tampering, duplicate concurrency, request replay, and a disposable Supabase Auth/PostgREST/Edge Function end-to-end flow.

## Release boundary

- V103.70 helper is a building block only, not a completed secure submission path.
- Do not connect the browser wizard or use real personal data until the SQL persistence/read contract is implemented and independently reviewed.
- No Production schema, data, Auth, RLS, Storage, Edge Function, or secrets were changed.
- No Preview/Production deployment and no PR merge.
