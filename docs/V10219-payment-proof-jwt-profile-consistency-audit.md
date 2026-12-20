# V102.19 — JWT Role and Database Profile Consistency Audit

## Status

Read-only repository source audit and implementation gate. No Auth user metadata, JWT settings, profiles, RLS, Storage, secrets, Edge Functions, Production data, Preview, or deployment were changed.

## Verified sources

- supabase/migrations/20261128042701_shared_auth_role_based_kv.sql
- supabase/migrations/20261129150434_v67_core_schema_and_rls.sql
- supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql
- supabase/functions/v70-sync/index.ts

## Two independent role sources currently exist

### Database profile role

- The normalized RLS helpers private.v67_profile_role() and private.v67_has_permission() resolve the active profile from public.v67_profiles using auth.uid() and is_active=true.
- The profile table has app_role, is_active, tambon_id, member_id, and permission_overrides. Its RLS permits a user to read their own profile and Admin to manage profiles.
- The new-user trigger copies raw_app_meta_data.app_role into v67_profiles only when an auth.users row is first inserted. It defaults invalid or missing roles to member and uses ON CONFLICT DO NOTHING. This trigger does not synchronize later role changes.

### JWT app_metadata role

- The legacy public.app_role() helper reads app_role from auth.jwt()->app_metadata.
- Legacy KV and docs Storage policies call public.app_role(), so their authorization decision is based on the role claim in the presented JWT, not by looking up the current v67_profiles row.
- The private V67 RLS helper and the legacy Storage helper therefore have different role sources and can disagree when Auth metadata and v67_profiles differ, or when an older access token carries a prior app_metadata value.

## V70 Sync is stronger but does not repair the legacy Storage boundary

- V70 Sync validates the bearer token with admin.auth.getUser(token), then queries v67_profiles by the verified actor UUID and checks is_active=true.
- This makes V70's profile role/scope source the current database profile for the request. It does not rely on a client-supplied app_role.
- V70 does not update or reconcile raw_app_meta_data, existing JWT claims, or public.app_role(). Its fresh profile check does not make legacy Storage policies profile-aware.
- V70 payment writes continue through the user-scoped client and database RLS; the payment-proof endpoint does not yet exist.

## Security impact

1. A role changed in v67_profiles can take effect in V67 RLS and V70 Sync while a JWT with old app_metadata continues to authorize legacy KV/Storage policies under its previous role until token renewal/expiry, unless another invalidation mechanism is configured.
2. A role claim updated in Auth metadata without a matching profile update can produce the opposite mismatch: Storage/legacy policies may recognize the new claim while V67 RLS/V70 still use the old profile role.
3. The signup trigger only seeds the profile at user creation; it is not a bidirectional synchronization mechanism.
4. A user with a stale privileged JWT may retain legacy bucket-role access even after the database profile is downgraded or deactivated, subject to the actual JWT expiry and any project-level revocation/session controls. This source audit does not establish the deployed token lifetime or revocation configuration.
5. The current V70 profile check is a useful model for a new payment-proof endpoint, but the endpoint must still enforce proof-specific scope and not call legacy Storage APIs directly from the browser.

## Required design for V102 payment-proof API

- Authenticate every request by validating the bearer token with Supabase Auth; do not trust decoded JWT claims supplied by the browser.
- Resolve the actor UUID from the verified Auth user, then load the current v67_profiles row server-side and require is_active=true.
- Use v67_profiles.app_role, permission_overrides, tambon_id, and the canonical payment/member/fund relationships as the authorization source for payment-proof operations.
- Do not use public.app_role(), JWT app_metadata.app_role, a browser capability flag, or an arbitrary Storage path as the sole authorization decision.
- Do not accept a client-provided actor role, tambon, fund assignment, bucket, or object key.
- Recheck current profile and payment scope for reserve, finalize, read/signed URL, replace, quarantine, restore, and delete operations. Bind each operation to a verified payment-proof association and idempotency record.
- Keep service-role credentials server-only. If a service-role Storage client is used, the endpoint itself must complete the full authorization check before every object operation and signed URL creation.
- Record actor ID, current database role, payment ID, proof ID, scope, action, reason, request ID, and outcome in an append-only audit event.
- Decide and document a consistent Auth metadata synchronization and session-revocation policy for legacy features separately. Do not silently change existing user metadata or invalidate sessions as part of this proof work.

## Test requirements

Source-contract tests should prove the two role sources and the V70 profile lookup. Actual stale-token behavior, Auth metadata mutation, session revocation, Storage RLS, and signed URL behavior require an approved disposable Supabase environment with real JWTs. A local SQL prototype cannot prove those behaviors.

Required runtime cases include:

- active profile role differs from JWT app_metadata role;
- profile downgraded/deactivated while an older JWT remains valid;
- JWT app_metadata updated while profile remains unchanged;
- role claim absent or invalid;
- actor token belongs to a different user than a supplied payment/proof ID;
- profile changes between proof reservation and finalize/read;
- proof read URL is denied after scope removal or account deactivation;
- V70 and proof endpoint reject inactive profiles regardless of JWT role claim.

## Release decision

**Production rollout remains NO-GO.** The role-source mismatch is a verified source-level design gap for legacy Storage/KV authorization, not evidence of a current exploit or unauthorized access. Build the new proof API around verified Auth identity plus the current database profile, and test stale-token/session behavior in an approved disposable environment before any policy change.