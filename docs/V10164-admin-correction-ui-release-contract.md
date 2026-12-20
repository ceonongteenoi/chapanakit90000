# V101.64 — Admin member-fund correction UI release contract

## Status
- Feature branch: `feat/v10164-admin-correction-ui`
- UI and RPC client added to the existing application shell.
- `V10164_ADMIN_CORRECTION_ENABLED` is hard-coded `false`.
- No Production data is read by this feature and no RPC is sent while the gate is false.
- No Supabase Production migration, Vercel Preview, deployment, or live-data mutation is part of this work.

## Admin workflow
1. The navigation item is visible only to an authenticated staff session with Admin role.
2. Before loading any correction data, the client rechecks Supabase Auth identity and an active `v67_profiles.app_role='admin'` profile.
3. The read projection is limited to:
   - `v67_member_funds`: relationship ID, member ID, fund ID, status, joined date.
   - `v67_members`: UUID, member code, name, status, tambon ID.
   - `v67_funds`: UUID, fund code, name, active flag, tambon ID.
   - `v67_tambons`: UUID and name.
4. The UI does not request ID-card values, address, phone, beneficiary details, or financial history.
5. Admin selects the existing relationship, chooses the corrected member/fund, enters a reason, reviews the before/after values, and explicitly confirms.
6. The client calls only `public.v67_admin_correct_member_fund_relationship_v2` with the seven exact RPC parameters from V101.63.
7. The server-side RPC remains authoritative for Admin status, relationship identity, target existence, active-fund rules, duplicate relationship detection, capability consumption, audit atomicity, and idempotency.

## Idempotent retry behavior
- A fresh 32-character random operation key is generated at the review step.
- If the request returns an ambiguous error, the UI preserves the same key and payload.
- Once a request has been attempted, the UI does not offer a cancel-and-regenerate path. The operator must retry the same command or reload and inspect the current relationship.
- Changing target member/fund before submission clears the review and requires a new confirmation/key.
- The client accepts success only when the RPC response has `status='completed'`.

## Release gate
Do not set the feature flag to true until:
1. V101.60 and V101.63 migrations are independently verified on the intended Supabase project.
2. RPC catalog/grants and RLS/runtime behavior are checked against the real Supabase version.
3. The approved environment has synthetic tests for same-key replay, changed-payload conflict, concurrency, rollback, and Audit chain.
4. A separate explicit authorization is given to enable the feature and deploy the application.

The existing application remains in read-only recovery mode in Production. This UI branch must not be merged/deployed as an implicit authorization to activate writes.


## Additional Production privilege gate — 2026-12-20

Read-only Production catalog inspection confirms V101.60 and V101.63 are applied. The V2 RPC has the intended EXECUTE boundary: authenticated only; anon and service_role denied.

However, the legacy six-argument `public.v67_admin_correct_member_fund_relationship` still has `service_role` EXECUTE. Production's `pg_default_acl` for `postgres`-owned functions in `public` grants EXECUTE to anon, authenticated, and service_role. V101.55, V101.60, and V101.63 revoke the legacy function from public, anon, and authenticated, but omit service_role. The V101.61 catalog test expects service_role denial, so the Production catalog currently does not satisfy that assertion.

The legacy function body still requires `auth.uid()` and an active Admin. The observed grant is not proof of an authentication bypass, but it violates the intended least-privilege contract.

**Required before activation:** add a forward-only corrective migration revoking EXECUTE on the legacy six-argument function from `public`, `anon`, `authenticated`, and `service_role`; add a regression fixture that reproduces Supabase's default function ACL; then re-run the Production catalog checks. Do not change global default privileges.

No corrective SQL was applied during this inspection. Keep `V10164_ADMIN_CORRECTION_ENABLED=false` until the grant is corrected and verified.
