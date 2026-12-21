# V103.25 — Last Active Admin Transaction Safety

Date: 2026-12-21
Base: main at `f0fe7f5748a05a38ea3c4b539b28ec500b2dcfc1`
Scope: design and source-contract tests only

## Objective

Prevent any concurrent role-change or account-deactivation requests from leaving the system with zero active Admin profiles. The invariant is:

`count(active v67_profiles where app_role = 'admin') >= 1`

The invariant must be enforced inside the same PostgreSQL transaction that changes the canonical profile. A browser-side count, Edge Function pre-check, or Auth app_metadata count is not sufficient.

## Required transaction protocol

1. Authenticate the caller and derive actor UUID from the verified token; never accept actor/role from the request body.
2. Require exactly one active canonical Admin actor profile.
3. Require an exact target profile and validate requested role/active state.
4. Acquire one transaction-scoped global lock for the Admin roster (for example, a fixed `pg_advisory_xact_lock` key). Every command that can promote, demote, or deactivate an Admin must acquire the same lock before counting or changing profiles.
5. Lock the target profile row, then compute the active Admin count from canonical `v67_profiles` within the transaction.
6. If the target is currently an active Admin and the requested result removes Admin status, reject when the count is one. If the count is greater than one, permit only after all other authorization and reason/idempotency checks pass.
7. Apply the canonical profile update and append audit/operation state in the same transaction. Any error rolls all of these changes back.
8. Return the resulting active Admin count and canonical profile version/state. Do not rely on subsequent Auth metadata synchronization for this invariant.

The roster lock is deliberately global because the invariant is global. A target-row lock alone is insufficient: two transactions can lock different Admin rows, each observe a count of two, and each demote one row. The global lock serializes all changes that can affect the count.

## Locking and ordering

- All role-transition commands use the same lock namespace and key.
- Acquire the roster lock before target-row locks and before counting Admins.
- Keep the transaction short; do not call Auth Admin APIs or network services while holding the lock.
- Avoid a second command path that updates `v67_profiles.app_role` or `is_active` without this lock. Inventory and retire/guard legacy writers first.
- A retry after transaction rollback may reuse the same idempotency key. A committed operation must return the recorded result and must not apply twice.
- Promotion to Admin also uses the same lock so concurrent transitions have a consistent serialization order.
- The command must reject self-demotion unless a separately approved break-glass flow exists.

## Required concurrency cases

| Initial active Admins | Concurrent requests | Expected invariant |
|---:|---|---|
| 2 | Demote Admin A and deactivate Admin B | Exactly one succeeds; final count is 1 |
| 1 | Demote the sole Admin and deactivate same Admin | Both rejected; final count is 1 |
| 2 | Demote A and promote C | Serialized; final count is at least 1 |
| 1 | Promote C and demote A | Serialized; final count is at least 1 |
| 3 | Two separate demotions | Both may succeed serially; final count is 1 |
| 1 | Retry same committed operation | Idempotent replay; no second mutation |

Concurrency assertions must use independent database sessions against the same disposable PostgreSQL instance. Sequential unit tests do not establish race safety.

## Security and failure requirements

- Authorization uses verified actor UUID and active `v67_profiles`; no JWT role claim or client-supplied role.
- Count only canonical active Admin profiles, not Auth metadata.
- Missing, duplicate, inactive or unreadable actor/target profile means deny.
- Any error before commit rolls back profile, operation ledger and audit changes together.
- Auth metadata sync and global sign-out happen after commit, outside the roster lock. Their failure cannot restore a removed Admin role.
- Audit actor is derived from the verified session; include reason, target, previous/new role and active state, operation key, and resulting count. Never log tokens or secrets.
- Direct SQL grants and alternate Edge Function writers must be reviewed; a guarded RPC is not sufficient if another granted path can mutate the same fields.

## Rollout blockers

1. Enumerate every current and legacy writer of `v67_profiles.app_role` and `is_active`.
2. Capture exact deployed source and reconcile it with Git.
3. Route all role-changing operations through one guarded database command.
4. Implement a disposable PostgreSQL concurrency harness and verify all cases above with separate sessions.
5. Verify Auth metadata and global sign-out retry behavior in a disposable Supabase Auth project.
6. Review RLS, EXECUTE grants, function owner, pinned search_path, and direct table DML privileges.
7. Obtain explicit approval before any Production migration or Edge Function deployment.

## Non-actions

This branch creates no migration, SQL function, trigger, RLS policy, Edge Function behavior change, Auth change, or frontend role-management change. It does not read or write Production data. No PR, Preview, Merge, or Deploy is initiated by this branch.
