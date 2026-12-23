# V103.62 — Treasurer assignment rollout readiness

Date: 2026-12-23  
Status: read-only Production reconciliation updated after V103.60 appeared in live migration history. This document records evidence; it does not authorize additional Production changes.

## Current verified state

- V103.60 migration and Admin assignment UI are merged into `main` by PR #315.
- Main merge commit: `5df9a92d075dc48ac55e248325069b78e6b1a386`.
- V103.60 SQL: `supabase/migrations/20261223120000_v10360_treasurer_fund_assignments.sql`.
- The V103.60 PostgreSQL disposable runtime test passed in GitHub Actions run #297 (run ID `51332593022`).
- A fresh read-only Supabase migration-history query on 2026-12-23 now **does include** `20261223120000_v10360_treasurer_fund_assignments`. This differs from the earlier V103.61 snapshot, which did not include it. This assistant did not apply the migration; the current migration history is evidence of its presence only, not evidence of who applied it or when.
- The private relation `private.v67_user_fund_assignments` exists with RLS enabled. Its inspected table ACL grants no direct privileges to `anon` or `authenticated`; the table owner is `postgres`.
- The assignment relation currently contains **zero rows** (zero active and zero revoked assignments). Therefore no Treasurer has been granted a fund through this assignment relation yet. This does not imply that the feature has been exercised end-to-end.
- Read-only inspection confirms the live Treasurer fund predicate checks active Treasurer profile, active same-tambon non-central fund, active user/fund assignment, and the requested permission.
- Live `v67_claims_update` policy is restricted to Admin and Executive. The inspected Storage policies were not modified by V103.60.
- The three Admin RPCs are `SECURITY DEFINER`, use an empty search path, and have EXECUTE granted to `authenticated` only (plus owner). Their function bodies perform active-Admin checks using `auth.uid()`. Supabase's linter still reports the generic authenticated-executable SECURITY DEFINER warning for these RPCs; this warning is expected from their public RPC exposure and is not, by itself, proof of unauthorized access. Keep the Admin gate and review the function bodies/ACLs before any change.
- A fresh Supabase issue scan also reports leaked-password protection disabled. This setting was not changed and remains a separate approval decision.
- No browser-based Preview or Production UI verification has been performed in this reconciliation. A repository merge does not prove the deployed Vercel site serves the merged code.

## Release boundary

Treat these states separately:

1. Repository: V103.60 code is merged to `main`.
2. Database: V103.60 is now present in the live Supabase migration history.
3. Authorization data: assignment relation exists but currently has zero rows.
4. Runtime: end-to-end authenticated browser verification against Preview/Production remains unverified.

Do not describe the Treasurer assignment feature as fully operational for a Treasurer until a valid assignment is made through the Admin workflow and the assigned/unassigned access tests pass. Do not claim the live Vercel site contains the merged UI until its deployment commit is verified.

## Read-only evidence collected

- Supabase project: `yskgbuytmmwhpdgdvgzz`.
- Migration history includes V103.60.
- `private.v67_user_fund_assignments`: RLS enabled; owner `postgres`; no direct API-role table ACL was found in the inspected ACL.
- Assignment aggregate: total 0, active 0, revoked 0.
- Live helper: `private.v67_treasurer_has_fund_access(uuid,text)` uses `auth.uid()`, active profile role `treasurer`, active fund, non-central fund, same tambon, active assignment, and `private.v67_has_permission`.
- Live `v67_claims_update`: Admin and Executive only.
- Live Admin RPCs use `SECURITY DEFINER` with `search_path = ''`; function body checks active Admin via `auth.uid()`.
- Supabase issue scan reports four generic authenticated SECURITY DEFINER warnings (three V103.60 RPCs plus the pre-existing Admin correction RPC) and leaked-password protection disabled. No setting or grant was changed during this inspection.


## Additional table-integrity evidence (read-only)

A follow-up catalog check confirmed:

