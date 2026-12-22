# V103.36 — Auth Metadata Reconciliation and Session Revocation Contract

## Scope
A local, synthetic contract test only. This does not deploy or modify Supabase, Auth, Edge Functions, Production data, or Vercel.

## Authority and state model
- The canonical staff profile is the only authorization authority. Every privileged request must resolve the current active profile and role/capability server-side.
- A role transition must atomically commit the canonical profile change, operation/idempotency record, audit event, and reconciliation outbox record.
- The immediate response is `reconciliation_pending`; it must not claim that Auth metadata or sessions have already been synchronized.
- Auth metadata is a compatibility/session hint only. Stale Admin metadata must never restore privilege after canonical downgrade or deactivation.

## Reconciliation worker
- Treat outbox payload as a wake-up signal, not the authoritative role snapshot.
- On every attempt, read the latest canonical profile and revision. This makes delayed and out-of-order events converge to current state.
- Metadata failures remain retryable with bounded backoff and observable error state.
- Session revocation is independent of metadata synchronization. Global sign-out is not claimed unless the target user's required JWT is available and the Auth operation succeeds.
- Record `unavailable_no_target_jwt` or retry state honestly; do not equate metadata success with session revocation.

## Local contract tests
The Node test suite covers atomic state staging, metadata failure/retry, latest-profile reconciliation, out-of-order events, no-target-JWT handling, sign-out failure, stale metadata denial, audit rollback, and idempotent replay.

## Production gates still open
Before any implementation: inspect actual deployed Edge Function callers and Auth Admin API behavior; define a durable outbox schema and worker ownership; confirm retry/lease/dead-letter semantics; add real PostgreSQL concurrency and rollback tests; run direct HTTP negative tests against a separately approved non-Production Supabase project; verify every privileged endpoint uses canonical profile authorization. Do not revoke existing grants or retire active Production functions until dependent writers and clients are migrated and verified.

## Explicit exclusions
No real JWT, Auth API, Supabase database, RLS, Edge Function, secrets, user data, network call, Preview, Merge, or Deploy is exercised by this model.
