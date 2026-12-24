# V103.31 — Auth Metadata and Stale-Session Authorization Release Gates

Status: design and source-contract tests only. This document does not authorize deployment.

## Objective

Prevent stale Auth JWT claims or Auth `app_metadata` from preserving administrative access after the canonical staff profile has been downgraded, deactivated, or otherwise revoked.

## Verified baseline carried forward

- `v67_profiles` is the proposed canonical source for staff role and active state.
- The captured Production `v67-user-admin` v9 writer updates `v67_profiles` through a service-role client, then separately updates Auth ban duration and writes audit information. These operations are not one database transaction.
- A role-only downgrade in that captured v9 path does not trigger global sign-out.
- Production snapshots recorded `admin-users` v5 and `staff-admin` v3 as active endpoints. GitHub 410 stubs do not retire deployed Supabase Edge Functions.
- V103.30 is a disposable PostgreSQL model. It is not proof of Supabase Auth, PostgREST, deployed Edge Function, or live-schema parity.

Re-read all live state immediately before any release decision; snapshots can become stale.

## Required authorization invariant

Every privileged request must derive the actor from a verified bearer token and then re-read the canonical active staff profile. A JWT role claim, Auth `app_metadata`, client-supplied role, or stale UI state must never independently grant authority.

Decision sequence:

1. Verify the bearer token and obtain `auth.uid()`.
2. Load exactly one canonical `v67_profiles` row for that user.
3. Require `is_active = true`.
4. Resolve the required capability from the canonical role and approved permission overrides.
5. Apply fund and tambon scope checks.
6. Deny by default on missing, duplicate, inactive, stale, or inconsistent identity state.

This check must occur server-side on every privileged request, including direct HTTP calls that bypass the UI.

## Role downgrade / deactivation protocol

- The canonical profile mutation is the security boundary. Once committed, the old JWT must fail privileged authorization even if its role claim and Auth metadata still say Admin.
- Auth metadata synchronization and global sign-out are follow-up convergence actions, not the authorization boundary.
- Record an explicit transition state such as `pending_auth_sync`, `completed`, or `sync_failed`; never display full completion while synchronization remains pending.
- Make synchronization retryable and idempotent. A retry must not repeat the canonical role mutation or duplicate the audit event.
- Global sign-out is defense in depth. It must not be treated as a substitute for canonical-profile authorization.
- Preserve the last-active-Admin transaction guard and serialize all role/active-state writers through the same database command/lock.
- Do not call Auth/network APIs while holding the database roster lock.

## Legacy endpoint containment

Before release, enumerate every deployed Edge Function, RPC, trigger, scheduled job, and external client that can grant or mutate administrative authority.

For each legacy endpoint:
- Read the current deployed source/version/configuration; do not infer Production state from GitHub.
- Either retire it in Supabase and verify direct HTTP rejection, or patch it to enforce canonical profile authorization.
- Test with a previously issued Admin JWT after profile downgrade and after profile deactivation.
- Verify that an old Auth Admin claim cannot bypass the canonical profile check.
- Verify that endpoints with `verify_jwt=false` perform their own strict bearer-token verification and fail closed.

## Required test matrix

| Scenario | Expected result |
|---|---|
| Active Admin, valid token, authorized capability | Allow |
| Admin profile downgraded to Registrar; old JWT still says Admin | Deny Admin-only operation |
| Admin profile deactivated; old JWT still valid | Deny all staff-only operations |
| Auth metadata sync pending or failed | Canonical authorization already denies revoked capability; UI reports pending/failure |
| Retry same sync operation | Idempotent convergence; no duplicate transition/audit |
| Missing, invalid, expired, or malformed bearer token | Deny |
| Caller supplies another actor ID or role | Ignore/reject spoofed identity |
| Legacy endpoint still trusts only Auth metadata | Release blocker |
| Legacy endpoint retired in GitHub but still active in Supabase | Release blocker |
| Concurrent demotions/deactivations | At least one active Admin remains |
| Sole active Admin demotion/deactivation | Reject atomically |
| Registrar/Member attempts privileged endpoint | Deny |

## Release gates

1. Re-read current `v67_profiles` schema, grants, RLS, triggers, Data API exposure, and function ownership.
2. Inventory all live writers, including `v67-user-admin`, `admin-users`, `staff-admin`, RPCs, direct DML, provisioning triggers, and external clients.
3. Implement one atomic canonical-profile transition command with actor derived from `auth.uid()`, capability checks, expected-version protection, idempotency, audit, and last-Admin serialization.
4. Remove or narrow direct profile DML paths without breaking the `auth.users` provisioning trigger.
5. Verify every privileged endpoint re-reads canonical profile state; contain the deployed legacy endpoints.
6. Test stale-token downgrade/deactivation against disposable Supabase Auth/Edge Function infrastructure or a faithful integration environment.
7. Verify Auth metadata retry and sign-out behavior, including partial failure and recovery.
8. Obtain explicit user approval before any Production SQL, grant/RLS change, Auth change, Edge Function deployment, or data mutation.

## Explicit non-actions

This V103.31 artifact does not create or alter database objects, policies, grants, users, Auth metadata, sessions, Edge Functions, secrets, Production data, Preview deployments, pull requests, or deployments.
