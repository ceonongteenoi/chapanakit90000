# V103.61 Production schema read-only reconciliation

Date: 2026-12-23  
Project: `yskgbuytmmwhpdgdvgzz` (`chapanakit90000`)  
Scope: read-only Production catalog, migration-history, RLS-policy, and grant inspection. No data rows containing member PII were queried. No Production writes were performed.

## Executive result

The live schema contains the core objects required by the V103.60 Treasurer fund-assignment migration:
- `public.v67_profiles` with `user_id`, `display_name`, `app_role`, `tambon_id`, `permission_overrides`, and `is_active`.
- `public.v67_funds` with `id`, `name`, `fund_code`, `tambon_id`, `is_central`, and `is_active`.
- `public.v67_tambons` with `id` and `name`.
- The target fund-scoped tables and foreign-key relationships used by the migration are present, including `v67_member_funds`, `v67_levy_rounds`, `v67_levy_items`, `v67_payments`, `v67_expenses`, `v70_donations`, and `v67_claims`.

The Production migration history includes V101.54, V101.55, V101.60, V101.63, and V101.65. It does **not** include V103.60. Therefore the Admin assignment UI in the PR is expected to report the assignment RPC as unavailable until V103.60 is separately approved and applied.

## Live authorization differences V103.60 is intended to close

Read-only inspection of current policies confirms:
- Treasurer access is currently mostly based on same-tambon + non-central fund checks, not an explicit per-user fund assignment.
- `v67_payments` currently permits the central-fund exception for Treasurer payment writes; V103.60 removes that exception for Treasurer operations by requiring an active, assigned, same-tambon, non-central fund.
- `v67_claims_update` currently permits Treasurer updates within the profile tambon. V103.60 intentionally restricts that policy to Admin and Executive; Treasurer claim updates remain denied pending a separately approved `claims.update` capability.
- `v67_funds` currently allows Treasurer create/delete under broad permission/tambon rules; V103.60 makes fund creation/deletion Admin-only.
- Expense, levy, donation, payment, and member-fund policies need the explicit assignment predicate in addition to the permission check.

These observations match the approved Option B decision and the V103.60 scope.

## RLS-disabled linter notice: private correction capability table

Supabase's security linter reports `private.v67_member_fund_correction_capabilities` as RLS-disabled. A direct privilege check found:
- `private` schema USAGE: denied to `anon`, granted to `authenticated`.
- Direct table SELECT/INSERT: denied to both `anon` and `authenticated`.
- The table is owned by `postgres`; no direct API-role table grants were found for the inspected privileges.
- The table has no RLS policies.

This means the linter's blanket statement that the table is fully exposed does not match the inspected API-role schema/table grants. The table is not directly readable or writable by `anon` or `authenticated` under the checked privileges. Still, enabling RLS is a defense-in-depth option that should be reviewed with the SECURITY DEFINER correction RPC and tested before adoption; it was not changed.

SQL surfaced by the Supabase linter (not applied):
```sql
ALTER TABLE "private"."v67_member_fund_correction_capabilities" ENABLE ROW LEVEL SECURITY;
```

Do not apply this statement without reviewing the function execution path and validating that the Admin correction workflow still succeeds. No policy should be added to expose the capability table to browser roles.

## Other Security Advisor findings

- Leaked-password protection remains disabled. Enabling it changes Auth password acceptance behavior and was not authorized or changed.
- The authenticated-executable SECURITY DEFINER warning for `public.v67_admin_correct_member_fund_relationship_v2(...)` is a known Admin correction RPC. Its body uses an empty search_path and explicit active-Admin checks; V101.63 provides idempotency and V101.65 revokes the legacy service-role overload. Do not revoke or convert it without reviewing its full call contract.
- Twelve `maintenance_backup` tables have RLS enabled with no policies. Read-only checks confirmed `anon` and `authenticated` lack schema USAGE and direct table SELECT/INSERT for representative backup tables. Keep them inaccessible; do not add permissive policies merely to clear informational linter notices.
- The all-schema inventory also reports platform-managed `auth`, `storage`, `realtime`, and `vault` relations with differing RLS states. Their grants and platform ownership must be treated separately from application tables; no changes were made.

## Rollout gates

1. Keep V103.60 on the PR branch until the user explicitly approves applying the migration to Production.
2. Before rollout, inspect the full current grants and policy set again and confirm no new schema drift.
3. Apply the migration only after approval; then verify Admin grant/revoke/history RPCs and Treasurer isolation against real authenticated sessions.
4. Keep Storage document/payment-proof scope closed until canonical document-to-fund mapping is designed and separately approved.
5. Keep Treasurer claims UPDATE denied until a distinct capability decision is approved.
6. Do not enable leaked-password protection or alter the correction-capability table's RLS without separate approval.

## Verification boundary

This is a catalog/policy/grant reconciliation only. It does not establish that a browser session can use the new RPCs, that the V103.60 migration is installed, or that any Preview/Production deployment contains the PR code.
