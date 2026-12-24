# V103.74 — Versioned signing-key ring prototype

Status: isolated prototype, layered on V103.73. Not connected to Supabase, Vault, the live Edge Function, or Production RPC.

## Behavior

- The server signs new envelopes only with `activeVersion`.
- Verification accepts a historical version only while its key remains explicitly present in the retained keyring.
- Retiring keys may remain during a controlled overlap; removing a key immediately makes signatures bearing that version unverifiable.
- Every envelope is still bounded by V103.73's maximum 300-second lifetime and timestamp checks. A retained key does not extend an envelope's expiry.
- The keyring accepts at most five versions, requires exactly 32 bytes per HMAC key, and rejects duplicate key material across versions.
- Canonical JSON is revalidated before signature verification; noncanonical encodings fail closed.

## Rotation procedure (design only)

1. Generate a fresh independent 32-byte signing key and assign a never-reused version.
2. Provision the new version to both trusted signing and private database verification boundaries through their approved server-only secret channels. Never expose it to browser code, logs, client-readable tables, or API responses.
3. Add the new key as retained while keeping the old key; switch the Edge Function's active version to the new key.
4. Verify new submissions carry the new version and that unexpired old envelopes still verify during overlap.
5. Wait at least the maximum envelope TTL (300 seconds) plus allowed clock skew (30 seconds), and account for in-flight requests and operational rollback policy.
6. Remove the old key only after confirming no valid in-flight envelope depends on it. Removal is a deliberate breaking action for that version.

The keyring helper itself cannot establish that two independently deployed secret stores contain the same key. A Production rollout needs a controlled consistency check that does not disclose key material, plus an atomic release/rollback plan.

## Test coverage

- new active key signing and verification;
- old key verification during overlap;
- old key rejection after removal;
- unknown version, expiry, noncanonical payload and tampering rejection;
- missing active version, malformed key material, duplicate key reuse and excessive key count.

## Limitations / release blockers

- No Supabase Vault or Edge Function secret was created or read.
- No database verifier was changed to consume this keyring.
- No Production SQL/RLS/Auth/Storage/data change or Vercel deployment occurred.
- No full Auth/PostgREST/Edge Function end-to-end integration test.
- Key provisioning remains a two-boundary operational problem; a shared HMAC key creates compromise blast radius across signing and verification.
- This prototype does not solve plaintext national-ID persistence in the current Production application JSON, legacy SHA-256 dual lookup/backfill, or atomic replay/idempotency.
- Before Production use, review key-store consistency, secret access boundaries, deployment ordering, rollback, incident rotation, and audit evidence.

## Safety boundary

Prototype and CI only. Do not merge or deploy as a Production feature until the database verifier and complete submission path have been independently reviewed.
