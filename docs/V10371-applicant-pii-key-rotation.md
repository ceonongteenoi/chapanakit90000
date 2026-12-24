# V103.71 — Applicant PII key rotation and lookup-key overlap

Status: repository-only keyring helpers and tests. No application submit integration, SQL migration, key provisioning, or deployment.

## Implemented

- `applicant-pii-keyring.mjs` separates encryption-key versions from lookup-HMAC-key versions.
- AES-256-GCM writes use the active encryption key version and a fresh 96-bit nonce.
- Historical encryption keys remain available for trusted server-side decryption during the rotation window.
- Lookup HMAC tokens are emitted for every configured active/retiring lookup-key version, allowing old and new indexes to coexist during backfill.
- Encryption and lookup keys must be distinct 32-byte values; duplicate versions, missing active versions and key reuse fail closed.
- Rotation helper decrypts an old envelope and re-encrypts it under the active encryption key; the caller must persist the replacement transactionally and audit any plaintext reveal/use.
- Tests cover overlapping lookup versions, old-key decrypt, encryption rotation, request binding, tampering, key removal and invalid keyring configurations.

## Required persistence contract (design only; no migration yet)

Proposed private storage:

1. `private.v67_application_pii`
   - `application_id` primary key / FK to `public.v67_applications(id)`
   - `ciphertext` bytea, `nonce` bytea
   - `encryption_key_version` text
   - `encryption_context_id` uuid
   - `id_last4` char(4)
   - timestamps
   - no plaintext ID and no key material

2. `private.v67_application_pii_lookup`
   - `application_id` FK
   - `lookup_key_version` text
   - `lookup_token` char(64)
   - primary key `(application_id, lookup_key_version)`
   - non-unique index on `(lookup_key_version, lookup_token)`

The lookup index must not have a global UNIQUE constraint: the same person may legitimately apply to different funds. Duplicate prevention must join lookup matches to `v67_application_funds` and reject only same-person/same-fund pending or submitted applications. Existing active member-fund relationships must be checked through a parallel private member lookup index.

The `encryption_context_id` is required because AES-GCM additional authenticated data is bound to the submission request UUID. Without persisting that UUID, historical ciphertext could not be decrypted or rotated later.

## Key rotation procedure

1. Provision independent versioned encryption and lookup keys in the approved server-side secret store. Never put keys in source, browser bundles, SQL rows, logs or PR fixtures.
2. Add the new key versions while retaining the old versions.
3. Deploy only after the database trust boundary below is proven. New writes use the active encryption key and emit lookup tokens for every active/retiring lookup key.
4. Backfill existing application and member rows into the private lookup index using a trusted, audited server process. Do not assume old ciphertext can be decrypted: the existing encryption format/key provenance must be established first.
5. Verify complete coverage and duplicate reconciliation under every retained lookup-key version.
6. Switch the active encryption key; retain old encryption keys until no stored envelope references them.
7. Remove an old lookup key only after every relevant application/member row has a token for the replacement version and rollback coverage is verified.
8. Remove an old encryption key only after a catalog/data inventory proves no ciphertext references it and a recovery window has elapsed.

## Unresolved trust-boundary blocker — do not wire the helper yet

The current V103.69 RPC is callable by authenticated users and validates duplicate IDs inside SQL. An Edge Function-generated HMAC token alone is not trustworthy if the same authenticated role can call the SQL RPC directly and submit an arbitrary token. That would allow a caller to bypass same-person duplicate detection.

The project has intentionally avoided using a service-role key in this submit path. Therefore the next integration must prove one of these approaches before any migration is written:

- the database can independently verify the submitted HMAC against the encrypted identifier using an approved server-only cryptographic facility; or
- the RPC execution boundary can be made Edge-Function-only without introducing an unapproved service-role bypass.

Do not weaken duplicate prevention, trust a client-provided hash, or store an unkeyed ID hash as a substitute for HMAC. Do not pass plaintext ID through applicant JSON or persist it in idempotency payloads, logs, error text, audit metadata or browser-readable tables.

Existing `v67_members.id_card_hash` values are legacy unkeyed SHA-256. They cannot be compared directly with HMAC tokens. A safe dual-lookup/backfill strategy is still required. Existing `v67_applications.applicant_data` may also contain legacy plaintext; its migration requires an audited, rollback-tested process and must not be assumed complete because the current form is still gated.

## Release boundary

- The helper is not imported by `application-submit`.
- No migration or RLS policy was added.
- No secret/key was generated, provisioned, rotated or changed.
- No Supabase Production data/schema/Auth/Storage/Edge Function changes.
- No Preview/Production deployment and no merge.
- Do not use real personal data through the candidate endpoint until the blockers above are resolved and independently tested.

## Supabase platform constraints reviewed 2026-12-24

The current Supabase documentation was checked before choosing a database-side key-management approach:

- Supabase Vault stores secrets encrypted at rest and exposes decrypted values through `vault.decrypted_secrets`; Supabase explicitly warns that access to this view must be tightly restricted.
- The current Supabase feature matrix classifies Vault as **Public Alpha**. Treat it as a candidate, not an assumed production dependency.
- Supabase marks `pgsodium` as pending deprecation and does not recommend building new encryption around it; Vault is the documented direction instead.
- No project-level inspection or secret provisioning was performed in this work.

Consequently, this PR does not add Vault objects, query `vault.decrypted_secrets`, enable `pgsodium`, or assume that Vault is installed/configured on the Production project. Before selecting Vault for database-side HMAC verification, verify the project's actual extension state and grants through an approved read-only inspection, then test the exact role/function boundary in an isolated database. A SECURITY DEFINER routine must not expose decrypted Vault secrets to API roles.

Official references:
- https://supabase.com/docs/guides/database/vault
- https://supabase.com/docs/guides/database/extensions/pgsodium
- https://supabase.com/docs/guides/getting-started/features
