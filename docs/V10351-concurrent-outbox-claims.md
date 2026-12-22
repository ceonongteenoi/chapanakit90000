# V103.51 — Concurrent Outbox Claim Contract

## Purpose
Exercise worker-claim isolation and fencing under multiple workers, including exact lease-expiry boundaries.

## Covered
- Two workers claim distinct pending jobs in sequence.
- A live lease cannot be claimed by a second worker.
- Expired leases can be reclaimed with a higher generation.
- Stale workers cannot complete work after reclaim.
- A lease cannot be completed at or after expiry.
- Only the current owner may release or complete a lease.
- Uniqueness is scoped to subject, revision, and job kind.
- Completed jobs are not claimable again.

## Production requirements
A real PostgreSQL implementation must use an atomic claim statement/transaction (for example, row locking with SKIP LOCKED), database time, a monotonically increasing lease generation, and conditional completion/release predicates over job ID, owner, generation, state, and expiry. A JavaScript model cannot prove row-lock behavior or cross-process race safety.

## Verification
Run node --test tests/v10351-concurrent-outbox-claims.test.mjs.

## Limits and change boundary
Synthetic in-memory contract tests only. No Production or Supabase changes, no Auth calls, no real member data, no Preview, no deployment. Disposable PostgreSQL integration tests remain required before implementation.
