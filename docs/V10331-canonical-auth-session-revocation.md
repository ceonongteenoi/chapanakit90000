# V103.31 — Canonical Authorization, Auth Metadata Reconciliation, and Session Revocation Design

Status: design + executable contract model only. No Production rollout is authorized.

## 1. Verified baseline (read-only, 2026-12-21)

- Production `v67_profiles` has no profile revision/version column. Any future compare-and-swap revision requires an explicit, reviewed migration.
- Production `v67-user-admin` v9 writes `v67_profiles` through a service-role client. It updates Auth ban state and app_metadata separately, and its current sign-out calls are best-effort and errors are swallowed.
- Production `admin-users` v5 and `staff-admin` v3 remain ACTIVE and authorize from Auth `app_metadata`; GitHub retirement stubs do not retire deployed Supabase functions.
- The canonical profile downgrade/deactivation must be the immediate authorization boundary. Auth metadata synchronization and session cleanup are follow-up operations only.
- Supabase documents that global sign-out revokes refresh tokens, but an already-issued access JWT remains valid until its `exp`. Supabase's server-side sign-out reference describes passing a target user's JWT to the sign-out API; do not assume a user ID alone can revoke all sessions.
- Supabase access JWTs contain `session_id`, correlatable to `auth.sessions`. Supabase documents checking that session row for high-sensitivity actions when stronger post-sign-out guarantees are required.

## 2. Non-negotiable authorization rule

Every privileged server endpoint and relevant RLS authorization path must decide from the current canonical `v67_profiles` state, not a role claim copied into an old JWT or Auth metadata.

Decision sequence:
1. Verify the bearer token and obtain its authenticated subject.
2. Load exactly one current `v67_profiles` row for that subject.
3. Require `is_active = true`.
4. Check the current role and explicit capability/permission override for the requested action.
5. Enforce fund assignment, tambon scope, and business constraints.
6. Deny on missing, duplicate, inactive, ambiguous, unavailable, or inconsistent canonical state.

A token whose `app_metadata.app_role` still says `admin` must be denied as soon as its canonical profile is Registrar, Member, or inactive. Metadata synchronization is not the authorization gate.

## 3. Profile revision and atomic outbox

The live table has no revision column. Do not use `updated_at` as a security-grade monotonic version.

A future reviewed migration should introduce a monotonic `profile_revision` (or equivalent version) and a durable outbox/operation record. The exact column, trigger behavior, constraints, RLS, grants, and migration ordering must first be reconciled against the live schema.

One database transaction must:
- derive the actor only from `auth.uid()`;
- authorize the active canonical Admin and explicit capability;
- acquire the shared roster lock and deterministic row locks;
- enforce the last-active-Admin invariant for demotion, deactivation, and deletion;
- update the canonical profile and increment its revision;
- write the idempotency operation result and audit event;
- insert an Auth-reconciliation outbox event;
- roll back all of the above if any audit/outbox write fails.

Do not make Auth network calls while holding the roster transaction lock.

Outbox fields should include operation/idempotency key, target Auth user ID, observed profile revision, status, attempts, next retry time, timestamps, and sanitized error code. Never store access/refresh tokens or secrets in the outbox.

## 4. Safe asynchronous Auth reconciliation

The worker must treat an outbox event as a wake-up signal, not as authoritative desired state:
1. Claim/lease work with bounded retry and per-user serialization.
2. Re-read the latest canonical profile and revision immediately before synchronization.
3. Build the desired server-owned `app_metadata` from the current canonical profile, not stale event payload.
4. Call Auth Admin `updateUserById` only for metadata mirroring; never use `user_metadata` for authorization.
5. Re-read canonical revision after the Auth call. If it changed during the external call, schedule/re-run reconciliation from the newest state. A stale metadata mirror is tolerable only because no authorization path trusts it.
6. Mark the event synced only when the current desired revision is reflected. Use bounded exponential backoff, dead-letter/alert state, and sanitized errors for persistent failure.

