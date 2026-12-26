# V103.28 — Live Admin Endpoint Release Gate

Date: 2026-12-21
Repository baseline: main at 01fd815c7613bf3b81c7304e3f76ac07b509419c
Production project: yskgbuytmmwhpdgdvgzz
Scope: repository/source-snapshot audit only.

## Executive result

NO-GO for production role-transition rollout. The GitHub repository's legacy endpoint files are HTTP 410 retirement stubs, but the 2026-12-21 Production source capture records deployed admin-users v5 and staff-admin v3 as ACTIVE. A GitHub merge does not deploy Supabase Edge Functions. Do not represent the legacy endpoints as retired in Production until a fresh Supabase read-back confirms status/version/hash and direct endpoint tests confirm behavior.

## 1. Evidence matrix

| Endpoint | Production snapshot (2026-12-21) | Repository main | Release interpretation |
|---|---|---|---|
| admin-users | ACTIVE v5, verify_jwt=false, SHA-256 2ab5402d2893088999950452a5f53c6c5549d61020a34588f7de3bae7bc96858 | HTTP 410 stub | Live endpoint remains a separate risk until re-read and retired/contained in Supabase |
| staff-admin | ACTIVE v3, verify_jwt=true, SHA-256 c3df21511d9f633710c378110ee0426f9efed7e79bae7e95993145643320be2a | HTTP 410 stub | Same |
| v67-user-admin | ACTIVE v9, verify_jwt=true, SHA-256 d09a971d4e81ed6d8dd2c20e725cb1453a000095384e1e948dc81d19d6f31517 | Captured Production source under deployed-source-snapshots | Canonical current UI route, but role transition still needs atomicity/session-revocation hardening |

Hashes and active versions are a dated snapshot, not a substitute for a fresh pre-deployment read.

## 2. Confirmed caller path

The current index.html account-management client posts to /functions/v1/v67-user-admin. Repository search found no current UI call to admin-users or staff-admin. This does not prove that older clients, external scripts, bookmarked API callers, or integrations do not call the still-active Production endpoints.

## 3. Confirmed canonical v9 transition gaps

The captured v9 handler:
- validates the bearer token with Auth getUser(token);
- loads the actor's v67_profiles row and requires active Admin;
- writes target role and active state to v67_profiles;
- counts active Admins in one request, then updates the target profile in a separate request (not one serialized transaction);
- updates Auth ban duration after the profile write;
- globally signs out only when the target becomes inactive or a password changes; role-only changes while remaining active do not trigger global sign-out;
- writes an audit event after the profile/Auth steps, not in the same database transaction as the profile update.

Consequences:
1. The last-Admin count is raceable in this handler until all role writers share one transaction lock and atomic command.
2. A role-only downgrade may leave existing sessions alive. Canonical profile-checking endpoints should deny stale authority, but session invalidation and pending-state handling remain incomplete.
3. Auth ban/sign-out/audit are separate operations; partial failure can produce a profile change with incomplete secondary effects or missing audit.
4. The V103.27 disposable prototype does not fix this deployed function.

## 4. Required release gates

1. Re-read live Production Edge Function inventory and source hashes immediately before action.
2. Confirm no legacy direct callers through logs/owner review; absence from current index.html is insufficient.
3. In a disposable Supabase project, test direct POSTs to both legacy endpoints with current Admin, downgraded Admin with stale Auth metadata, Registrar, Member, inactive account, invalid token, and missing token.
4. Deploy a retirement or canonical-profile guard only after explicit approval, then read back active version/hash and verify HTTP behavior. A repository 410 stub alone is not evidence of deployment.
5. Implement the role transition through a database-owned atomic command; all role writers must share its lock. Validate against the actual v67_profiles schema, RLS, grants, triggers, and Auth synchronization.
6. Keep role-transition UI disabled or clearly blocked until metadata/session outcomes and audit are read-back verified. Never display completed when Auth metadata sync, sign-out, or audit remains pending.
7. Run the real integration/negative tests and obtain explicit Production approval before any Supabase mutation.

## 5. Non-actions

No Supabase Production SQL, migration, Edge Function, Auth user/session, RLS, Storage, secret, frontend runtime, or business data was changed. No Vercel Preview, PR, Merge, or Deploy was performed by this audit. The V103.27 result is a disposable PostgreSQL test only.
