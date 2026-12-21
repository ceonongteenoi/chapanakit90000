# V103.24 — Legacy Admin Endpoint Containment Plan

Date: 2026-12-21
Baseline: V103.23 commit `323303b8b080797534fe018da42b20a727eb3389`
Production project: `yskgbuytmmwhpdgdvgzz`

## 1. Objective and security invariant

Contain the two deployed legacy account-administration endpoints, `admin-users` and `staff-admin`, so stale Auth `app_metadata` cannot independently authorize staff administration after a canonical `v67_profiles` role change.

Required invariant for every staff-administration request:

`verified bearer token -> verified Auth user UUID -> exactly one active v67_profiles row -> canonical app_role == admin -> operation-specific validation`

The request body, URL parameters, JWT app_metadata, client state, cached role, or caller-provided user ID must never establish caller authority. Any missing, inactive, ambiguous, unavailable, or non-Admin profile is denied. The target user's ID is a resource identifier only; it is never treated as the actor identity.

## 2. Evidence and current boundary

V103.22's read-only Production snapshot recorded:
- `admin-users` active version 5, `verify_jwt=false`; handler manually verifies the bearer token with Auth `getUser(token)`, then checks Admin/active Auth app_metadata.
- `staff-admin` active version 3, `verify_jwt=true`; handler checks Admin/active Auth app_metadata.
- `v67-user-admin` active version 9; caller authority comes from active `v67_profiles`.
- The current repository frontend caller path uses `v67-user-admin`; no caller references to the two legacy endpoints were found in the audited `index.html`. This does not prove no old app, script, integration, or direct API caller exists.
- The deployed source for `admin-users` and `staff-admin` is not tracked in the repository. The current repository cannot safely patch these live handlers by editing a different or assumed source file.

These are historical snapshot facts, not a claim that deployment state remains unchanged today. Recheck versions and hashes immediately before any approved rollout.

## 3. Mandatory source-capture gate

Before changing either endpoint:
1. Retrieve the exact currently deployed source and deployment metadata for each function from the authorized Supabase project.
2. Record function name, active version, deployed bundle hash, `verify_jwt`, retrieval time, and the source commit/revision if one can be established.
3. Store the source in a dedicated version-controlled directory, preserving behavior before editing. Exclude all secrets, environment values, tokens, service-role keys, and personal/business records.
4. Compare the captured source with the deployed hash and perform a reviewed diff. If exact source cannot be recovered, stop; do not reconstruct a handler from an old description.
5. Add tests against the captured implementation, not only prose or a guessed replacement.

No source capture or deployed-source change is performed by this planning branch.

## 4. Caller inventory gate

Absence of references in `index.html` is insufficient. Before retirement or behavior change, inventory:
- all deployed frontend versions and cached/static clients;
- scheduled jobs, external scripts, integrations, admin tooling and operator runbooks;
- API gateway / function invocation logs and monitoring for both function names;
- any known direct callers outside the repository.

Use a bounded, owner-approved observation window that covers normal administrative cycles. Record evidence, time window, query method, and known blind spots without collecting member PII or bearer tokens. If reliable invocation telemetry is unavailable, caller absence is unproven and retirement is blocked.

## 5. Containment implementation contract

Preferred end state: retire both legacy endpoints after caller inventory and migration to the canonical `v67-user-admin` path are verified.

If an endpoint must temporarily remain:
- verify the bearer token and derive actor UUID only from Auth `getUser(token)` (or trusted verified JWT `sub`);
- fetch the actor's canonical profile by exact `user_id`;
- require exactly one row, `is_active=true`, and `app_role='admin'`;
- fail closed on profile query errors, no row, duplicates, inactive profile, or any other role;
- never authorize from `app_metadata.app_role`, `app_metadata.app_active`, user metadata, request body role, or client-supplied actor ID;
- preserve endpoint-specific input validation and audit semantics; do not broaden service-role operations;
- ensure all privileged Auth Admin API actions are reachable only after this canonical guard;
- do not add generic fallback paths or allow service-role credentials to become caller authority.

For `admin-users`, specifically review and separately approve its Auth user deletion capability. Prefer removal/retirement unless a distinct audited account-deletion workflow is approved. Do not silently remove or change user-management behavior without confirming legitimate callers and owner intent.

Do not blindly change `verify_jwt`. `admin-users` currently performs handler-level token validation with platform verification disabled; `staff-admin` has platform verification enabled. Preserve the existing contract until exact deployed source, direct-call tests, and any platform-level effects are understood.

## 6. Required direct-call adversarial tests

Run against a disposable Supabase Auth project and deployed test functions, not Production. For both endpoints test:
- missing Authorization header;
- malformed bearer token;
- expired token;
- valid token with no profile;
- profile lookup error / ambiguous duplicate profile;
- inactive Admin profile;
- active Registrar with stale `app_metadata.app_role=admin` and `app_active=true`;
- active Member with stale Admin metadata;
- Admin profile whose metadata is stale/non-Admin (canonical profile must govern);
- active canonical Admin with conflicting client-supplied actor UUID or role;
- previously Admin user downgraded to Registrar while old JWT/session remains valid;
- target user ID spoofing and attempts to elevate another user's role;
- unauthorized attempts to invoke Auth Admin deletion;
- replay/retry behavior for any destructive or state-changing operation;
- audit actor must be the verified caller UUID, not a request field.

Expected: only an active canonical Admin may invoke approved Admin actions. Stale metadata must never restore Admin privileges. Missing/uncertain authorization dependencies deny.

Also test session behavior separately: canonical downgrade must immediately deny on every canonical-authority endpoint even if global sign-out or metadata synchronization is delayed. Verify global sign-out behavior in the disposable project; do not rely on sign-out as the authorization boundary.

## 7. Compatibility and rollback

Before release:
- identify all supported callers and migrate them to the canonical endpoint;
- preserve a reviewed copy of the old deployed source and deployment metadata;
- document request/response compatibility and any removed legacy operation;
- define a rollback that does not re-enable app_metadata-only Admin authorization;
- keep canonical profile authorization in force even during rollback;
- verify endpoint versions, hashes, direct-call tests and audit events after deployment.

Rollback must never restore the stale-claim authorization path. If safe rollback cannot preserve that invariant, do not deploy.

## 8. Release gates and owner approvals

| Gate | Evidence required | Status |
|---|---|---|
| A — Exact source | Current deployed source captured, hashed, reviewed and stored without secrets | Not started |
| B — Caller inventory | External/legacy callers and observation window documented | Not started |
| C — Implementation | Both handlers patched or safely retired from exact source | Not started |
| D — Adversarial tests | Disposable Auth project direct-call tests pass | Not started |
| E — Compatibility | Supported callers migrated; deletion behavior explicitly decided | Not started |
| F — Production rollout | Separate explicit approval for each Edge Function deployment and any Auth setting change | Not approved |

This branch completes only the containment plan and static contract. It does not satisfy gates A–F.

## 9. Explicit non-actions

No live Supabase reads or writes were performed for this branch. No Production SQL, migration, RLS, Auth, app_metadata, session, Edge Function, secret, user, or business-data changes were made. No deployed source was captured or altered. No PR was opened, so no Vercel Preview was triggered. No Merge or Deploy occurred.
