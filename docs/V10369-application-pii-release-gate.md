# V103.69 — Application PII release gate

Status: BLOCKED for browser wiring and every real-data environment. This document is a repository review artifact only.

## Verified constraints

- `v67_members` already has `id_card_ciphertext`, `id_card_hash`, and `id_card_last4` columns.
- The deployed member-portal reader still uses legacy unkeyed SHA-256 lookup against `v67_members.id_card_hash`.
- The reviewed `v70-sync` member writer does not write `id_card_hash` or `id_card_ciphertext`.
- The source/database inventory did not identify a verified writer or key-management/decryption contract for existing ciphertext.
- The browser PII inventory explicitly blocks HMAC migration until writer coverage, key lifecycle, legacy compatibility, and rollback are proven.
- The current V103.69 candidate validates the 13-digit ID server-side but currently passes it inside `applicant_data`; this is not an acceptable Production persistence format.

## Required architecture before release

1. Do not persist the full national ID in `v67_applications.applicant_data`, browser storage, logs, analytics, audit metadata, or error messages.
2. Establish a server-only encryption key lifecycle and key versioning. Use authenticated encryption (for example AES-256-GCM with a fresh nonce per record); never put the key in browser code or source control.
3. Establish a separate keyed HMAC-SHA-256 lookup key and key version. Do not repurpose the legacy SHA-256 helper: it is also used by the member portal for legacy lookup/session-related behavior.
4. Preserve legacy SHA-256 lookup compatibility until every existing writer and reader has a tested migration/rollback path. Do not assume existing `id_card_ciphertext` rows can be decrypted until the exact encryption algorithm and key are verified.
5. Store only ciphertext, keyed lookup token plus key version, and last four digits in canonical columns. Remove the raw ID from JSON before database persistence.
6. Move same-fund duplicate detection to the server using the versioned lookup token and a safe, explicitly tested legacy fallback. Same-fund duplicates must be atomic; different-fund membership remains allowed according to the fund rules.
7. Keep application read DTOs allowlisted and role-scoped. A full ID reveal requires a separate narrowly scoped permission and audited server-side path; list/review DTOs must never return it.
8. Add synthetic tests for key absence, key rotation, old/new lookup compatibility, duplicate concurrency, ciphertext tampering, replay/idempotency, and failure rollback.
9. Complete disposable Supabase Auth/PostgREST/Edge Function integration tests before connecting the browser wizard. Local PostgreSQL Auth shims are not sufficient.

## Current candidate status

- V103.69 API and SQL are repository candidates only.
- V103.70 now includes an isolated AES-256-GCM + independent HMAC-SHA-256 utility with unit tests. It is not wired into the submit Edge Function or SQL persistence contract.
- Current application submission is still NOT approved for Production because the V103.69 RPC persists the full applicant ID in JSON.
- The legacy member lookup remains unkeyed SHA-256 and must not be replaced globally without a proven dual-read/write migration.
- No encryption/HMAC secrets have been provisioned or changed.
- No Production schema/data/Auth/RLS/Storage/Edge Function change, Preview, deployment, or merge was performed.

See `docs/V10370-applicant-pii-crypto.md` for the V103.70 implementation boundary and next integration requirements.
