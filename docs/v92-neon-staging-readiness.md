# V92 Neon staging readiness

## Purpose

Use Neon as the isolated development/staging environment for V92 sync work, as requested. This does **not** make Neon an exact substitute for Supabase Production: the current Neon staging branch has a materially different RLS/table baseline.

## Dedicated branch

- Neon project: `chapanakit-v70-dev` (`misty-bread-88296708`)
- Branch: `v92-sync-staging` (`br-lucky-brook-bi09h3jn`)
- Parent: `v71-staging` (`br-icy-queen-bij878hb`)
- PostgreSQL: 17
- Compute: 0.25 CU min/max
- Branch created: 2026-12-09
- This branch is isolated from Supabase Production and from the Neon parent branch.

## Read-only inspection findings

- 38 public tables were found.
- Only 9/38 public tables have RLS enabled; 29/38 have RLS disabled.
- The normalized member, application, payment, profile, and sync-operation tables are not protected by RLS on this branch.
- `v70_sync_operations` has a unique `(user_id, operation_key)` constraint.
- Its entity-type CHECK currently allows member, payment, expense, claim, member_fund, beneficiary, and donation, but not application.
- The branch has four tambon rows, two synthetic member rows, no profile rows, and no sync-operation rows at inspection time.

## Release gates

1. Reconcile the staging schema against the intended application contract before implementing writes.
2. Add and test RLS for every business table; test admin, registrar, treasurer, collector, auditor, and member roles across all four tambons.
3. Add application to the sync entity contract only after its row-level authorization and audit behavior are defined.
4. Implement the business write and idempotency-ledger finalization in one transaction; verify retry, duplicate, timeout, and conflict behavior.
5. Verify audit events are atomic with writes and immutable to ordinary application roles.
6. Run multi-account and multi-device tests with synthetic data only.
7. Keep the browser read/write path disabled until all gates pass.

## Safety

- No Supabase Production schema, RLS, Edge Function, Auth setting, or business data was changed.
- No Neon Production/main branch was modified.
- This branch is a development harness, not a Production-parity certification.
- Do not put real national ID numbers, member details, or financial records in this branch.
- `neon/tests/v92_staging_readiness.sql` contains read-only catalog diagnostics only.
