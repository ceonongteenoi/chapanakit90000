# V103.38 — Outbox Observability and Integrity Contract

## Scope
Synthetic in-memory contract tests for operational visibility and queue integrity. No production service or database is contacted.

## Integrity requirements
- Enqueue must be idempotent for the same originating operation and reconciliation kind.
- Different reconciliation kinds (for example metadata synchronization and session revocation) must remain separately traceable.
- Every job retains an operation correlation identifier and canonical profile revision.
- Terminal states are immutable under ordinary worker retries.
- Manual replay must be explicit, separately traceable, and auditable; it must not erase the original dead-letter record.

## Observability requirements
- Expose aggregate counts by state, oldest pending age, retry volume, and dead-letter rate.
- Operational metrics must not expose national ID, member ID, access/refresh tokens, JWTs, raw provider response bodies, or personal data.
- Persist only bounded allowlisted error codes; never place raw Auth provider errors or secrets in logs.
- Dead-letter jobs must remain visible and alertable. Unknown/corrupt states must not be silently treated as healthy.
- Completion timestamps and revision linkage support diagnosis without turning telemetry into an authorization source.

## Production gates
Before implementation, define retention and deletion policy, access controls for operational views, alert thresholds, safe manual replay authorization, deduplication constraints, and data-minimization rules. Verify metrics under concurrent workers and actual database constraints in an isolated non-Production project. Do not create a replay endpoint or expose raw outbox rows to ordinary users.

## Exclusions
No Supabase, Auth API, Edge Function, SQL, real user data, secrets, Vercel Preview, Merge, or Deploy is used. The model does not prove production database constraints or monitoring delivery.