A database lease cannot provide a true fencing token to the external Auth API. Therefore do not claim that it makes cross-system ordering perfectly atomic. The design must tolerate stale metadata writes and converge by re-reading the latest canonical revision and reconciling again. Authorization remains safe throughout.

## 5. Session revocation: truthful capability boundary

- Global sign-out revokes refresh tokens, but an already-issued access JWT can remain cryptographically valid until expiry.
- The documented server-side API requires a target user's JWT for server-side global revocation. A user ID alone is not a substitute. Do not call `signOut(userId, 'global')` and assume it is valid.
- Do not store target-user JWTs or refresh tokens in a database outbox, logs, or service-role metadata.
- If a valid target-user JWT is available through a separately approved, short-lived and secure flow, attempt global sign-out and record the actual result. Do not silently swallow errors.
- If no target-user JWT is available, record `awaiting_target_jwt` / `revocation_unavailable`; do not claim all sessions were revoked. Canonical profile checks still deny privileged operations immediately.
- For high-sensitivity endpoints that require rejection of a revoked-but-unexpired JWT, validate the JWT `session_id` against the existence of its row in `auth.sessions` through a narrowly scoped trusted server path. Never expose `auth.sessions` to clients or grant broad schema access. Do not mutate Supabase-managed Auth tables directly.
- Apply the session-row lookup only where the security requirement justifies the latency and Auth database dependency; fail closed for the protected action if the check cannot be completed.
- Promotion should not globally sign out all sessions by default. The client may refresh its session to receive updated metadata; authorization still reads the canonical profile.

## 6. Required endpoint containment

Before release, directly test every deployed privileged endpoint, including:
- `v67-user-admin`
- `admin-users`
- `staff-admin`
- every other Edge Function/RPC/RLS policy that accepts a staff JWT or reads staff role metadata.

For each endpoint, test Admin, downgraded Admin with stale Admin JWT, Registrar, Member, inactive profile, missing profile, malformed/expired token, and missing capability. Legacy endpoints must either be retired in Supabase Production or patched to enforce the same canonical profile gate. A GitHub 410 stub is not proof that a deployed Edge Function is retired.

## 7. Executable contract-model test matrix

The Node test suite models the required state transitions; it is not a Supabase Auth emulator and does not prove live endpoint, RLS, PostgREST, or Auth API behavior.

- stale Admin JWT + canonical Registrar profile => denied;
- stale Admin JWT + inactive profile => denied;
- metadata worker reads current profile rather than stale event payload;
- profile revision changes during sync => reconciliation is required;
- missing target JWT => no global-sign-out success claim;
- global sign-out success does not imply existing access JWT is immediately invalid;
- sensitive endpoint requires a live `session_id` row;
- outbox/audit failure means canonical transition transaction must roll back;
- last active Admin demotion/deactivation/deletion is denied under the shared roster lock.

## 8. Release gates

No Production SQL, grants, RLS, Auth users/sessions, Edge Functions, secrets, or UI changes until:
- all live profile writers and all deployed endpoint callers are inventoried;
- the exact live schema, trigger, grants, policies, exposed schemas, and Auth session access pattern are verified;
- a migration adds revision/outbox only after review and disposable integration tests;
- the replacement endpoint preserves caller identity for `auth.uid()` and uses service_role only for Auth Admin calls;
- legacy deployed endpoints are contained and direct HTTP negative tests pass;
- Auth metadata outage, retry, stale-event, and session-revocation-unavailable states are observable;
- the user explicitly approves the exact Production migration and Edge Function deployment.

## 9. Non-actions

This artifact does not apply SQL, create or alter Production tables, change grants/RLS/triggers, change Auth metadata/users/sessions, deploy Edge Functions, edit member data, create a pull request, trigger Vercel Preview, merge, or deploy.
