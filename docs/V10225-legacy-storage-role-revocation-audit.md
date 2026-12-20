# V102.25 — Legacy Storage role downgrade and session-revocation audit

Status: repository audit plus read-only inspection of the currently deployed `v67-user-admin` Edge Function source (version 9). No Auth metadata, profile, session, RLS, Storage policy, secret, Production data, Preview, or deployment was changed.

## 1. Scope and evidence

Reviewed:
- `supabase/migrations/20261128042701_shared_auth_role_based_kv.sql`
- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261129150514_v67_seed_funds_profiles_and_indexes.sql`
- `supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql`
- `supabase/functions/v70-sync/index.ts`
- `index.html` account-management caller (`v67-user-admin`)
- Deployed Supabase Edge Function `v67-user-admin`, version 9, retrieved read-only from project source.

The deployed function source is not checked into this repository branch. GitHub CI therefore cannot execute a source-contract test against that deployed artifact; the live-source observations below must be rechecked whenever the deployed function version changes.

## 2. Role authorities and legacy Storage

- `public.app_role()` reads `auth.jwt() -> 'app_metadata' ->> 'app_role'`.
- The `docs` Storage policies authorize by `public.app_role()`, so they use the role claim carried by the presented JWT.
- `private.v67_profile_role()` resolves the active `v67_profiles` row for `auth.uid()`; normalized V67 RLS uses the current database profile.
- The auth-user-created trigger copies `raw_app_meta_data.app_role` only when a new `auth.users` row is inserted, then uses `ON CONFLICT DO NOTHING`. It is not a continuing role synchronizer.
- The seed migration also imports role values from Auth metadata into profiles when that migration runs. It is a migration-time seed/upsert, not a runtime synchronization mechanism.
- V70 Sync verifies the bearer token with Auth `getUser(token)`, then loads the actor's current profile and checks `is_active=true`. It does not reconcile Auth `app_metadata`.

## 3. Deployed v67-user-admin version 9 findings

The deployed account-management Edge Function authenticates the caller with `admin.auth.getUser(token)`, then requires the caller's current active profile to be Admin.

For an account update:
1. It reads the target `v67_profiles` row.
2. It updates `v67_profiles` fields such as `app_role`, `is_active`, `tambon_id`, and `permission_overrides`.
3. It calls `admin.auth.admin.updateUserById(userId, { ban_duration: ... })`.
4. It calls global `signOut` only when the updated profile is inactive, or when a password is changed.
5. The inspected role-update branch does **not** write `app_metadata.app_role`.
6. A role-only downgrade while the account remains active does **not** call global `signOut`.

Consequences:
- V67 RLS and V70 Sync see the new database profile role on their next request.
- The legacy Storage policy continues to read the old `app_metadata.app_role` claim. Because the account-update branch does not change that metadata, a later fresh login may still receive the old role claim; this is not merely a short-lived old-token issue.
- A role-only downgrade does not request global sign-out in the inspected function.
- Deactivation does request global sign-out and applies a long ban, but the exact residual validity window of already-issued access tokens must be verified against the deployed Auth configuration in a disposable environment. This audit does not claim immediate invalidation of every already-issued JWT.

This is a verified source-level inconsistency and a legacy authorization exposure. It is not evidence that a specific user accessed a file or that the Production object was read.

## 4. Other deployed legacy account-admin endpoints

The read-only Edge Function inventory also found two older active functions:

| Function | Version | JWT gateway setting | Role source and mutation behavior |
|---|---:|---|---|
| `staff-admin` | 3 | `verify_jwt=true` | Authorizes from Auth `app_metadata`; creates/updates Auth metadata role and active flags; does not update `v67_profiles`. |
| `admin-users` | 5 | `verify_jwt=false` | Performs its own `getUser(token)` validation and authorizes from Auth `app_metadata`; creates/updates Auth metadata and globally signs out on role/permission/active changes; does not update `v67_profiles`. |

The current `index.html` account-management caller invokes `v67-user-admin`; no current caller reference to `staff-admin` or `admin-users` was found in that file. Both older functions nevertheless remain deployed and ACTIVE, so an older client or direct function caller could still reach them.

These endpoints create the reverse mismatch risk: they can change Auth `app_metadata` without changing the authoritative V67 profile. The `admin-users` function requests global sign-out for role changes, but that does not synchronize the profile. The `staff-admin` function does not request global sign-out in its role update branch. Their current use by external/older clients was not established.

## 5. Required safe boundary

For the new normalized payment-proof endpoint:
- Authenticate each request with Auth `getUser(token)`.
- Resolve the actor only from that verified Auth user.
- Query the current `v67_profiles` row on every command and require `is_active=true`.
- Authorize from the current database `app_role`, `permission_overrides`, and verified payment/fund/tambon relationships.
- Never authorize from JWT `app_metadata.app_role` or `public.app_role()`.
- Recheck the current profile before finalize, replace, restore, and signed-read URL issuance.
- Do not use the legacy `docs` bucket for normalized proof bytes; do not rely on its existing role-only policy for proof authorization.

## 6. Remediation options — not approved

A separate change proposal must choose and test a single authoritative role-management strategy across all still-deployed account-admin endpoints. Candidates:
- Retire or hard-disable legacy Auth-metadata-only admin endpoints after verifying no external callers depend on them.
- Update Auth `app_metadata.app_role` in the same controlled account-management operation as the profile role change, with rollback/error handling and audit.
- Revoke sessions on role changes, while recognizing that global sign-out alone may not prove immediate invalidation of all already-issued access tokens.
- Replace legacy Storage role-only authorization with a current-profile-aware policy or a trusted server-mediated access path, after compatibility tests for existing legacy documents and the single unmapped object.

Do not implement these as part of this documentation audit. Any Production Auth/Storage/RLS change requires explicit approval and a tested rollback plan.

## 7. Required disposable-environment tests

Use synthetic users and objects only:
- Admin JWT claim + downgraded active database profile: normalized proof endpoint denies according to the current profile.
- Old JWT and newly issued JWT after a role-only downgrade: inspect the actual claim and legacy Storage result.
- Profile deactivation: test refresh-token/session revocation and already-issued access-token behavior separately.
- Role metadata update failure: ensure profile and Auth metadata cannot silently diverge without an actionable error/audit.
- Invoke legacy `staff-admin` and `admin-users` with synthetic identities and verify their mismatch behavior; verify they are no longer reachable if formally retired.
- Re-enable account: verify the expected Auth metadata and profile role are aligned before restoring access.
- Legacy `docs` bucket behavior remains separately tested; it must not be mistaken for normalized proof authorization.

## 8. Release decision

**NO-GO for Production payment-proof rollout and legacy Storage policy changes.** The account-management source confirms that role-only profile updates do not synchronize `app_metadata.app_role` or globally sign out the target. Implement the new proof endpoint against the current active database profile. Keep legacy remediation separate until its compatibility and token-revocation behavior pass disposable Supabase tests.

No Production SQL, Auth metadata, session, Storage, RLS, Edge Function, secret, object, Preview, or deployment was changed.
