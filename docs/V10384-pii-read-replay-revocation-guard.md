# V103.84 — Re-authorize encrypted PII replay

Status: disposable PostgreSQL hardening fixture only. No Production migration, Supabase mutation, secrets, deployment, or live endpoint change.

## Security defect addressed

V103.83's idempotent replay path could return previously authorized ciphertext before checking whether the actor's profile remained active or the Registrar's tambon assignment had changed. This increment closes that replay authorization gap.

## Changes

- Adds a narrow SECURITY DEFINER wrapper that re-checks the caller's current active profile and role on every call, including replays.
- Re-checks the application's current tambon and Registrar scope under row locks.
- Revokes direct authenticated execution of the V103.83 lower-level RPC; authenticated callers can execute only the current-authorization wrapper.
- Persists replay denials in a server-only audit table.
- Returns no ciphertext on revoked/inactive profile, changed role, missing application, or changed tambon scope.

## Disposable PostgreSQL tests

- Initial Admin read succeeds.
- Same request replay after Admin deactivation is denied and audited.
- Initial Registrar read succeeds.
- Same request replay after Registrar tambon reassignment is denied and audited.
- Authenticated cannot directly execute the lower-level RPC or read the denial audit table.

## Limits

This is a test fixture layered over V103.81–V103.83 synthetic tables. It is not a Supabase migration and does not modify the deployed Edge Function. Live Auth/PostgREST/Edge Function integration, Vault key retrieval, server-side decryption, existing plaintext records, and legacy lookup backfill remain release blockers.
