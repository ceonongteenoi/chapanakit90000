# V103.23 — Canonical Admin Authority and Safe Role-Transition Design

Date: 2026-12-21
Baseline: V103.22 branch head `b173568753161e472d5bc30d8a09fbbd4bd40e90`
Production project: `yskgbuytmmwhpdgdvgzz`

## 1. Decision proposed

Make the active row in `public.v67_profiles` the sole canonical source for staff identity, role and active state. Auth JWT claims and `auth.users.raw_app_meta_data` are identity/session metadata only; they must never independently grant staff privileges.

The authorization decision must be derived server-side for every request:

`verified auth.uid() -> active v67_profiles row -> approved capability -> explicit fund assignment -> optional tambon restriction -> resource/business rule`

Any missing, inactive, ambiguous, revoked, expired, mismatched or unavailable dependency means deny. Do not fall back to `app_metadata.app_role`, client-supplied role, local state, or a cached role claim.

This proposal does not grant capabilities to Executive, Treasurer, Registrar, Collector or Auditor. Their capability matrix remains unapproved until the owner approves it. Admin remains an explicit audited superuser exception, still subject to active profile and session verification.

## 2. Evidence carried forward from V103.22

Production currently has three account-management Edge Functions:
- `v67-user-admin` v9 — caller authority is checked against active `v67_profiles`.
- `admin-users` v5 — caller authority is checked against Auth app_metadata.
- `staff-admin` v3 — caller authority is checked against Auth app_metadata.

The current frontend account-management caller uses `v67-user-admin`. The two legacy endpoints are not found in the current `index.html` caller path, but remain deployed and directly addressable.

A role-only downgrade through v9 updates `v67_profiles.app_role` but does not synchronize Auth app_metadata or globally sign out the user's existing session. A subsequent call to either legacy endpoint may therefore still be authorized using stale Admin metadata.

The aggregate-only Production check at audit time found no active non-Admin profile whose Auth metadata still indicated active Admin. This is a latent transition defect, not evidence of a presently observed non-Admin Admin session.

## 3. Canonical authorization contract

### 3.1 Identity

- Accept only a verified Supabase Auth access token.
- Derive actor UUID exclusively from verified `auth.uid()` / Auth `getUser(token)`.
- Load exactly one active profile by `user_id = actor UUID`.
- Never accept actor UUID, role, active state, capability, fund ID or tambon scope from request body as authority.
- If profile lookup errors, returns zero rows, or returns an ambiguous result, deny.

### 3.2 Role and capability

- `v67_profiles.app_role` is the authoritative role label.
- `permission_overrides` may only narrow or explicitly grant capabilities after the role-capability matrix has been approved and server-enforced.
- Admin superuser behavior must be an explicit code/database rule with audit records, not an accidental default from client UI or stale JWT claims.
- For non-Admin roles, require an approved capability record and exact assignment for the requested fund/resource.
- Never infer fund access from role name or `profile.tambon_id`.
- Tambon scope may only narrow an already valid fund assignment.

### 3.3 Session and cache behavior

- JWT `app_metadata` is not an authorization cache.
- Any in-memory or edge cache of profile/capability data must have a short, explicit invalidation strategy; default proposal is no positive authorization cache for role-changing operations.
- Role changes, account disable, assignment revoke and capability revoke must invalidate all supported sessions. If global sign-out fails, the canonical profile change must still cause all canonical-authority endpoints to deny the old privilege.
- Legacy endpoints must be retired or updated to canonical profile checks before role-change operations are considered safe.

## 4. Safe role-transition protocol

A role change is a security-sensitive state transition, not a simple profile update.

### 4.1 Preconditions

1. Verify caller JWT and derive actor from token.
2. Load active actor profile from `v67_profiles`; require Admin.
3. Load target profile by exact target user UUID; reject missing/ambiguous target.
4. Validate target role against a server-owned allowlist.
5. Validate that the caller is not changing their own role unless a separately approved break-glass workflow exists.
6. Prevent demotion/deactivation of the last active Admin. The check must be serialized/transactional to prevent two concurrent Admin changes from removing all Admins.
7. Require a reason and idempotency key; do not accept caller-supplied audit actor.
8. Write an audit intent before crossing the Postgres/Auth boundary.

### 4.2 Execution sequence

Because Postgres profile updates and Supabase Auth Admin API updates do not share one transaction, use an idempotent server-side orchestrator with explicit states:

1. Create a role-transition operation record with actor, target, requested role/active state, reason, payload hash, idempotency key and state `pending`.
2. Apply the canonical `v67_profiles` role/active change in a database transaction with row lock and last-Admin serialization. From this point onward, all canonical endpoints authorize the new state and deny the old privilege.
3. Update Auth app_metadata as non-authoritative descriptive/session metadata. Do not roll back the canonical security downgrade merely because metadata synchronization fails.
4. Request global sign-out for the target. Treat sign-out failure as a retryable incomplete step, not as permission to restore old privileges.
5. Read back profile state, Auth metadata and operation state. Record completion or a retry-required state. Never report full success until required postconditions are verified.
6. A retry with the same actor/idempotency key/payload resumes the existing operation; a changed payload with the same key is rejected.

