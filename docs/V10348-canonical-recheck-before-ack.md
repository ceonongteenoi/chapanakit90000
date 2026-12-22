# V103.48 — Canonical Recheck Before Worker Acknowledgement

## Purpose
Close a race window where a worker writes provider state for revision N, receives a matching read-back, but the canonical profile changes to revision N+1 before the worker acknowledges the job.

## Required acknowledgement gate
- Validate desired state and the latest canonical profile using the allowlisted role, active, and positive integer revision fields.
- Read back provider state and reject missing or malformed responses as unknown/retryable.
- Re-read canonical state immediately before acknowledgement.
- A newer canonical revision supersedes the old job; enqueue or retain work for the newest revision and never write the stale snapshot back.
- A provider revision behind desired state remains retryable.
- A provider revision ahead of canonical state, or same-revision conflicting data, requires visible integrity review.
- Acknowledge only when provider read-back and latest canonical state exactly match the desired role, active state, and revision.
- Deactivation follows the same exact-match gate; do not infer success from an HTTP response alone.

## Verification
Run `node --test tests/v10348-canonical-recheck-before-ack.test.mjs`.

## Limits
Synthetic contract tests only. They do not establish database isolation, cross-service atomicity, or actual Supabase Auth read-after-write consistency. The final canonical recheck narrows the race window but cannot create a distributed transaction with the external provider. Production implementation must use a monotonic canonical revision, durable queue semantics, idempotent provider writes, and a subsequent reconciliation trigger if the canonical profile changes immediately after the final read.

## Change boundary
Test and documentation files only on an isolated branch based on current main. No PR, Preview, Merge, Deploy, Supabase schema/configuration, Auth user/session, or Production data changes are performed.