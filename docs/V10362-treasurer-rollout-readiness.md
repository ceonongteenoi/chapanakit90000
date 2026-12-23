# V103.62 — Treasurer assignment rollout readiness

Date: 2026-12-23  
Status: repository release checklist only; **not approved for Production execution**.

## Current verified state

- V103.60 migration and Admin assignment UI are merged into `main` by PR #315.
- Main merge commit: `5df9a92d075dc48ac55e248325069b78e6b1a386`.
- V103.60 SQL: `supabase/migrations/20261223120000_v10360_treasurer_fund_assignments.sql`.
- The V103.60 PostgreSQL disposable runtime test passed in GitHub Actions run #297 (run ID `51332593022`). It exercised migration application, assignment isolation, Admin-only assignment history, Treasurer denial, revocation, and assignment behavior.
- The read-only Production reconciliation in V103.61 confirms that V103.60 is **not** in Production migration history.
- No Supabase Production migration, RLS, Auth, Storage, Edge Function, data, Preview, or Vercel deployment action was performed as part of PR #315.
- The Admin UI is present in `index.html`, under Admin > จัดการบัญชีผู้ใช้. Its assignment RPCs will be unavailable until the migration is separately applied to the database.

## Release boundary

Merging application code does not apply a Supabase migration and does not prove that the Production deployment serves the merged code. Treat these as three separate states:

1. Repository: V103.60 code is merged to `main`.
2. Database: V103.60 is not yet applied to Production.
3. Runtime: browser verification against Preview/Production has not been completed.

Do not describe the Treasurer assignment feature as active in Production until all three states have been verified independently.

## Preflight checklist — read-only first

Before any Production execution:

- [ ] Confirm the intended Supabase project is `yskgbuytmmwhpdgdvgzz`.
- [ ] Re-read the current Production migration history and compare it with V103.61; stop if schema or migration drift is detected.
- [ ] Re-read current policies, grants, helper functions, and target table definitions. Confirm the reviewed assumptions still hold.
- [ ] Review the exact SQL diff for `20261223120000_v10360_treasurer_fund_assignments.sql`; do not edit or partially execute it in the dashboard.
- [ ] Confirm a recoverable database backup/restore point exists and understand the restore procedure.
- [ ] Confirm the migration does not grant Treasurer access to Storage payment proofs or documents.
- [ ] Confirm Treasurer claim UPDATE remains denied; no `claims.update` capability has been approved.
- [ ] Confirm the Admin operator account and at least two non-production Treasurer test accounts are available, with test funds representing same-tambon, cross-tambon, central, inactive, and unassigned cases.
- [ ] Run the exact migration and PostgreSQL tests against a disposable database matching the current Production schema as closely as practical.

## Approval gate

**Do not apply V103.60 to Supabase Production without explicit user approval for that exact Production migration.**

Approval to continue repository development, merge a PR, install an MCP server, or test a Preview is not approval to change Production data or authorization policies.

Do not create a paid Supabase branch or other billable resource without separate cost approval.

## Execution plan — only after explicit approval

1. Capture the pre-migration migration-history and policy/grant snapshots.
2. Apply the complete V103.60 migration once through the approved migration process.
3. Verify the migration history records the exact migration.
4. Verify Admin grant, list-history, and revoke RPCs using an authenticated Admin session.
5. Verify Treasurer access using real authenticated test sessions:
   - active assigned same-tambon non-central fund: allowed only for approved operations;
   - same-tambon unassigned fund: denied;
   - cross-tambon fund: denied;
   - central fund: denied;
   - inactive/revoked assignment or inactive fund/profile: denied;
   - permission override cannot bypass assignment scope;
   - Treasurer claims UPDATE: denied.
6. Verify other roles retain their intended existing scopes.
7. Inspect audit history for grant and revoke events, including actor, reason, and timestamps.
8. Stop immediately on any unexpected allow, missing audit event, schema mismatch, or unrelated role regression. Do not attempt an improvised policy hotfix.

## Runtime and UI verification

After database verification, and only in an explicitly approved non-production Preview first:

- Confirm Admin assignment list loads and displays active and revoked history.
- Confirm grant form rejects non-Treasurer, central, inactive, cross-tambon, and reason-short inputs.
- Confirm revoke requires a reason and updates the history view.
- Confirm Treasurer sees only assigned eligible funds.
- Confirm mobile and desktop layouts remain usable.
- Confirm RPC errors are shown clearly and do not fall back to broad tambon access.

Production deployment requires a separate explicit approval. Do not infer it from a successful Preview or migration.

## Explicitly out of scope

- Storage document/payment-proof authorization: remains gated pending canonical document-to-fund mapping and a separate permission matrix.
- Treasurer claims UPDATE: remains denied pending a separate `claims.update` decision.
- Multi-tambon Treasurer portfolios: not approved; the current profile model has one `tambon_id`.
- Leaked-password protection and unrelated Auth settings: not approved.
- RLS changes to the private correction-capability table: not approved.
- Any broadening of Admin or other-role permissions.

## Completion criteria

Mark V103.60 as Production-active only after the migration is recorded in Production, authenticated authorization tests pass, the Admin UI is verified against the deployed code, and the user explicitly approves any Production deployment. Until then, describe it as **merged to main; awaiting separately approved database rollout and runtime verification**.
