# V103.43 — Reconciliation Race Safety Contract

## Scope
Synthetic in-memory tests for worker lease ownership, fencing tokens, stale event ordering, canonical revision monotonicity, deactivation propagation, and audit acknowledgement. This does not call Production or Supabase.

## Safety properties
- An unexpired lease cannot be claimed by a second worker.
- Expired work can be reclaimed with a new fencing token.
- A former lease owner cannot apply or acknowledge after reclamation.
- A worker applies the latest canonical profile revision, not stale event contents.
- An older revision cannot overwrite a newer applied revision.
- Deactivation is propagated as inactive state.
- Completed work is not claimed again.
- Successful acknowledgement records the applied revision.

## Limitations and rollout gates
This model does not prove PostgreSQL locking, Edge Function behavior, Supabase Auth API semantics, distributed worker correctness, or Production parity. Before implementation, validate transaction isolation, lease updates, row locks, clock source, retry semantics, and Auth provider behavior in a separate non-Production Supabase project. Do not deploy based on this suite alone.

## No Production impact
No Supabase objects, Auth users/sessions, secrets, member/fund records, Vercel Preview, Merge, or Deploy are changed.