- Foreign keys to `v67_profiles(user_id)` and `v67_funds(id)` use `ON DELETE RESTRICT`.
- Assignment reason is constrained to 10–1000 trimmed characters.
- Revocation metadata is constrained to be absent while active and complete (including a 10–1000 character reason) when revoked.
- An `AFTER INSERT OR UPDATE` trigger invokes `private.v67_audit_row()`.
- The inspected table grants in `information_schema.role_table_grants` list only the `postgres` owner; no direct API-role table grants were present.
- RLS is enabled on the private assignment relation and no direct table access was granted to `anon` or `authenticated` in the inspected ACL.

These are catalog-level checks only. They do not prove the trigger's runtime output or authenticated RPC behavior; those still require controlled non-production tests.


## Deployment evidence (read-only)

- Vercel Production deployment ID: `dpl_GyL8qvVi7M7c9eXDSosm38Sz9XQH`.
- Production deployment state: `READY`; alias includes `chapanakit90000.vercel.app`.
- Deployed Git ref: `main`; deployed commit: `5df9a92d075dc48ac55e248325069b78e6b1a386`, matching the PR #315 merge commit.
- The latest Preview deployment returned by the Vercel project lookup is older: branch `v10093-enrollment-pathway-inventory-preview`, commit `b8ee170d510484627d9e6e43068624958dea4ed7`, created 2026-12-17. It is not a valid Preview for V103.60 verification.
- Vercel's aggregate runtime error query for the last 24 hours returned no runtime errors. This is not a substitute for authenticated browser/functional testing and does not establish that Admin assignment flows work.

## Remaining verification — read-only first

- [ ] Verify current Vercel deployment commit and deployment state without triggering a deployment.
- [ ] Inspect the live assignment table's constraints, audit trigger, and private-schema grants; do not query member PII.
- [ ] Confirm all relevant policy definitions and grants still match the approved V103.60 Option B model.
- [ ] Confirm no permissive policy OR path grants Treasurer access around the assignment predicate.
- [ ] Confirm Admin RPCs deny a non-Admin authenticated caller using a safe test environment; do not impersonate a real user or mutate Production for this test.
- [ ] Arrange non-production test accounts and funds for assigned, unassigned, cross-tambon, central, inactive, and revoked cases.
- [ ] Verify UI against an explicitly approved Preview using test accounts only.

## Approval and execution boundary

The migration is already present in the live migration history. Do not reapply it.

Do not create assignments, alter RLS/policies/grants, change Auth settings, modify Storage or Edge Functions, create paid Supabase branches, or deploy to Production without explicit approval for that exact action.

Approval to continue repository development, merge a documentation PR, install an MCP server, or test a Preview is not approval to change Production data or authorization policies.

## Runtime and UI acceptance criteria

In an explicitly approved non-production Preview, using test accounts only:

- Admin assignment list loads and displays assignment history.
- Grant rejects non-Treasurer, inactive Treasurer, central, inactive, cross-tambon funds, and reason shorter than 10 characters.
- Revoke requires a reason and updates history.
- Assigned Treasurer can access only assigned eligible funds for allowed operations.
- Same-tambon unassigned, cross-tambon, central, inactive, and revoked fund cases are denied.
- Permission overrides cannot bypass assignment scope.
- Treasurer claims UPDATE remains denied.
- No Treasurer payment-proof or Storage document access is enabled by this change.
- Mobile and desktop layouts remain usable.
- RPC errors are shown clearly and do not fall back to broad tambon access.

Production deployment requires separate explicit approval. Do not infer it from a successful Preview or migration.

## Explicitly out of scope

- Storage document/payment-proof authorization: remains gated pending canonical document-to-fund mapping and a separate permission matrix.
- Treasurer claims UPDATE: remains denied pending a separate `claims.update` decision.
- Multi-tambon Treasurer portfolios: not approved; the current profile model has one `tambon_id`.
- Leaked-password protection and unrelated Auth settings: not approved.
- Any broadening of Admin or other-role permissions.

## Completion criteria

Mark V103.60 as fully operational only after the Admin workflow is verified, at least one deliberate test assignment is validated in a non-production environment, assigned and unassigned authorization cases pass, and the deployed code commit is confirmed. Any Production assignment operation or deployment requires separate explicit approval. Until then, describe the status as **migration recorded in Production; assignment records currently empty; end-to-end runtime verification pending**.
