# V103.29 — Production v67_profiles Write-Authority Audit

Audit date: 2026-12-21
Project: yskgbuytmmwhpdgdvgzz
Repository baseline: main at 01fd815c7613bf3b81c7304e3f76ac07b509419c
Method: read-only Supabase catalog queries, live Edge Function inventory/source retrieval, and repository inspection.

## Executive result

NO-GO for implementing or enabling a canonical atomic staff-role transition until every direct profile-write path is contained. The live v67_profiles table grants authenticated INSERT, UPDATE, and DELETE, with RLS policies that authorize Admin actors. That means a database client operating with an authenticated Admin session can potentially write profile role/active fields directly through any exposed table API path, bypassing the future atomic command. Data API exposure for the public schema must be rechecked before asserting a reachable PostgREST route, but the database grants and policies are confirmed live.

The live v67-user-admin v9 Edge Function is another profile writer: it uses a service-role client, performs the Admin count and profile update in separate requests, and writes audit separately. Service role bypasses RLS, so table RLS alone cannot constrain this writer.

## 1. Live v67_profiles schema

Read-only catalog result:
- RLS enabled.
- Primary key: user_id.
- Unique constraint/index: member_id.
- Foreign keys: user_id -> auth.users(id) ON DELETE CASCADE; member_id -> v67_members(id) ON DELETE SET NULL; tambon_id -> v67_tambons(id).
- Columns: user_id, display_name, app_role, tambon_id, member_id, permission_overrides, is_active, created_at, updated_at.
- No version/row-version column exists.
- No staff-role transition operation/ledger table exists in public/private.
- app_role check allows admin, executive, treasurer, registrar, collector, auditor, member.

## 2. Live grants and RLS policies

Table grants returned by information_schema.role_table_grants:
- authenticated: SELECT, INSERT, UPDATE, DELETE.
- service_role: SELECT, INSERT, UPDATE, DELETE, plus REFERENCES and TRIGGER.
- No anon table grants appeared in this result.

Current RLS policies:
- SELECT: own profile, or Admin/Executive.
- INSERT: Admin.
- UPDATE: Admin in USING and Admin in WITH CHECK.
- DELETE: Admin.

Implications:
1. RLS authorizes an Admin role to INSERT a profile row, UPDATE an existing profile row, or DELETE a profile row. The policy does not require the caller to invoke a dedicated atomic role-transition RPC.
2. The table-level grants permit those operations for authenticated; RLS is the row/actor filter, not a restriction to one RPC.
3. If public schema Data API exposure includes this table, a signed-in Admin may have a direct PostgREST DML path. The exact current Data API exposed-schema setting was not resolved in this audit and must be checked before making an endpoint-reachability claim.
4. service_role has direct DML privileges and bypasses RLS. Edge Functions using it must be explicitly included in the writer inventory and must route role changes through the atomic command rather than direct table writes.

## 3. Live triggers and database-side writers

Triggers on public.v67_profiles:
- BEFORE UPDATE: private.v67_touch_updated_at().
- AFTER INSERT/UPDATE/DELETE: private.v67_audit_row().

Neither trigger shown in the catalog is a role-transition serialization/authorization guard. The audit trigger records the row change but does not make the change conditional on a single global last-Admin lock.

Trigger on auth.users:
- AFTER INSERT invokes private.v67_handle_new_user(), which is the only direct v67_profiles DML writer found by the catalog function-source scan in public/private schemas. It is a SECURITY DEFINER function owned by postgres with empty search_path. It is an account-provisioning path, not the staff-role transition command. Its behavior must be preserved or explicitly redesigned if profile DML grants are tightened.

The function-source scan cannot see application-side REST calls or dynamic SQL assembled outside these database function bodies.

## 4. Live application-side writer inventory

| Writer | Authority / path | Finding |
|---|---|---|
| v67-user-admin v9 | Active Production Edge Function; service-role client | Reads active Admin profile; writes v67_profiles through service-role PostgREST; Admin count and target update are separate requests; Auth ban/sign-out and audit are separate operations |
| admin-users v5 | Active Production Edge Function | Auth app_metadata-only Admin authorization; Auth Admin user writes; does not write v67_profiles |
| staff-admin v3 | Active Production Edge Function | Auth app_metadata-only Admin authorization; Auth Admin user writes; does not write v67_profiles |
| private.v67_handle_new_user | Auth users AFTER INSERT trigger | Database-side profile provisioning writer |
| authenticated Admin direct DML | Table grants + RLS policies | Potential direct INSERT/UPDATE/DELETE bypass if table is exposed through Data API; exposure must be confirmed |

Live Edge Function inventory read-back matched the 2026-12-21 source snapshot:
- admin-users v5 ACTIVE, verify_jwt=false, SHA-256 2ab5402d2893088999950452a5f53c6c5549d61020a34588f7de3bae7bc96858.
- staff-admin v3 ACTIVE, verify_jwt=true, SHA-256 c3df21511d9f633710c378110ee0426f9efed7e79bae7e95993145643320be2a.
- v67-user-admin v9 ACTIVE, verify_jwt=true, SHA-256 d09a971d4e81ed6d8dd2c20e725cb1453a000095384e1e948dc81d19d6f31517.

## 5. Why V103.27 is not yet production-parity

V103.27 proves a synthetic command can serialize transitions in a disposable PostgreSQL schema. It does not:
- reproduce the live v67_profiles table grants or Admin RLS INSERT/UPDATE/DELETE policies;
- revoke or constrain authenticated direct DML;
- constrain service_role direct DML;
- include the real v67-user-admin v9 Edge Function;
- reproduce the live auth.users provisioning trigger;
- provide a version column or production operation ledger;
- prove the current Data API exposed-schema configuration.

Therefore, passing V103.27 is necessary test evidence but not a production release gate.

## 6. Required architecture before implementation

1. Decide whether v67_profiles should be directly writable by authenticated at all. Preferred direction: revoke authenticated INSERT/UPDATE/DELETE and expose narrowly scoped, verified commands; preserve safe self-read/admin read as intended.
2. Do not rely on RLS alone to serialize Admin count and role updates. The role-transition command must own the canonical profile mutation, operation record, and audit in one transaction under one shared lock.
3. Replace v67-user-admin's direct service-role profile mutation with a caller-identity-preserving atomic command. Do not send a service-role request that loses auth.uid() actor identity.
4. Preserve the auth.users provisioning trigger through a narrowly scoped server-owned pathway; test signup/account creation after any grant change.
5. Review service_role ACLs separately. BYPASSRLS does not mean it should keep unrestricted table DML if all role transitions must pass through the atomic command.
6. Inspect all external clients, SQL functions, triggers, and Edge Functions before revoking grants. Use actual Data API exposed-schema settings to decide whether direct PostgREST DML is reachable.
7. Add negative tests for direct authenticated INSERT/UPDATE/DELETE, service-role direct DML, last-Admin deletion/demotion, concurrent transitions, new-user provisioning, audit rollback, and stale sessions.
8. Keep the production transition UI disabled until these gates pass and the user explicitly approves Production rollout.

## 7. Non-actions

This audit executed read-only catalog SELECTs and read-only Edge Function inventory/source retrieval only. No rows were selected from v67_profiles, auth.users, or member/business tables. No SQL DDL/DML, grants, policies, triggers, Auth sessions/users, Edge Functions, secrets, data, Preview, PR, Merge, or Deploy were changed.
