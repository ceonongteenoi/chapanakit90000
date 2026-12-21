# Production deployed source capture — 2026-12-21

Read-only retrieval from Supabase project `yskgbuytmmwhpdgdvgzz`. Exact source files returned by the Edge Function read API; no secrets or environment values are included.

| Function | Status | Active version | verify_jwt | SHA-256 |
|---|---|---:|---|---|
| admin-users | ACTIVE | 5 | false | `2ab5402d2893088999950452a5f53c6c5549d61020a34588f7de3bae7bc96858` |
| staff-admin | ACTIVE | 3 | true | `c3df21511d9f633710c378110ee0426f9efed7e79bae7e95993145643320be2a` |

Security finding confirmed in retrieved source:
- `admin-users` authenticates the bearer token with `auth.getUser(token)`, but authorizes the caller using `user.app_metadata.app_role === 'admin'`, `app_active === true`, and `banned_until`.
- `staff-admin` validates the token, then authorizes using `caller.app_metadata.app_role` and `caller.app_metadata.app_active`.
- Neither handler loads the caller's canonical `v67_profiles` row before privileged Auth Admin operations.
- Both use service-role Auth Admin APIs after this metadata-only authorization check.

This is a point-in-time snapshot. Re-fetch and compare active version/hash immediately before any deployment. No deployment or Production mutation was performed.


## Canonical account-management endpoint

| Function | Status | Active version | verify_jwt | SHA-256 |
|---|---|---:|---|---|
| v67-user-admin | ACTIVE | 9 | true | `d09a971d4e81ed6d8dd2c20e725cb1453a000095384e1e948dc81d19d6f31517` |

Captured source: `supabase/deployed-source-snapshots/2026-12-21/v67-user-admin/index.ts`.

The deployed v9 source verifies the caller token, loads the caller's `v67_profiles` row, requires active `app_role=admin`, lists Auth users joined to profile rows, creates Auth identities without setting role authority in `app_metadata`, and creates/updates role, active state, tambon and permission overrides in `v67_profiles`. This is the canonical account-management route used by the current `index.html` caller in the audited main baseline.
