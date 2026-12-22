# V103.45 — Provider Reconciliation Boundary Contract

## Purpose
Define a narrow, deterministic boundary for synchronizing canonical staff state to Auth provider metadata. The canonical profile remains the sole authorization authority; provider metadata is a derived cache/session hint only.

## Contract
- Provider payload contains only `role`, `active`, and monotonic `revision`.
- Reject unexpected identity, token, password, contact, or arbitrary fields.
- Reject invalid roles, non-boolean active state, and invalid revisions.
- Newer revision may replace provider state.
- Older revision is ignored and cannot roll state back.
- Equal revision is idempotent only when the payload exactly matches; conflicting equal-revision payload is rejected.
- Deactivation is a normal revisioned state update.
- Provider reconciliation never grants access; every endpoint must still authorize from the canonical active profile and approved capability.

## Limits
Synthetic contract tests only. They do not call Supabase Auth, prove deployed endpoint behavior, or change Production metadata, sessions, schema, or permissions. Provider API partial failures and session revocation remain separate recovery concerns.

## Verification
`node --test tests/v10345-provider-reconciliation-boundary.test.mjs`
