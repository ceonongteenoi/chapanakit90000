# V103.37 — Durable Outbox Worker Lease Contract

## Purpose
Specify safe worker claiming, retry, fencing, and recovery semantics for Auth reconciliation outbox jobs. This is a synthetic Node.js contract model only.

## Required worker behavior
- Claim work atomically so only one unexpired lease is active for a job.
- Each claim receives a fresh fencing token. A worker whose lease expires or is replaced cannot acknowledge or mutate job state.
- Completion and retry updates must verify both lease owner and fencing token.
- Failed calls release the lease and schedule bounded exponential backoff. Attempts are capped; exhausted jobs enter a visible dead-letter state.
- Workers always read the latest canonical profile and revision before applying metadata changes.
- An older event must not overwrite metadata already reconciled to a newer revision.
- Missing canonical profile is a terminal, observable error; never infer a role from the outbox payload.
- Duplicate delivery after completion is harmless. External Auth API calls must be designed as idempotent reconciliation to the latest desired state.

## Production implementation gates
A real implementation requires a database-backed atomic claim (for example, row locking with SKIP LOCKED), lease expiry, monotonically unique fencing token, attempt count, next-attempt timestamp, last error, and dead-letter observability. Worker acknowledgement must be a conditional update matching job id, owner, and fencing token. Do not rely on an in-memory lock across worker instances.

External Auth API calls cannot be made transactionally with Postgres. After each call, re-read the canonical profile revision before marking the job complete; if the profile changed, enqueue or retain work to reconcile the latest state. Define operational alerting and an approved manual replay procedure for dead-letter jobs.

## Test boundary
Tests use only in-memory synthetic data. They do not establish Postgres locking behavior, Auth API idempotency, Edge Function parity, or Production readiness. No Supabase, network, secrets, user data, Preview, Merge, or Deploy is used.
