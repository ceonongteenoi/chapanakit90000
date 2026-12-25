# V103.82 — Secure application submit authorization composition

Status: isolated PostgreSQL fixture only. This is not a Supabase migration and does not change the live Edge Function or Production database.

## Added verification

The V103.81 signed-envelope persistence fixture is extended with canonical profile and fund records. The secure submit wrapper now composes the following checks before writing ciphertext, lookup tokens, or the replay ledger:

- Authenticated actor UUID must match the signed actor.
- Profile must exist and be active.
- Only Admin and Registrar may submit; Treasurer is denied.
- Registrar must be assigned to the selected tambon.
- Every fund UUID must exist exactly once.
- Every fund must be active and accept applications.
- Profile and fund authorization rows are locked through transaction commit so a concurrent role, tambon, or fund-status change cannot race the authorization decision.
- Local funds must match the selected tambon.
- Central funds are accepted only when the canonical fund record explicitly marks them central.
- Signature, expiry, applicant JSON, fund UUIDs and PII envelope must pass the V103.73 verifier.
- Persistence remains atomic for applicant ciphertext, lookup tokens and idempotency record.

## Disposable test coverage

The SQL fixture checks inactive profiles, Treasurer denial, inactive funds, collection-only funds, wrong-tambon funds, unknown funds, valid local-fund submission, and central-fund replay. It also asserts that authenticated users cannot directly read authorization tables.

## Limits

- Uses synthetic identities, keys and fund rows in disposable PostgreSQL only.
- It does not use Supabase Vault, real Auth sessions, deployed Edge Functions, real application tables, or live RLS policies.
- The fund/profile schema is a test contract and must be reconciled against canonical Production schema before any migration is designed.
- It does not implement duplicate-member checks, legacy plaintext migration, audited PII decryption/read, or full end-to-end integration.
- Existing V103.69 still stores plaintext identity in applicant_data; Production PII remediation remains incomplete.
- No Supabase secrets, database changes, Preview/Production deployment, or PR merge are part of this work.
