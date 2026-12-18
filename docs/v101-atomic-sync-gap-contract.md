# V101.16 — Atomic Sync gap and safe-retry contract

Status: repository-only audit and remediation contract. No database migration or Edge Function deployment is included.

## Verified source behavior

The current `supabase/functions/v70-sync/index.ts` uses separate PostgREST requests for:
1. inserting a `pending` row in `v70_sync_operations` using the service-role client; and
2. inserting/updating the business row using a client carrying the caller's JWT; and
3. marking the ledger row `completed` in another service-role request.

The business write and ledger completion are therefore not one PostgreSQL transaction. If step 2 commits and step 3 fails, the function returns HTTP 503 with `ledger_finalize_pending`. The business row may already exist while the operation ledger remains `pending`.

The existing idempotency helper correctly refuses to replay a pending operation as a new write. It does not reconcile whether the business write committed. A client must not retry with a new operation key merely because it received the 503 response.

## Safe client behavior until atomic remediation

- Treat `ledger_finalize_pending` and `operation_pending` as an indeterminate outcome, not as proof that the business write failed.
- Keep the original operation key and payload unchanged.
- Do not create a replacement key and do not submit a second payment, donation, expense, application, or receipt.
- Check the operation history and the corresponding business record through an authorized read path.
- If the outcome cannot be established, stop and route it to an authorized administrator for reconciliation.
- Do not issue a confirmed-collection receipt while payment/donation status is pending or indeterminate.

This is an operational containment rule, not a substitute for a transaction.

## Required target architecture

Implement one database-owned transaction boundary, preferably a narrowly scoped Postgres RPC invoked by the Edge Function. The RPC must:
1. derive and verify the authenticated actor from the caller JWT (or receive a verified actor identity only through a trusted, non-spoofable boundary);
2. reserve the unique `(user_id, operation_key)` and compare the canonical payload hash;
3. serialize concurrent attempts for the same key;
4. enforce entity allowlists, fund/tambon scope, state transitions, and separation-of-duties rules inside the transaction;
5. perform the business write under an authorization model that preserves equivalent RLS checks and does not silently broaden service-role access;
6. allow existing audit triggers to execute in the same transaction;
7. allocate any receipt number in the same transaction, using the approved fund/document-series scope;
8. store the final response and complete the idempotency record before commit; and
9. roll back the reservation, counter, business row, and audit event together on failure.

A simple Edge Function sequence of multiple Supabase client calls is not atomic, even if all calls are awaited sequentially.

## Required verification before production

- Isolated Postgres integration tests for commit and rollback behavior.
- Concurrent same-key requests proving exactly one business row and one receipt allocation.
- Same-key/different-payload conflict test.
- Simulated response loss after commit, followed by replay of the original response.
- RLS/permission tests for Admin, scoped Registrar, Treasurer, and read-only roles.
- Verification that business writes retain caller authorization and cannot use a service-role bypass to exceed fund/tambon scope.
- Receipt uniqueness tests for each approved fund and document series.
- Review of the deployed Edge Function version and migration state before rollout.

Unit tests or source-pattern checks alone do not prove transaction atomicity. No production migration, RLS change, data mutation, or Edge Function deployment is authorized by this document.
