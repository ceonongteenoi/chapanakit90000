# V103.50 — Durable Outbox Recovery Contract

## Purpose
Verify that a committed canonical operation always has durable follow-up work, and that worker interruption does not silently lose or duplicate reconciliation jobs.

## Contract covered
- Canonical operation and outbox insertion are one database transaction: both commit or neither commits.
- Job identity is idempotent by subject, canonical revision, and job kind.
- Different revisions and kinds remain independently traceable.
- A claimed job remains recoverable after lease expiry.
- Reclaim issues a new fencing token; stale workers cannot acknowledge or mutate the reclaimed job.
- Only the current lease owner can acknowledge or release a job.
- Provider timeout returns the same job to retryable state without losing its revision or identity.
- Completed jobs are not reclaimed; invalid operations cannot create queue records.

## Production implementation requirements
Use a durable database outbox with a unique key over subject, canonical revision, and job kind. Insert it in the same transaction as the canonical profile mutation. Use database time for lease expiry, monotonically changing lease generations or unguessable fencing tokens, bounded retries, and explicit dead-letter state. Never acknowledge a provider operation solely from an HTTP response; use the read-back convergence contract from V103.47–V103.49.

## Verification
Run `node --test tests/v10350-durable-outbox-recovery.test.mjs`.

## Limits
These are synthetic in-memory contract tests. They do not prove PostgreSQL locking, durable storage, process crash consistency, Supabase Auth semantics, or Production parity. A real implementation needs PostgreSQL integration tests on a disposable non-production database before any rollout.

## Change boundary
Test and documentation only on an isolated branch. No Supabase project, schema, Auth user/session, secrets, real member data, Vercel Preview, Production, or deployment changes.