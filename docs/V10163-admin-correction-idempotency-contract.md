# V101.63 — Admin Member-Fund Correction Idempotency Contract

## Status

Design contract only. No migration, RPC signature, grant, table, client, or Production behavior is changed by this document.

## Problem

V101.60 protects against stale writes with expected old member/fund IDs, but it does not provide response-idempotent retries. If the server commits a correction and the client loses the response, retrying the same command sees the old identity mismatch and returns a stale conflict instead of the original successful result.

## Existing ledger available

The current schema already has `public.v70_sync_operations` with:
- unique `(user_id, operation_key)`;
- `entity_type`, `operation_type`, `entity_id`, and a SHA-256 `payload_hash`;
- `pending`, `completed`, and `failed` status plus JSONB `response`;
- no direct table privileges for `anon` or `authenticated`; `service_role` is granted table access.

The V101.60 RPC is `SECURITY DEFINER`, derives the actor from `auth.uid()`, and already performs the correction and audit events in one transaction. The ledger can be reused only from inside a narrowly scoped privileged command; it must not be exposed to browser clients or written through a service-role request outside the business transaction.

## Required command contract

Add a required caller-generated `p_operation_key` (8–128 characters) to a versioned Admin correction RPC. Namespace keys internally, e.g. `admin-member-fund-correction:<caller-key>`, so they cannot collide with unrelated Sync operations. The actor is always `auth.uid()`; callers cannot choose `user_id`.

Compute the canonical SHA-256 payload hash inside PostgreSQL over a stable representation containing at minimum:
- command name/version;
- relationship ID;
- expected old member ID and fund ID;
- target member ID and fund ID;
- normalized correction reason.

Do not accept a caller-supplied payload hash.

## Transaction algorithm

All steps remain in the same PostgreSQL transaction as the correction:

1. Require a non-null active Admin actor and validate the reason and all IDs.
2. Compute the canonical payload hash and namespaced operation key.
3. Attempt to reserve `v70_sync_operations` using `(auth.uid(), operation_key)`, `entity_type='member_fund'`, `operation_type='update'`, and the computed hash.
4. If the key already exists, lock and inspect that row:
   - Different entity, operation type, or payload hash: reject with `OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`.
   - `completed`: return the stored original response without re-running the correction, consuming another capability, or emitting new audit events.
   - `pending`: return `OPERATION_PENDING`; never suggest retrying with a new key.
   - `failed`: return a stable failure code; do not silently reuse the key.
5. For a newly reserved key, run the existing expected-old identity check, uniqueness check, target existence/active-fund validation, one-use capability insert, guarded UPDATE, row audit, and reason-bearing command audit.
6. Mark the operation row `completed`, store the stable response (at minimum operation key, relationship ID, and final target identity), and commit.
7. Any failure rolls back the ledger reservation, capability, relationship update, and both audit events together. Do not write a separate failed row outside the transaction.

## Concurrency and replay rules

- Two simultaneous requests with the same actor/key and same payload must serialize on the unique constraint; exactly one performs the correction and the other returns the stored original response.
- Same actor/key with a different payload must conflict and must not mutate anything.
- A different actor using the same key is a different ledger namespace because the unique key includes user ID.
- A completed replay must not append another audit event or consume a second capability.
- A stale expected identity with a new operation key remains a conflict.
- Do not delete completed operation rows to permit key reuse. The existing ledger's unique key is permanent unless a row is physically deleted; expiry is not permission to reuse.

## Migration and compatibility requirements

- Prefer a new versioned RPC name/signature rather than PostgreSQL overloading that may make PostgREST resolution ambiguous.
- Revoke EXECUTE on the old six-argument correction RPC from `authenticated` when the new version is ready; do not leave an idempotency bypass callable.
- Preserve the existing capability trigger, `search_path=''`, trusted function owner, role checks, and exact effective EXECUTE grants.
- The correction command remains Admin-only across all four tambons and central funds, with a mandatory reason and same-transaction audit. This broad scope does not apply to Treasurer or other scoped roles.
- No generic Sync or client-side service-role path may perform the identity correction.

## Required tests before implementation approval

1. New key + valid correction: exactly one row mutation, one row audit, one command audit, one completed ledger record.
2. Same key + same payload after commit: returns the exact original response; no new mutation or audit event.
3. Same key + changed reason, target member, target fund, expected identity, or relationship: conflict; no mutation.
4. Concurrent same-key/same-payload requests: one execution and one replay response.
5. Concurrent same-key/different-payload requests: one execution, one conflict.
6. Audit failure: correction and idempotency reservation both roll back.
7. Capability mismatch/replay matrix remains passing.
8. Direct PostgREST access to the ledger remains denied for anon/authenticated.
9. RPC catalog owner, SECURITY DEFINER, empty search_path, and EXECUTE grants remain verified.

## Release gate

NO-GO for Production until implementation, PostgreSQL negative/concurrency tests, and an approved full Supabase integration review are complete. The current disposable PostgreSQL 17 workflow is not a substitute for GoTrue/JWT/PostgREST validation. Do not create a paid staging environment or change Production without explicit approval.