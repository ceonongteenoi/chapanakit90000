# V103.72 — Applicant PII trust-boundary architecture decision

Status: design-only ADR. No migration, function, secret, data, policy, or deployment changes.

Date: 2026-12-24

## Decision summary

Do not connect the V103.71 browser-independent keyring helper to the application submission path yet.

The current authenticated submission RPC design is not safe to accept an Edge-Function-generated lookup HMAC as an ordinary argument: authenticated users can call the SQL RPC directly. A caller-supplied token would therefore be forgeable at the API boundary unless the database verifies a server-authenticated request envelope.

The preferred candidate for an isolated prototype is a **signed submission envelope**:

1. The Edge Function validates the submitted Thai national ID, encrypts it using the versioned AES-256-GCM keyring, and derives versioned lookup HMAC tokens.
2. The Edge Function signs a canonical envelope with a dedicated request-signing key. The signed bytes bind at minimum: protocol version, authenticated actor UUID, request UUID, issue/expiry time, tambon ID, exact fund IDs/keys, encrypted-envelope digest, applicant-data digest, and all lookup tokens.
3. The SQL entry point continues to validate `auth.uid()`, role, permission, tambon, fund eligibility, and idempotency. It verifies the envelope signature inside a private server-owned helper before trusting any lookup token or encrypted envelope.
4. The SQL function rejects expired signatures, actor/request/payload mismatch, unknown key versions, replay with altered payload, and any missing or malformed field. Same-person/same-fund duplicate checks use the verified lookup token joined to application-fund links; different funds remain allowed.
5. The browser never receives signing or lookup keys. The Edge Function receives only the minimum required server secrets. The database helper must never return decrypted keys, plaintext ID, or raw token material.

This is a prototype direction, **not an approved Production design**. It requires a threat-model review and an isolated database test before any migration is written.

## Why this direction

- A client-provided HMAC token is not trustworthy when the authenticated role can call the RPC directly.
- Removing RPC access from authenticated users and routing through an Edge Function using a service-role key would create a privileged bypass and is not accepted for this project.
- A signed envelope lets the database authenticate the Edge Function's decision without introducing the service-role key into this intake path.
- The signature must bind the actor and complete request context. Signing only the national-ID token would permit token substitution between requests.
- Idempotency is not a substitute for duplicate detection. The database must independently enforce same-person/same-fund uniqueness under concurrency.

## Read-only Production inspection (2026-12-24)

Project: `yskgbuytmmwhpdgdvgzz`; PostgreSQL 17.12.

Installed extensions:
- `supabase_vault` 0.3.2 in schema `vault`.
- `pgcrypto` 1.3 in schema `extensions`.
- `pgsodium` is available in the extension catalog but is not installed.

Vault catalog ACLs observed:
- Schema `vault`: USAGE is granted to `postgres` and `service_role`; no grant to `anon` or `authenticated` was observed.
- `vault.decrypted_secrets`: SELECT is granted to `postgres` and `service_role`; no grant to `anon` or `authenticated` was observed.
- `vault.secrets`: SELECT is granted to `postgres` and `service_role`; no grant to `anon` or `authenticated` was observed.

No secret names, values, decrypted values, key material, or secret rows were queried.

Production currently contains both `public.v67_submit_application_atomic(...)` and `public.v67_submit_application_by_legacy_keys(...)`. Both are owned by `postgres`, marked `SECURITY DEFINER`, and have an empty `search_path`. Their live definitions were inspected through `pg_get_functiondef`; neither function was invoked.

### Critical live-data finding

The live `v67_submit_application_atomic` definition currently:
- reads the full 13-digit national ID from `p_applicant_data->>'idc'`;
- copies it back into `v_applicant_data` as `idc`;
- writes that JSON into `public.v67_applications.applicant_data`;
- computes an unkeyed SHA-256 digest for member matching; and
- compares the same-person duplicate against plaintext `applicant_data->>'idc'`.

Therefore, the current Production submission RPC persists full national IDs in the application JSON. V103.71 keyring is not integrated into this RPC. This is a confirmed code-path privacy gap, not a claim about how many records contain IDs. No application rows were read or changed.

The repository migration matches the live function definition for these operations. No conclusion is made here about the deployment state of the separate Edge Function.

## Vault implications

Supabase documentation describes `vault.decrypted_secrets` as a view that exposes decrypted secret values and explicitly warns that access must be tightly controlled. Vault is currently documented as Public Alpha. Therefore:

