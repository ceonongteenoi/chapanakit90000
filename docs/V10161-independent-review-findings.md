# V101.61 — Independent Review Findings for V101.60

Date: 2026-12-20
Target reviewed: `main` merge commit `5a8d920ef4487e7464d020da602ef71d2d40061b`
Candidate migration: `supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql`

## Review scope

Read-only source review of the merged V101.60 migration, its predecessor migrations V101.54/V101.55, the audit-row function, PostgreSQL regression SQL, Node source assertions, and the GitHub Actions workflow.

No Production database was queried or changed. No migration was applied. No Vercel Preview or deployment was created. This review does not establish whether the merged migration has been applied to any Supabase environment.

## Positive findings

1. V101.54 narrows authenticated UPDATE to `status, joined_at`, revokes authenticated DELETE, and removes the member-fund DELETE policy.
2. V101.60 removes the V101.55 custom-GUC authorization bypass and uses a private one-use capability bound to transaction ID, backend PID, actor, relationship, exact old identity, and exact new identity.
3. The BEFORE trigger is explicitly attached and consumes the exact capability with `DELETE ... RETURNING`.
4. The existing row-audit trigger is explicitly reattached. The existing audit writer obtains the same transaction-scoped advisory lock used by the command event.
5. The correction RPC checks a non-null authenticated actor, active Admin role, reason length, expected old identity, target member/fund existence, target-pair conflict, and active-fund status for active relationships.
6. The target fund is locked `FOR SHARE` in both the RPC and trigger when required, addressing the identified fund-deactivation race.
7. The disposable PostgreSQL test exercises trigger catalog presence, role-level direct-write denial despite forged legacy GUCs, successful Admin correction, audit linkage, forced command-audit failure rollback, and the inactive-fund recheck.

## Findings requiring follow-up before Production approval

### F1 — Correction scope is not explicitly constrained (P1 / policy decision)

The V101.60 RPC accepts any existing target member and any existing target fund. It does not encode a permitted tambon/central-fund transition matrix, nor a reason-specific authorization scope. V101.59 explicitly called for an approved tambon/central-fund correction scope. Admin may have broad operational authority, but the allowed correction boundary still needs an explicit business decision and test contract to prevent accidental cross-fund or cross-tambon reassignment.

Required action: define whether Admin may correct across all four tambons and into/out of central funds, and whether any moves require a second-person approval. Encode the approved rule in the RPC and negative tests. Do not infer scope from display labels.

### F2 — Correction command has no idempotency key (P2)

The RPC is optimistic-conflict-safe through expected old identity, but it has no command ID/idempotency key. A retry after a lost response will normally fail as stale rather than return the original result. This is not an authorization bypass, but it complicates reliable client retries and operator reconciliation.

Required action: decide whether this correction command needs idempotent retry semantics. If yes, add actor + command key + canonical payload binding and tests for same-key/same-payload replay and same-key/different-payload conflict.

### F3 — Capability mismatch/replay matrix is incomplete (P1 test gap)

The PostgreSQL test proves forged GUCs do not authorize direct changes and verifies that a successful RPC consumes its capability. It does not directly exercise wrong-actor, wrong-transaction, wrong-backend, wrong-relationship, mismatched old/new identity, or replayed capability rows. The implementation predicates appear to bind these values, but the complete negative matrix is not demonstrated by the current test.

Required action: add focused trigger tests for each mismatch and a second attempted use after consumption. Keep all fixtures synthetic and run in disposable PostgreSQL.

### F4 — Function security catalog assertions are incomplete (P1 test gap)

The V101.60 test verifies capability-table privileges and trigger presence, but does not assert the correction RPC's owner, SECURITY DEFINER flag, empty search_path, effective EXECUTE grants, or that no unintended role can execute it. The source declares SECURITY DEFINER and an empty search_path, and grants EXECUTE to authenticated after revoking PUBLIC/anon, but the database catalog state should be asserted.

Required action: add `pg_proc.prosecdef`, `proconfig`, `proowner`, and `has_function_privilege` assertions for anon, authenticated, service_role, and PUBLIC as applicable. Verify the owner is a trusted migration/database owner and the role helper is not client-forgeable.

### F5 — Disposable PostgreSQL is not full Supabase runtime validation (P1 environment limitation)

The CI job uses PostgreSQL 17 plus a minimal Auth compatibility shim. It does not exercise Supabase GoTrue, PostgREST RPC exposure, actual JWT verification, Supabase role defaults, or the deployed project's exact extension/runtime configuration.

Required action: before Production approval, perform a separately authorized, non-production Supabase integration review using an approved test environment. Do not use Production records for these tests.

## Release recommendation

**HOLD — not approved for Production application.**

The V101.60 merge into GitHub `main` is recorded, but merging source is not equivalent to applying the SQL migration. Do not run the migration against Production, change Production grants/RLS, deploy Edge Functions, create a Vercel Preview, or deploy the website until the follow-up findings are closed and the user explicitly approves the exact action.

No application UI, member data, payment data, receipts, welfare-fund workflows, or beneficiary model is changed by this review.

## V101.61/V101.62 follow-up — 2026-12-20

### Verified CI evidence

- V101.61 catalog assertions were added in PR #238 and its GitHub Actions PostgreSQL 17 job completed successfully.
- PR #238 is reported by GitHub as merged to main at merge commit 2f6b61cea42b055dd8d47071290e33455e96c16b.
- The catalog assertions verify the RPC exists with the expected argument types, is SECURITY DEFINER, pins an empty search_path, has a trusted owner, grants EXECUTE to authenticated, and denies EXECUTE to anon, service_role, and PUBLIC.
- V101.62 adds the capability mismatch/replay matrix in Draft PR #239. Its disposable PostgreSQL 17 job completed successfully, including wrong actor, backend, transaction, relationship, old identity, new identity, and replay-after-consumption cases. Fund mapping regression also passed.
- PR #239 remains Draft and unmerged. Its test evidence is available on the PR branch only until merged.

These results demonstrate the specified tests passed in the disposable PostgreSQL 17 workflow. They do not establish full Supabase/PostgREST/JWT runtime behavior or Production migration state.

### Finding disposition

- F1 — Correction scope: resolved as an explicit operating rule from the user's existing instruction that Admin has full system authority. Admin correction may span all four tambons and central funds. A reason and same-transaction audit remain mandatory. No second-person approval is added by default. This is an Admin-only exception; Treasurer and other scoped roles do not gain cross-tambon correction rights.
- F3 — Capability mismatch/replay matrix: test coverage added in V101.62; disposable PostgreSQL CI passed. Keep PR #239 Draft pending review/approval.
- F4 — RPC catalog security: catalog assertions added in V101.61; disposable PostgreSQL CI passed and merged via PR #238.
- F2 — Idempotency: remains a P2 reliability enhancement. Current expected-old-identity check prevents a stale retry from silently reapplying, but the command does not return the original result for a same-key replay. Design an actor-bound idempotency key before adding client retry behavior.
- F5 — Full Supabase runtime: remains open. The user declined a separate staging environment because of cost. Do not create one without renewed approval. Production remains NO-GO until an authorized safe integration route is available and reviewed.

### Current release gate

HOLD — no Production migration or deployment approval. GitHub merge status does not mean the V101.60 SQL has been applied to Supabase Production. No Production database, Storage, Edge Function, Vercel Preview, or live member/financial data was changed by these follow-up tests.