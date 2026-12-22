# V103.44 — Worker Crash-Recovery Contract

## Scope
Disposable in-memory contract tests for the Auth metadata reconciliation worker. This is not a production worker, Supabase migration, provider integration, or proof of live Auth API behavior.

## Failure windows covered
- Worker crashes after claiming: lease expiry permits a new worker to reclaim.
- Provider call fails: the job remains retryable and is not marked complete.
- Provider succeeds but worker crashes before acknowledgement: a later attempt re-reads the canonical profile and repeats an idempotent latest-state reconciliation.
- Canonical role/active state changes while a job is waiting: retry uses the newest revision, not a stale queued snapshot.
- Stale worker cannot acknowledge after a lease is reclaimed.
- Retry delay and maximum attempts prevent hot loops; exhausted work becomes visible as dead-letter.
- Audit is appended only after successful provider reconciliation and acknowledgement.

## Production safeguards required before implementation
1. Provider updates must be idempotent state-setting operations; do not model them as additive mutations.
2. Worker must read the current canonical profile at execution time.
3. Lease token must fence both provider-side state transitions where possible and database acknowledgement. A database lease alone cannot cancel an already-running external request.
4. Auth metadata must never be accepted as authorization authority.
5. Keep provider errors bounded/redacted; never log bearer tokens, national IDs, passwords, or raw provider payloads.
6. Dead-letter replay must be an explicit, separately audited operation.
7. Test against a dedicated non-production Supabase project before any Production migration or deployment.

## Verification
Run:
`node --test tests/v10344-worker-crash-recovery-contract.test.mjs`

All fixtures are synthetic and in memory. No Supabase, Auth API, real accounts, secrets, or user data are accessed.