- Do not grant Vault schema or view access to `anon`, `authenticated`, or browser clients.
- Do not return decrypted secrets from any function.
- Do not create a broadly executable SECURITY DEFINER wrapper around Vault.
- If an isolated prototype uses Vault, the secret-reading helper must live in a non-exposed schema, use a pinned empty search_path, fully qualify every object, validate `auth.uid()` and the caller context in the outer entry point, and have EXECUTE revoked from PUBLIC/anon/authenticated/service_role. The outer function may call it only through a tightly controlled owner boundary.
- Verify the actual function owner and grants in the target database. Do not assume that a function created by a migration has the expected owner.
- Vault's current Alpha status is a Production adoption risk. Do not provision keys or rely on Vault for live personal data without an explicit decision after review.

The observed `service_role` SELECT grant is not evidence that browser users can read Vault: the service-role key must never be exposed to clients. It does mean any server-side code holding that key can read decrypted Vault secrets, so it must remain outside the browser and outside this no-service-role submission design.

## Required cryptographic contract

Use independent key material and version namespaces:
- AES-256-GCM encryption key(s), held only by trusted server execution.
- Lookup HMAC key(s), held only by trusted server execution.
- Request-envelope signing key, held by the Edge Function and the database verifier only as required by the selected signature scheme.

The signature must cover a canonical serialization with explicit field ordering/encoding and domain separation. It must bind:
- protocol and key version;
- actor UUID from the verified JWT, not a client-supplied actor;
- request UUID and bounded issue/expiry timestamps;
- tambon ID and the exact canonical fund IDs;
- the complete applicant payload digest;
- ciphertext, nonce, encryption-key version, AAD context UUID, and last-four value;
- all lookup-key versions and token values.

Never sign ambiguous JSON serialization. Define canonical encoding and publish test vectors. Use constant-time signature comparison where the chosen primitive permits it. Rotate signing keys with overlap, expiry bounds, and a tested rollback plan.

## Required database invariants

- The browser cannot SELECT private PII or lookup-index tables.
- The browser cannot call a helper that returns secrets or plaintext.
- A caller cannot supply an arbitrary lookup token without a valid Edge signature.
- The SQL entry point derives actor identity from `auth.uid()` and checks active profile and capability.
- Signature verification precedes any write or duplicate-check decision based on supplied tokens.
- Request UUID is bound to actor and payload; exact replay is idempotent, changed-payload replay fails.
- Same person + same fund is blocked for pending/submitted applications; same person + different fund is not globally blocked.
- Existing active member relationships are checked through a reviewed dual-lookup bridge; legacy SHA-256 is not treated as equivalent to HMAC.
- No national ID is persisted in `applicant_data`, idempotency payloads, audit metadata, logs, or browser-readable responses.
- PII ciphertext and lookup tokens are persisted atomically with the application and fund links, with an audited backfill and rollback strategy for legacy records.

## Prototype test plan (isolated database only)

1. Valid signed envelope is accepted for an authorized Admin/Registrar actor.
2. Direct authenticated RPC with an unsigned or altered token is rejected.
3. Actor substitution, request UUID substitution, payload/fund/tambon substitution, expiry, unknown key version, malformed signature, and signature tampering are rejected.
4. Exact retry returns the same application result without duplicate rows.
5. Same person/same fund concurrent submissions yield exactly one success.
6. Same person/different fund submissions are allowed.
7. Inactive, collection-only, unmapped, and out-of-tambon funds fail closed.
8. No API role can read Vault, private ciphertext, lookup indexes, or signing-key material.
9. Function owner, SECURITY DEFINER setting, search_path, and EXECUTE grants are asserted in SQL tests.
10. Logs, errors, audit rows, idempotency rows, and responses contain no plaintext ID, keys, or full lookup token.

## Release gates

- No real personal data until the end-to-end trust boundary and legacy dual-lookup/backfill are verified.
- No Production migration, SQL/RLS/Auth/Storage/Edge Function change, Vault secret creation, key provisioning, or deployment without separate explicit approval.
- No Vercel Preview/Production deployment in this work.
- No paid resource is introduced.

## References

- Supabase Vault: https://supabase.com/docs/guides/database/vault
- Supabase database function security: https://supabase.com/docs/guides/database/functions
- Supabase pgsodium status: https://supabase.com/docs/guides/database/extensions/pgsodium
