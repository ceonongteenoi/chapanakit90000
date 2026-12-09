# V92 Security Parity Baseline

Captured: 2026-12-09
Scope: catalog metadata only. No member rows, national identifiers, payment rows, Auth users, secrets, or credentials are included.

## Repository preparation

- PR #14 (Supabase Production schema-only inventory) merged to `main`.
- PR #13 (extension-free Neon parity preflight) merged to `main`.
- The PR previews reported Vercel Ready. Cloudflare preview builds reported Failed / Not deployed; these were preview integrations and did not change the Production deployment.
- Both merged changes are documentation and read-only diagnostics. No database migration was run by merging them.

## Production baseline (read-only catalog inspection)

- 25 public tables.
- RLS is enabled on all 25 tables.
- `public.kv` is the only table with FORCE ROW LEVEL SECURITY enabled.
- 77 RLS policies across the 25 tables.
- Five authorization/audit helper functions exist in the `private` schema: `v67_profile_role`, `v67_profile_tambon`, `v67_profile_member`, `v67_has_permission`, and `v67_audit_row`. All are SECURITY DEFINER with an explicitly pinned empty search_path; this must be preserved and reviewed, not replaced with permissive stubs.
- The authenticated role has table grants on the business schema; the service_role has grants across the 25 tables. Exact grants and policy expressions must be compared, not approximated by policy counts.

## Neon V92 staging baseline (read-only catalog inspection)

- 38 public tables; the Production `public.kv` table is missing.
- 14 public tables exist in Neon but are not in the Production inventory.
- All 24 expected tables that are present in Neon have RLS disabled and zero policies.
- Nine policies exist only on V70 preview-specific tables and are scoped to the custom `v70_api` role. These permissive preview policies are not Production policy parity.
- The custom `v70_api` role has 33 table grants in the branch, including INSERT on `v67_payments`; because that table has RLS disabled, this staging permission is not an acceptable production authorization model.
- No table grants were returned for the Supabase roles `anon`, `authenticated`, or `service_role` in the Neon branch. The Neon role inventory also contains only `v70_api` among those runtime role names.
- The Neon branch does not contain the `auth`, `private`, or `extensions` schemas, nor `auth.uid()`, `private.v67_profile_role()`, or `private.v67_has_permission()`.

## Sync-specific gap

- The Neon `v70_sync_operations` ledger has a unique `(user_id, operation_key)` constraint.
- Its `entity_type` CHECK does not include `application`, although the current sync mapping includes application operations.
- The ledger and normalized business tables are not protected by Production-equivalent RLS in Neon.
- The current frontend must not be treated as fully synchronized merely because a Realtime connection or sync-status indicator is present.

## Release decision

**V92 Auto Sync remains disabled for business writes.** Do not connect real member or financial data to this Neon staging branch.

Before any sync write is enabled, all of the following must pass in isolated staging:

1. Recreate the Supabase platform dependencies and authorization helpers from reviewed source, including `auth.uid()` semantics. Do not create permissive stand-ins.
2. Match all 25 Production tables, columns, constraints, indexes, triggers, RLS flags, policy expressions, and role grants. Resolve the missing `kv` table and explicitly decide the fate of all 14 extra Neon tables.
3. Compare policy expressions and ACLs, not only policy counts.
4. Add application support to the idempotency ledger only through a reviewed migration and test it.
5. Run positive and negative authorization tests for every app role across all four tambons, including central-fund boundaries and member self-access.
6. Prove atomic business-write + idempotency-ledger behavior, duplicate retry handling, conflicting payload rejection, pending-operation recovery, and audit rollback.
7. Test two or more devices with synthetic records; prove that retries do not create duplicate members, applications, payments, or receipts.
8. Complete backup/restore rehearsal and obtain owner acceptance before any Production cutover.

## Next implementation slice

Build a disposable Supabase-compatible test harness from the reviewed Production catalog/policy baseline, then use the V92 catalog diagnostic script to compare it with Neon. Keep the existing Supabase Production project as the source of truth until the parity and behavioral gates pass.

## Safety boundary

This document is an implementation baseline, not executable DDL. No Production schema, RLS, grants, Auth settings, Edge Functions, or business data were changed during this inspection.
