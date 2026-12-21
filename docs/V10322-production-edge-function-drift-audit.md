# V103.22 — Production Edge Function / RPC Deployment Drift Audit

Audit date: 2026-12-21
Project: `yskgbuytmmwhpdgdvgzz` (`chapanakit90000`)
Repository baseline: `main` at `ec0e42fc9a9ee5d370262a652ae5e3d3f69c3096`

## 1. Method and safety boundary

This audit combines read-only Supabase project metadata, deployed Edge Function source, migration history, Security Advisor findings, aggregate-only role metadata counts, PostgreSQL function catalog metadata, and read-only GitHub source inspection.

No member names, ID-card values, credentials, tokens, Auth user IDs, or business-row contents were retrieved. The role reconciliation query returned only counts and role-category totals. No SQL, migration, Edge Function, Auth, RLS, Storage, secret, or business data was changed. No PR, Preview, Merge or Deploy occurred.

## 2. Live Production snapshot

Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.

### 2.1 Active deployed Edge Functions

| Function | Active version | verify_jwt | SHA-256 |
|---|---:|---|---|
| `admin-users` | 5 | false | `2ab5402d2893088999950452a5f53c6c5549d61020a34588f7de3bae7bc96858` |
| `staff-admin` | 3 | true | `c3df21511d9f633710c378110ee0426f9efed7e79bae7e95993145643320be2a` |
| `v67-user-admin` | 9 | true | `d09a971d4e81ed6d8dd2c20e725cb1453a000095384e1e948dc81d19d6f31517` |
| `v70-sync` | 7 | true | `0d40a9a467f5f3fd255fdbd9f847127232642e6019adc4ab8144ff46115e1ac8` |
| `member-portal` | 8 | false | `35c468ed60dbdda2784c1d88ae76b10145c4178bc33bde17067893f4c077ce00` |

The repository currently tracks only `application-read`, `member-portal`, and `v70-sync` under `supabase/functions/`. The deployed `admin-users`, `staff-admin`, and `v67-user-admin` source files are not checked into this branch. Conversely, repository source contains `application-read`, but there is no active deployed `application-read` function in the live function inventory.

This is material source/deployment drift. Repository tests alone cannot certify the live functions.

### 2.2 JWT platform setting

- `admin-users`: `verify_jwt=false`, but its handler manually extracts a Bearer token and calls Auth `getUser(token)` before checking active Admin metadata. Platform JWT verification is disabled, but application-level token verification exists.
- `member-portal`: `verify_jwt=false` is consistent with its public member login and custom member-session-token flow; staff actions still manually validate a staff JWT with Auth `getUser(token)`.
- `staff-admin`, `v67-user-admin`, and `v70-sync`: `verify_jwt=true` and also perform handler-side authentication/authorization.

Do not switch either public/custom-session endpoint to `verify_jwt=true` without redesigning its public login flow. The key concern is handler authorization and legacy endpoint retirement, not the flag in isolation.

## 3. Critical finding — duplicate user-admin endpoints use different identity authorities

The current `index.html` account-management caller uses `v67-user-admin`. Prior source audit V102.25 found no current caller references to `staff-admin` or `admin-users` in that file, but both endpoints remain ACTIVE and can still be called directly by a client that possesses a valid token.

### 3.1 Primary `v67-user-admin` version 9

The deployed source:
- Authenticates the caller and authorizes the caller from active `public.v67_profiles` with `app_role='admin'`.
- Creates and updates staff records through `v67_profiles`, including role, tambon, permission overrides and active state.
- On an active role downgrade (for example Admin to Registrar), it updates the profile role but does not update Auth `app_metadata.app_role`.
- It only globally signs out after disabling the account or changing its password; an active role-only downgrade does not request global sign-out.
- It updates Auth `ban_duration` based on active state, not based on role.

### 3.2 Legacy `admin-users` version 5 and `staff-admin` version 3

Both deployed handlers authorize from Auth `app_metadata.app_role='admin'` and `app_active=true`, not from `v67_profiles`. Both use a service-role client to perform Auth Admin API operations. `admin-users` additionally supports deleting Auth users.

Therefore, an active Admin downgraded through `v67-user-admin` can retain active Admin app_metadata and an existing valid session, while the two legacy endpoints may still accept that caller as Admin. This is a **latent privilege-escalation path** caused by split authorization authorities.

### 3.3 Aggregate-only current-state check

A read-only aggregate comparison across `v67_profiles` and `auth.users.raw_app_meta_data` returned:
- 3 profile-linked accounts.
- 1 role/active metadata mismatch, which is the active Member profile with no Admin metadata.
- 0 active non-Admin profiles whose Auth metadata still says active Admin.
- 0 active Admin profiles whose Auth metadata does not say active Admin.

Thus, the aggregate snapshot did **not** identify a currently active non-Admin account with legacy Admin metadata. However, the role-downgrade path above can create that state in a future operation. The query did not expose account identifiers.

**Priority: Critical design defect / High operational risk.** Do not use app_metadata-only endpoints as an alternate Admin authorization path.

## 4. Member portal — deployed v8 is older than repository source

Production `member-portal` v8:
- Accepts national ID + a staff-issued 6-digit PIN.
- Uses a service-role client for member, payment, credential, session and event operations; these requests bypass ordinary RLS.
- Manually validates staff JWT and checks active profile + Admin/Registrar role.
- Registrar queries are filtered by profile tambon.
- Does not check `permission_overrides` before `search_members` or `set_pin`.
- Uses an in-function failed-attempt counter and lockout; its current source does not call the newer trusted-IP rate-limit RPC/helper in repository source.

