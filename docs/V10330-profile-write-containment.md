# V103.30 — v67_profiles Write-Path Containment Design

Status: design and source-contract only. No Production rollout is authorized by this artifact.

## 1. Verified Production facts (read-only, 2026-12-21)

- `public.v67_profiles` has RLS enabled and primary key `user_id`; there is no row-version column and no role-transition operation ledger.
- Authenticated has table-level SELECT, INSERT, UPDATE, DELETE grants. RLS currently allows Admin INSERT, UPDATE, DELETE; SELECT is self or Admin/Executive.
- `service_role` has direct DML grants and BYPASSRLS.
- `private.v67_handle_new_user()` is SECURITY DEFINER with an empty search_path. The `auth.users` AFTER INSERT trigger `v67_on_auth_user_created` invokes it. It inserts a profile with app_role derived from raw_app_meta_data (allowlisted; otherwise member), display_name from raw_user_meta_data, and ON CONFLICT DO NOTHING.
- Existing triggers on v67_profiles only touch updated_at and write row audit; they do not serialize role transitions.
- The live v67-user-admin v9 uses a service-role client for profile writes. Its caller JWT identity must not be discarded when moving the profile mutation to a database command.
- Production Data API exposed-schema configuration was not established by the read-only catalog audit. Therefore PostgREST reachability of direct DML is a potential path, not a confirmed exploit.
- GitHub source-only migrations and deployed Production catalog are not interchangeable. Verify migration replay order and deployed function/trigger definitions before designing a migration.

## 2. Containment target

All changes to staff identity, role, active state, permission overrides, and staff-to-member linkage must pass through a narrow, auditable command. Do not simply revoke grants before every writer and provisioning path has been mapped and tested.

### Authenticated table access

Preferred target:
- Retain only the SELECT access actually required by current UI and RLS.
- Remove authenticated direct INSERT/UPDATE/DELETE only after every legitimate profile mutation has been moved to approved commands.
- Keep row policies as defense in depth; ACL revocation and RLS solve different layers.
- Test direct table DML as Admin, Executive, Registrar, Collector, Auditor, and Member. Each direct write must fail at the privilege boundary, not merely update zero rows.

### Service-role access

- Replace v67-user-admin v9's service-role profile DML with a caller-identity-preserving command. The command must see the end-user JWT so auth.uid() identifies the real actor.
- Use service_role only for Auth Admin operations that require it; do not let a service-role JWT impersonate the acting staff member.
- Revoke service_role direct profile DML only after every service-role writer and operational dependency is inventoried, migrated, and tested. BYPASSRLS does not bypass table ACLs, but the role is highly privileged and must be reviewed separately.

### Signup provisioning exception

- Preserve the auth.users AFTER INSERT provisioning behavior.
- The current SECURITY DEFINER trigger function is owned by the database owner and runs with its owner's privileges; it can remain a narrowly scoped server-owned insert path after authenticated/service_role table grants are tightened, subject to exact owner/ACL verification in a disposable Supabase-compatible environment.
- Do not grant authenticated or service_role broad INSERT merely to keep signup working.
- Verify default-member provisioning, allowlisted server-supplied role provisioning, invalid role fallback, duplicate trigger replay, and failure rollback. User-editable raw_user_meta_data must never determine authorization role.

## 3. Atomic command contract

A future private-schema command must:
1. Derive actor only from auth.uid(); reject NULL identity.
2. Read the actor's active canonical v67_profiles row and verify explicit capability.
3. Resolve exactly one target row; validate allowed fields and expected current state/version (a version column or equivalent compare-and-swap guard must be introduced only after migration design).
4. Acquire the same global roster advisory lock used by every staff role/active-state writer; lock actor and target rows deterministically.
5. Enforce at least one active Admin after any demotion/deactivation/deletion; serialize competing changes.
6. Write profile mutation, idempotency operation record, and audit event in one transaction. Any audit failure rolls back the profile change.
7. Reject replay with a different actor or payload; return the original result for an exact idempotent replay.
8. Use SECURITY DEFINER only where necessary, pin an empty/explicit safe search_path, fully qualify objects, revoke PUBLIC/anon EXECUTE, and grant EXECUTE only to the intended authenticated role. Verify owner, ACL, and all function dependencies.
9. Never accept actor_id, actor_role, capability, Admin count, audit actor, or caller-selected authorization scope as trusted arguments.

Post-commit Auth app_metadata synchronization and global sign-out are cross-system operations, not part of the Postgres transaction. Keep canonical profile state authoritative; represent sync pending/failed explicitly and retry safely. Stale JWT claims must not authorize a revoked role.

## 4. Required writer inventory before implementation

- v67-user-admin v9 and any replacement version.
- admin-users v5 and staff-admin v3 (legacy Auth app_metadata endpoints; separate containment work).
- auth.users provisioning trigger and its function owner.
- Every public/private SQL function, trigger, view, RPC, direct frontend/PostgREST call, server job, and external client that reads or writes v67_profiles.
- Data API exposed schemas and extra search path from project settings.
- All service-role clients and any background jobs.
- Auth user creation/invitation and account recovery flows.

A catalog function scan alone cannot prove there are no REST clients or dynamic SQL writers.

## 5. Disposable integration test matrix

Use synthetic users and a disposable PostgreSQL 17 fixture only; never point these tests at Production. The fixture is a model of the observed grant/trigger shape, not proof of full Supabase Auth, PostgREST, RLS, or Production parity.

- Admin direct INSERT/UPDATE/DELETE denied after ACL change.
- Executive, Registrar, Collector, Auditor, Member direct INSERT/UPDATE/DELETE denied.
- Intended profile SELECT still works with existing row visibility.
- Approved atomic command succeeds for active authorized Admin and records actor from auth.uid().
- Non-Admin, inactive Admin, missing JWT, spoofed actor, unknown capability, ambiguous target, invalid fields, and stale version are rejected.
- Last active Admin demotion, deactivation, and deletion rejected.
- Two concurrent Admin self-demotions run in separate PostgreSQL sessions against a fresh disposable database; the shared advisory lock serializes them, the first commits, the second is rejected with `last_active_admin`, and exactly one active Admin remains.
- Idempotent exact replay returns original result; changed actor/payload is rejected.
- Injected audit failure rolls back profile mutation and operation ledger.
- Auth user creation still provisions one member profile; duplicate provisioning is harmless; invalid app_metadata role falls back to member.
- Authenticated/service_role direct table DML is denied after intended writer migration; the SECURITY DEFINER provisioning trigger still succeeds.
- Auth metadata sync failure is retryable and does not falsely report the cross-system workflow as complete.
- Stale Admin JWT fails immediately at server authorization after canonical profile downgrade.

## 6. Release gates

No Production migration, grant/policy change, Edge Function deployment, Auth metadata/session change, or UI enablement until:
- Data API exposure and all writer paths are inventoried.
- Disposable integration tests reproduce live table shape, grants, RLS, trigger owner, and auth.uid() semantics.
- A replacement Edge Function preserves the caller JWT for the atomic RPC and uses service_role only for Auth Admin operations.
- Existing signup, member profile reads, and all dependent UI flows pass regression tests.
- Legacy endpoint containment is separately verified by direct HTTP tests.
- Security review confirms function owner, search_path, grants, RLS, and service_role ACL.
- User explicitly approves the exact Production migration/deployment.

## 7. Non-actions

This V103.30 artifact is a design and source-contract checkpoint only. It does not apply SQL, alter grants or policies, create a migration, change Auth users/sessions, deploy Edge Functions, edit Production data, create a PR, trigger Vercel Preview, merge, or deploy.
