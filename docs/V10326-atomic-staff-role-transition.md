# V103.26 — Atomic Staff Role Transition Command Contract

Date: 2026-12-21
Base: main at `01fd815c7613bf3b81c7304e3f76ac07b509419c`
Scope: design and static contract tests only; no Production changes.

## Purpose

Define one server-owned command for staff role and active-state transitions. The command must make the canonical profile change, idempotency record, and authorization audit indivisible. It must preserve at least one active Admin and prevent stale Auth metadata from granting authority.

## Canonical authority

- The verified session `auth.uid()` is the only actor identity. Never accept actor UUID, actor role, capabilities, or fund scope from request JSON.
- `v67_profiles` is the canonical source for staff role and active state.
- Authorization requires exactly one active actor profile and an explicitly approved capability for the requested operation.
- Target identity must resolve to exactly one profile.
- JWT claims and Auth `app_metadata` may support session lifecycle only; they are not an authorization fallback.
- Missing, inactive, duplicate, unreadable, or ambiguous profiles deny the command.

## Proposed command boundary

A future SECURITY DEFINER database function (name to be finalized after deployed-source and schema inventory) accepts only:
- target profile UUID;
- requested role from an allowlisted role set;
- requested active state;
- mandatory reason;
- idempotency key;
- expected target profile version.

It must not accept actor UUID, actor role, Admin count, permission claims, fund assignment, or a client-supplied audit actor.

## Single-transaction protocol

1. Derive actor UUID from `auth.uid()`; reject null.
2. Acquire the same global transaction-scoped Admin-roster advisory lock used by every role/active-state writer.
3. Lock actor and target profile rows in deterministic UUID order to avoid deadlocks.
4. Verify exactly one active actor profile and the explicit role-transition capability.
5. Validate target version and allowlisted target state.
6. Validate reason and idempotency key; hash the canonical request payload server-side.
7. Look up the idempotency record. Same actor + same key + same payload returns the recorded result; same key with different actor or payload is rejected.
8. Count active Admins from `v67_profiles`. Reject any demotion/deactivation that would leave fewer than one active Admin. Promotion uses the same roster lock.
9. Apply profile role/active-state update and increment version.
10. Insert immutable operation result and authorization audit in the same transaction.
11. Return operation ID, target version, resulting canonical role/active state, and resulting active-Admin count. No PII is needed in the response.

Any exception rolls back the profile mutation, idempotency result, and audit together. Do not call Auth Admin APIs or network services while holding the database lock.

## Post-commit session synchronization

Auth `app_metadata` synchronization and global sign-out are separate post-commit tasks because Postgres and Auth Admin API do not share a transaction.

- The canonical profile update is effective immediately for every server-side authorization check.
- A metadata-sync failure must never restore old authority.
- Record pending synchronization state and retry safely.
- Global sign-out is defense-in-depth; a stale JWT must fail authorization against the canonical profile.
- Do not report the entire transition as fully synchronized until both follow-up tasks are verified.

## Required schema/privilege review before implementation

- Inspect actual `v67_profiles` columns, primary/unique keys, triggers, RLS policies, grants, and existing version fields.
- Inspect all deployed writers, including `v67-user-admin`, `admin-users`, `staff-admin`, direct RPCs, and direct table DML.
- Ensure no alternate writer can modify `app_role` or `is_active` without the same roster lock.
- Pin SECURITY DEFINER `search_path`; derive actor from `auth.uid()`; revoke PUBLIC/anon execution; grant only the intended authenticated role.
- Confirm function owner and that service-role or legacy endpoints cannot bypass the command.
- Do not create guessed migrations or assume proposed columns/tables already exist.

## Negative and concurrency test matrix

- Null/invalid JWT; actor missing, inactive, duplicate or not Admin-authorized.
- Client attempts to spoof actor UUID, role, capability, Admin count, or audit actor.
- Target missing, ambiguous, stale expected version, invalid role, blank reason.
- Same idempotency key and same payload replays without a second mutation.
- Same key with different payload or actor is rejected.
- Two active Admins concurrently demoted/deactivated: exactly one transition may remove Admin status; final count is one.
- Sole active Admin demotion/deactivation is rejected.
- Concurrent promotion and demotion serialize under the same lock.
- Failure injection after profile update but before audit/operation insert rolls everything back.
- Auth metadata sync failure leaves canonical downgrade effective; retry does not reapply transition.
- Direct legacy endpoint call with stale Admin metadata is denied after canonical downgrade.

## Release gates

1. V103.25 disposable PostgreSQL concurrency run must pass.
2. Implement the command in a disposable database using the actual schema shape, then run transaction, idempotency, grants, RLS, and concurrency tests.
3. Verify all writers and deployed Edge Function source; no untracked writer remains.
4. Test Auth metadata and sign-out retry in a disposable Auth environment.
5. Obtain explicit approval before Production SQL, Auth, Edge Function, or application rollout.

## Explicit non-actions

This branch creates no SQL migration/function/trigger, RLS policy, Edge Function implementation, Auth change, frontend change, or Production data change. It does not create a PR, Vercel Preview, Merge, or Deploy. The V103.25 fixture proves PostgreSQL lock behavior only; it is not proof of Production schema or Auth integration parity.