Repository `member-portal` source has grown to include username/password credential helpers and trusted-IP rate-limit helpers. Its byte content differs from deployed v8. The corresponding SQL files are under `supabase/source-only-migrations/`, and their versions do not appear in the live applied migration list. This is an intentionally staged rollout gap, not proof that the new member-login feature is live.

**Required boundary:** keep the current national-ID + staff-issued PIN flow as the live behavior until the username/password and rate-limit database changes are reviewed, tested and explicitly approved for rollout. Do not assume the new source-only RPCs exist in Production.

## 5. v70-sync — deployed v7 and generic application writes

Production v7 is not byte-identical to the repository `supabase/functions/v70-sync/index.ts`. The deployed source still contains a generic `application` entity mapping to `v67_applications`, including insert/update of `applicant_data` and status fields.

The handler validates the caller token, uses service_role for the sync ledger and profile lookup, then uses a caller-JWT client for business-table DML. That preserves RLS for the business write, but the ledger reservation, business write and ledger finalization are separate requests/transactions.

Consequences:
- Do not add or broaden the generic application client allowlist.
- Do not treat v70-sync ledger as atomic application lifecycle history/audit.
- Route future application writes through the dedicated atomic application command only after its real Supabase/PostgREST integration tests and release approval.
- Reconcile the exact deployed v7 source with the repository file before claiming GitHub main is the deployed implementation.

## 6. SECURITY DEFINER RPC and live grants

The live catalog query found:
- `public.v67_admin_correct_member_fund_relationship_v2(...)` is owned by `postgres`, SECURITY DEFINER, with empty `search_path`.
- `authenticated` has EXECUTE; `anon` and `service_role` do not.
- The function derives actor from `auth.uid()`, calls the private active-profile role helper, and rejects any actor whose effective profile role is not Admin before processing or returning an idempotent replay.
- The legacy six-argument correction function is owner-only in the live catalog.
- Private schema USAGE is false for `anon`, true for `authenticated`; this helps constrain private helper reachability. PostgREST exposed-schema configuration was not resolved by the read-only settings query, so do not infer that every private function is or is not routable over the Data API solely from schema ACLs.

Supabase Security Advisor currently flags:
1. `authenticated_security_definer_function_executable` for the V2 correction RPC.
2. Leaked Password Protection disabled.
3. Twelve RLS-enabled backup tables with no policies, all under `maintenance_backup`.

The V2 RPC warning is consistent with an authenticated-only public RPC that intentionally checks Admin inside the SECURITY DEFINER body. Do not blindly revoke authenticated EXECUTE: that may break the intended Admin correction UI. Keep the warning documented and require negative JWT tests for Member, Registrar, inactive Admin, and missing session. If later moving it to a non-exposed schema, update the client call and verify end-to-end before changing grants.

All catalogued SECURITY DEFINER functions inspected were owned by postgres and had pinned search_path settings. The public V2 function is the one advisor finding for authenticated execution; private helper functions with PUBLIC execute ACL are behind a schema where anon has no USAGE, while authenticated has USAGE. Recheck exposed schema settings and ACLs as part of any future API-surface change.

## 7. Applied migration history and source-only gap

The live migration list includes:
- `20261208030018_backup_and_reset_test_records_20261208` — the historical destructive reset migration is recorded as applied.
- `20261220120000_v10160_nonforgeable_member_fund_correction`
- `20261220133000_v10163_admin_correction_idempotency`
- `20261220150000_v10165_revoke_legacy_admin_correction_service_role`

The member-portal username/password, atomic lockout and IP-rate-limit files remain in `source-only-migrations` and are not present in the live applied migration history returned by Supabase. No reset or source-only migration was applied during this audit.

## 8. Remediation sequence — no changes authorized yet

1. **Close the split Admin authority:** choose one canonical authority (`v67_profiles`), update the primary user-admin operation to revoke/refresh sessions on every role/active change, and ensure Auth metadata cannot remain an alternate authorization source. Test a live Admin-to-Registrar downgrade in a disposable project.
2. **Retire legacy endpoints:** after confirming no external/older clients rely on them, disable or replace `admin-users` and `staff-admin`; until then, make them resolve active Admin from `v67_profiles`, not app_metadata alone.
3. **Member portal:** preserve v8 behavior until the new credential schema and rate limiting are migrated and deployed together; add a server-enforced capability for staff PIN issue/search and atomic audit/outbox behavior.
4. **v70-sync:** reconcile deployed v7 and source; plan removal of generic application writes only after the atomic application command is integrated and tested.
5. **V2 correction RPC:** retain authenticated-only grant only while the body-level Admin guard and adversarial tests remain verified; document the expected Security Advisor warning.
6. **Auth configuration:** enable leaked-password protection after owner review of the user experience and supported password policy.
7. **Maintenance backup tables:** keep their restrictive no-policy state unless a separately approved maintenance workflow requires access; do not weaken RLS merely to silence the advisor.

## 9. Release decision and non-actions

**NO-GO** for deploying the newer member-portal source, enabling additional generic application writes, or assuming all deployed Edge Functions match GitHub main.

No Production code/configuration was changed. No database migration, SQL DDL/DML, Auth change, RLS/Storage policy, secret, or Edge Function deployment occurred. No PR, Vercel Preview, Merge, or Deploy occurred. A separate source-only static test/workflow accompanies this report; it cannot re-query Production or certify runtime behavior.
