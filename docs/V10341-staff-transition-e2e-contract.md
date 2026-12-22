# V103.41 — Staff Transition End-to-End Contract

## Scope
A synthetic, in-memory end-to-end contract connecting canonical profile transition, idempotency, audit, and Auth reconciliation outbox semantics. It is not a deployed implementation and does not prove Supabase or Auth API parity.

## Invariants tested
- Actor is resolved from the synthetic bearer subject and must be an active Admin.
- Target revision must match to prevent stale writes.
- Role is allowlisted and reason is mandatory.
- Last active Admin cannot be demoted.
- Profile revision, idempotency result, audit event, and outbox job commit together.
- Audit failure leaves all state unchanged.
- Replayed idempotency key returns the same result without duplicate side effects.
- Reuse of a key with a different payload is rejected.
- A committed transition reports reconciliation_pending until the outbox worker completes it.

## Production prerequisites remain
The live schema has no revision column or transition ledger in the previously inspected snapshot. Production Edge Functions and profile writers must be freshly inventoried. A separate non-Production Supabase project is still required for direct HTTP integration tests. Never run this synthetic suite against Production.

## No deployment
No Supabase SQL, RLS, Auth, Edge Function, secret, member/fund data, Vercel Preview, Merge, or Deploy is changed by this contract.
