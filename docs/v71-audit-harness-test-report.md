# V71 Audit Harness Test Report

Date: 2026-12-04

## Scope

- Test branch: `v71-audit-test-harness` (`br-wandering-water-bi4bkuy8`)
- Parent: `v71-staging` (`br-icy-queen-bij878hb`)
- Neon project: `chapanakit-v70-dev`
- This branch is isolated from Supabase Production and from the original Neon staging branch.
- The harness uses a mock `auth.uid()` and a test-only `private.v67_profile_role()` driven by transaction-local request settings. This is a SQL behavior test, not a Supabase Auth or RLS security test.

## Executed checks

1. Installed the pgcrypto extension into the harness-only `extensions` schema.
2. Created test-only `auth.uid()` and `private.v67_profile_role()` functions.
3. Applied the V71 audit trigger function and the three missing AFTER ROW triggers to the isolated harness branch.
4. Executed INSERT, UPDATE, and DELETE operations against:
   - `v67_member_funds`
   - `v67_member_beneficiaries`
   - `v70_donations`
5. Verified the three triggers are enabled AFTER ROW triggers covering INSERT, UPDATE, and DELETE.
6. Verified `private.v67_audit_row()` is SECURITY DEFINER with `search_path = ''`.
7. Injected a deliberate failure before audit-event insertion and verified the business-row insert was rolled back; no test member or member-fund link remained.
8. Verified test fixtures were cleaned up. Audit events remain only in this disposable test branch.

## Results

- Trigger coverage: PASS (3 of 3 new triggers enabled).
- Member-fund audit events: PASS (INSERT, UPDATE, DELETE each recorded; tambon attribution present).
- Member-beneficiary audit events: PASS (INSERT, UPDATE, DELETE each recorded; tambon attribution present).
- Donation audit events: PASS for a local fund (INSERT, UPDATE, DELETE each recorded; tambon attribution present).
- Central-fund donation: audit event recorded with null tambon, consistent with the central fund having no tambon_id.
- Audit-failure rollback: PASS (business write did not persist).
- Test fixture cleanup: PASS (no test member or test fund left behind).

## Limitations / gates still open

- The Neon source branch does not reproduce Supabase Auth or the production RLS policies. The test-only auth/profile functions are mocks.
- No four-tambon role isolation test has been performed.
- No live Supabase migration was applied.
- No live production data, grants, policies, schema, or Edge Function was changed.
- No test of the V70 sync pending-ledger recovery or atomic idempotency contract was performed.
- This report does not authorize merging or deployment.

## Next required validation

1. Build a Supabase-compatible staging baseline or use a dedicated Supabase staging project.
2. Run the actual migration and SQL assertions there.
3. Test real authenticated users across all four tambons and all relevant roles, including negative cross-tambon reads/writes.
4. Test audit rollback, pending-ledger recovery, backup/restore, and browser workflows.
5. Keep PR #5 in Draft until all gates pass.
