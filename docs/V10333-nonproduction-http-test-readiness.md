# V103.33 — Non-Production HTTP Test Readiness

## Objective
Prepare a controlled, non-production environment for direct HTTP authorization tests. This stage is a readiness gate only; it does not provision a Supabase project, create users, issue tokens, or send network requests.

## Why this gate is required
V103.32 passed a local HTTP adapter contract suite. That suite is not a deployed-function integration test. The known Production project ref is `yskgbuytmmwhpdgdvgzz`; it must never be used by this test runner.

## Required isolated environment
- A separately provisioned Supabase project owned/approved for testing.
- A project ref and URL verified not to identify Production.
- Synthetic-only accounts: active Admin, Registrar, Member, inactive staff, and a user whose Admin role has just been downgraded.
- Synthetic records only; no copied member records, national IDs, payment data, or production exports.
- Dedicated test secrets stored only in the CI secret store after approval; never in source, logs, issues, or chat.
- Edge Functions deployed only to the isolated project, with version and verify_jwt settings recorded before tests.
- A cleanup plan limited to synthetic test users and synthetic records in that isolated project.

## Mandatory safety gate
The integration runner must refuse to start unless:
1. `SUPABASE_URL` is HTTPS and uses a Supabase project host.
2. `SUPABASE_PROJECT_REF` is present and does not equal the known Production ref.
3. The URL host's project subdomain exactly matches `SUPABASE_PROJECT_REF`.
4. An explicit opt-in variable `ALLOW_NONPROD_HTTP_TESTS=true` is present.
5. No Production credentials or real member data are supplied.

This stage deliberately does not implement token issuance or call any endpoint. The next stage can add an integration runner only after a non-production project and synthetic test identities have been explicitly approved and provisioned.

## Direct HTTP test matrix for the next stage
- Active Admin can perform only the explicitly granted Admin operation.
- Downgraded Admin with an otherwise valid old JWT is denied on every privileged endpoint.
- Inactive Admin, Registrar, Member, missing profile, and ambiguous profile are denied.
- Missing/invalid/expired token is denied.
- Profile lookup failure returns a fail-closed response.
- Legacy `admin-users` and `staff-admin` routes are checked against their actual deployed state; repository 410 stubs are not evidence of Production retirement.
- `v67-user-admin` is tested against the deployed version, not a local mock.
- Caller-supplied actor/role/capability/Admin-count fields cannot elevate access.

## Release boundaries
No Production SQL, grants, RLS, Auth users/sessions, Edge Functions, secrets, member data, Vercel Preview, PR, Merge, or Deploy are changed by V103.33.


## Account inventory observation (2026-12-21)
A read-only Supabase project inventory returned exactly one accessible project:
- `chapanakit90000` / `yskgbuytmmwhpdgdvgzz`
- Region: `ap-northeast-1`
- Status: `ACTIVE_HEALTHY`

This is the known Production project. No separate non-production Supabase project is currently visible to the connected account. Therefore no direct HTTP integration test can safely proceed yet.

Creating a separate project is intentionally not automatic: it requires the user to choose the organization and review any quoted recurring cost before creation. Do not use a Supabase development branch of Production as a substitute for a separately isolated project without reviewing the branch's cost and migration/data behavior first.
