# V103.49 — Post-Acknowledgement Revision Supersession

## Purpose
Model the unavoidable race in which canonical authority changes immediately after the worker's final canonical read and before or after the worker acknowledges the provider write.

## Contract
- A worker acknowledges only the exact revision it processed; it must not describe that acknowledgement as global convergence when canonical revision has advanced.
- If latest canonical revision is greater than the job revision, mark the old job as superseded and ensure a distinct pending job exists for the latest revision.
- Enqueue is idempotent per canonical revision; repeated triggers must not create duplicate work.
- A stale event cannot remove or overwrite a newer pending revision.
- Provider state behind the job is retryable; canonical revision regression or malformed revision requires review.
- Acknowledgement and latest-state convergence are separate statuses and metrics.

## Production implementation notes
Use a durable outbox keyed by subject and canonical revision (and job kind), with a uniqueness constraint. The canonical profile mutation and outbox insertion must be in the same database transaction. A worker may complete revision N while N+1 is enqueued concurrently; that is acceptable only if N is reported as superseded/not-current and N+1 remains pending. Never rely on a best-effort in-memory enqueue after the profile transaction.

## Verification and limits
Run `node --test tests/v10349-post-ack-revision-supersession.test.mjs`. These are synthetic contract tests, not a live distributed-system test and not evidence of Supabase/Auth production parity. No production schema or data is modified.