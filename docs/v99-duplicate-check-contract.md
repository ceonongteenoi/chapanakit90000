# V99 Duplicate Check Contract — Preview Only

**Status:** design specification; not deployed  
**Working branch:** `v99-neon-phase1-preview`  
**Database:** Production catalog inspected read-only; no records queried for identity values

## Required behavior

- Exact duplicate within the same fund: block the new application and show a limited conflict reference to an authorized registrar.
- Existing identity in a different fund: show a warning only; do not block.
- Same person applying for multiple funds in one application: allow if no duplicate exists in any selected fund.
- A withdrawn, rejected, or archived record must follow an explicit business rule; it must not be silently treated as an active duplicate.
- Duplicate checks must be authoritative on the server and safe under concurrent submissions.

## Data and security contract

- Accept the applicant's own 13-digit ID and selected stable fund identifiers over an authenticated HTTPS request.
- Validate format and Thai ID checksum server-side.
- Never return a stored full ID, hash, ciphertext, date of birth, address, or phone number.
- Never trust client-supplied role, permissions, tambon, member status, or existing fund memberships.
- Return only conflict classifications and references needed for review.
- Rate-limit requests and avoid logging request bodies or identity values.
- Use a server-managed keyed fingerprint (HMAC-SHA-256 or equivalent) with a documented key version and rotation process. Do not use plain SHA-256 for a 13-digit ID.
- Reuse the established encryption/fingerprint implementation only after its algorithm and secret-management path are verified.

## Current blockers confirmed by read-only inspection

1. `v67_members` has `id_card_ciphertext`, `id_card_hash` (unique), and `id_card_last4`; the hash derivation and key-management contract have not yet been verified.
2. `v67_member_funds` stores normalized fund membership.
3. `v67_applications` stores application identity in `applicant_data` JSONB and has no separate identity-hash column in the inspected schema.
4. Registrar application reads are tambon-scoped under current RLS. A browser-side scan cannot guarantee cross-tambon duplicate detection.
5. Current `screen()` and `validate()` checks inspect only the records already loaded in browser state. They are not an authoritative server-side duplicate check.

## Proposed implementation sequence

1. Trace the original member identity encryption and keyed-hash implementation, including secret rotation.
2. Agree on the application identity storage model (prefer a private identity table or equivalent server-only indexed fingerprint, linked to application ID).
3. Implement a server-side check that authorizes the caller from the verified Auth session and active profile, not request fields.
4. Compare identity fingerprints against members and applications, then resolve memberships through `v67_member_funds`.
5. Return only same-fund blocks and cross-fund warnings.
6. Add a transactional final duplicate check at application submission to prevent race conditions between pre-check and save.
7. Test all roles, tambons, funds, application statuses, concurrent requests, and failure/retry behavior using synthetic data in an isolated database.
8. Only after all tests and explicit approval, plan any Production migration or Edge Function deployment.

## Non-goals

- No raw ID values in browser-wide datasets.
- No matching by last four digits.
- No unkeyed SHA-256 fingerprint.
- No service-role credential in browser code.
- No Production migration, function deployment, RLS change, or data write as part of this specification.
