# V71 Sync Atomicity — Architecture Decision Record

**Status:** Investigation complete; implementation intentionally blocked pending a least-privilege transaction design  
**Date:** 2026-12-04  
**Scope:** Existing `v70-sync` Edge Function and `public.v70_sync_operations` ledger

## Verified current behavior

The deployed `v70-sync` function currently performs these operations as separate HTTP/database requests:

1. Uses its service-role admin client to insert a `pending` row in `v70_sync_operations`.
2. Uses the caller's JWT-backed Supabase client (`userDb`) to insert, update, or delete the business entity. Business-table RLS therefore evaluates the caller.
3. Uses the service-role admin client to mark the ledger row `completed` and store the response.
4. If step 3 fails after step 2 succeeds, returns `503 ledger_finalize_pending`. The business write may already be committed while the ledger remains pending.

The live schema inspection also confirmed a permissive deny policy for `anon` and `authenticated` on `v70_sync_operations` (`USING false`, `WITH CHECK false`). This is intentional defense-in-depth; the Edge Function's service-role client owns ledger access.

## Decision: do not patch the split-write flow with a privileged shortcut

The following are explicitly rejected:

- Granting broad direct access to `v70_sync_operations` to authenticated users.
- Moving business writes to a service-role client.
- Adding a `SECURITY DEFINER` RPC that writes business tables as its owner without a separately reviewed, complete authorization implementation.
- Automatically retrying a pending operation by replaying its business write. The first write may already have succeeded, so blind replay can duplicate or overwrite data.

These approaches can weaken four-tambon isolation or turn an uncertain outcome into a duplicate write.

## Required target contract

A future atomic implementation must satisfy all of the following in one PostgreSQL transaction:

1. Authenticate the caller and derive the actor from `auth.uid()`; never trust a client-supplied actor ID.
2. Enforce the existing role and tambon authorization rules for the requested entity and operation.
3. Claim the idempotency key and verify its payload hash.
4. Perform the business-row mutation under the caller's effective RLS authorization.
5. Write the audit event in the same transaction.
6. Store the final response and mark the ledger operation completed.
7. Commit all of the above together, or roll all of it back together.

A repeated key with the same payload must return the original completed result without repeating the mutation. A repeated key with a different payload must be rejected. A concurrent request using the same key must not execute the business mutation twice.

## Open design gate

The current ledger deny policy means a caller-JWT transaction cannot update the ledger directly. A candidate database transaction API must therefore be designed and threat-reviewed before implementation. In particular, a `SECURITY INVOKER` routine plus carefully scoped ledger privileges/policies may be evaluated, but must not be assumed safe until column-level grants, row ownership, key uniqueness, policy behavior, and direct-client abuse cases are proven. If a privileged routine is considered, its authorization boundary and RLS behavior require an explicit security review.

No ledger grants, RLS policies, database functions, production rows, or deployed Edge Function code are changed by this ADR.

## Recovery contract for existing pending rows

Until atomicity is implemented, pending operations are **indeterminate**, not automatically failed:

- Do not retry the business mutation just because the ledger is pending.
- Reconcile the target entity using the exact entity type, operation type, entity ID, actor, operation key, payload hash, and a trusted audit event.
- Mark an operation completed only when the original business write can be positively identified and matched.
- Mark it failed/retryable only when evidence proves the business write did not commit.
- Escalate ambiguous cases for manual review; preserve the original ledger row and audit evidence.

The reconciliation path must be idempotent, append-only in its decision trail, and restricted to an authorized operator.

## Required staging test matrix

Before enabling writes or deploying a replacement function, test:

- Each supported entity type under all four tambon scopes and each relevant role.
- Read/write/update/delete boundaries, including cross-tambon and cross-member attempts.
- Same key + same payload, same key + changed payload, and concurrent duplicate requests.
- Failure before mutation, during mutation, during audit insertion, and after mutation but before response delivery.
- Proof that a transaction rollback leaves neither a business-row change nor a completed ledger row.
- Proof that successful retries return the original response and do not create a second payment, donation, member, or other entity.
- Direct authenticated attempts to read or mutate other users' ledger rows.
- Audit chain integrity and correct tambon attribution for child entities.

## Release gate

Do not merge this work to `main`, apply migrations to production, or deploy a new `v70-sync` until the transaction design, staging matrix, backup/restore procedure, and deployment checks pass.