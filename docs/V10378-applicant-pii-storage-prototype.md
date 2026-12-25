# V103.78 — Database-side applicant PII storage prototype

Status: isolated PostgreSQL fixture only. No Supabase migration, Edge Function integration, Vault secret, RLS change, or deployment.

## Why this prototype changes the integration direction

The current authenticated submission path already has a SECURITY DEFINER SQL entry point owned by postgres. The production project has pgcrypto installed and supabase_vault 0.3.2 installed. A read-only ACL inspection showed that anon and authenticated do not have access to the Vault schema or decrypted view; the view is available to postgres and service_role.

A simpler candidate than signing an Edge Function envelope is to keep the sensitive operations inside the existing database-owned submit transaction:

1. Derive the actor from auth.uid() and perform the existing role/capability checks.
2. Receive the national ID through the authenticated HTTPS request and validate it inside SQL.
3. Read the encryption and lookup keys only inside the database-owned function.
4. Encrypt the ID before insert; persist only ciphertext, key version and last four digits outside the private storage boundary.
5. Compute versioned HMAC lookup tokens inside SQL. Never accept caller-supplied tokens.
6. Check all retained HMAC versions and preserve compatibility checks for legacy plaintext applications and existing member SHA-256 hashes.
7. Insert the application, fund links, lookup tokens and idempotency result in one transaction.

This avoids duplicating an HMAC signing secret between the Edge Function and database and removes the need to trust caller-provided lookup tokens. It also makes V103.73-V103.75 envelope helpers optional prototypes rather than prerequisites for the eventual implementation.

## Prototype coverage

The disposable SQL fixture models:

- AES-256 PGP symmetric encryption via pgcrypto, with an integrity-protected PGP message.
- HMAC-SHA-256 lookup tokens under two retained key versions.
- No full national ID in stored application JSON; only last four digits remain.
- Same-person/same-fund rejection and different-fund allowance.
- Legacy application plaintext and legacy member SHA-256 duplicate checks.
- Missing/invalid key fail-closed behavior.
- Rejection of beneficiary full-ID fields until a separate encrypted beneficiary path exists.
- No direct authenticated SELECT on private lookup/key tables.

## Critical limitations

- This is a test fixture, not a production migration or a complete PII remediation.
- Supabase Vault is currently documented as Public Alpha. Its Production suitability, ACLs, operational recovery, key rotation and backup/restore behavior require a separate decision.
- The prototype uses a synthetic Vault-like view. It does not read actual Vault rows or create secrets.
- PGP symmetric encryption is not the same envelope format as the existing AES-256-GCM helper. The cryptographic choice needs a threat-model review before adoption.
- The browser still holds raw applicant data in local state/localStorage and the current read path still uses broad applicant_data. Those paths need separate DTO and browser-persistence remediation.
- Existing member writer and beneficiary writer paths still need a complete audit before changing the HMAC contract. Existing v67_members.id_card_hash uses legacy unkeyed SHA-256.
- The current Production application-submit function still persists the national ID in applicant_data. This PR does not change that behavior.

## Release gates

No merge, Production migration, Vault secret creation, Edge Function deployment, Storage/Auth/RLS change, or Vercel deployment is included or authorized by this prototype.