### 4.3 Failure policy

| Failure point | Required result |
|---|---|
| Before canonical profile commit | No role change; operation may be retried |
| Canonical profile commit succeeds, Auth metadata fails | New canonical role remains effective; mark metadata sync pending |
| Metadata sync succeeds, sign-out fails | New role remains effective; mark session revocation pending; retry |
| Read-back cannot verify postconditions | Return pending/uncertain status; never claim success |
| Same key + same payload | Return/reconcile original operation |
| Same key + different payload | Reject idempotency conflict |

The UI must distinguish `completed`, `pending_metadata_sync`, `pending_session_revocation`, and `failed_before_commit`. A pending state must not be rendered as a completed role change.

## 5. Legacy endpoint containment

Before enabling new role-transition behavior:

1. Confirm no external clients, scripts, old app versions or scheduled tasks call `admin-users` or `staff-admin`.
2. Preserve their deployed source and capture current version/hash for rollback evidence.
3. Either:
   - retire the endpoints after confirming they are unused, or
   - patch them to verify the caller token, load the active `v67_profiles` row, require canonical Admin and ignore app_metadata role/active claims.
4. Remove or disable legacy delete-user behavior unless a separately approved, audited account-deletion workflow exists.
5. Test direct HTTP calls to the legacy endpoints using active Admin, downgraded Admin, Registrar, Member, inactive Admin, expired token and missing token.
6. Only after verified containment may role-transition UI be enabled.

Do not assume an endpoint is safe merely because the current `index.html` does not call it.

## 6. Required data model (proposal only)

A dedicated transition ledger is recommended:

`staff_role_transition_operations`
- `id` UUID primary key
- `actor_user_id` UUID not null
- `target_user_id` UUID not null
- `idempotency_key` text not null
- `payload_hash` text not null
- `previous_role`, `requested_role`
- `previous_active`, `requested_active`
- `reason` text not null
- `state` constrained enum/text
- `profile_committed_at`, `metadata_synced_at`, `session_revocation_requested_at`, `completed_at`
- safe error code and retry count; never store access tokens or passwords

Required unique key: `(actor_user_id, idempotency_key)`.
Required database constraints: valid state transitions, non-empty reason, target distinct from actor unless break-glass policy is approved.

A dedicated database command should own the profile update, last-Admin lock/check, and audit event in one Postgres transaction. A server-side Edge Function orchestrator should own Auth metadata synchronization and global sign-out. The ledger links both phases. Do not attempt to call Auth Admin APIs from a SECURITY DEFINER SQL function.

No table, RPC, trigger, Edge Function or policy is created by this proposal.

## 7. Negative and concurrency test matrix

Before Production rollout, test at minimum:

- Missing/invalid/expired JWT: deny.
- Client-supplied Admin role or actor UUID spoofing: ignored; deny if actual profile lacks permission.
- Active Admin: allow only approved Admin operations.
- Admin downgraded to Registrar: subsequent call to every endpoint denies Admin-only action even with old JWT.
- Active Registrar/Member with stale app_metadata Admin claim: deny Admin-only action.
- Inactive Admin with otherwise valid JWT: deny.
- Profile missing or duplicated: deny.
- Metadata sync failure after profile commit: canonical new role still enforced; retry is idempotent.
- Global sign-out failure: canonical new role still enforced; pending state surfaced.
- Two concurrent demotions/deactivations of the last two Admins: at least one transaction rejected; at least one active Admin remains.
- Same idempotency key and same payload: one operation.
- Same idempotency key and different payload: conflict.
- Legacy endpoints direct-call tests for all roles and stale-claim scenarios.
- Audit record captures verified actor, target, before/after values, reason and operation ID without secrets.

Use a disposable PostgreSQL/Auth test environment for database concurrency and a test Auth project for real session invalidation. Static tests alone are insufficient.

## 8. Rollout gates

**Gate A — Inventory:** confirm all deployed callers and preserve deployed source hashes.
**Gate B — Containment:** patch or retire legacy endpoints; direct-call tests pass.
**Gate C — Database command:** migration/RPC review, last-Admin concurrency tests, audit and idempotency tests pass in disposable environment.
**Gate D — Auth orchestrator:** verify metadata sync, global sign-out, retry and partial-failure behavior in a test Supabase project.
**Gate E — UI:** show pending/completed states accurately; do not grant capabilities to unapproved roles.
**Gate F — Production:** separate explicit approval for migration, Edge Function deployment, Auth behavior change and UI release. Back up relevant metadata and define rollback before any write.

## 9. Explicit non-actions

This is a design proposal only. No Production SQL, migration, RLS, Auth, app_metadata, session, Edge Function, secret, user or business-data changes were made. No GitHub PR was opened, so no Vercel Preview was triggered. No Merge or Deploy occurred.
