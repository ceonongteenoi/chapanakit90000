# V101.56 — Admin Member-Fund Correction RPC Security Review

## Status

Repository-only review of the existing migration source and its regression tests. This document does not modify or apply database objects. No Supabase writes, migration execution, RLS/grant changes, Edge Function deployment, Vercel Preview, Production deployment, paid infrastructure, or merge.

**Decision: NO-GO. Do not apply or deploy 20261218091500_v10155_admin_member_fund_correction.sql in its current form.**

## Scope reviewed

- supabase/migrations/20261218091500_v10155_admin_member_fund_correction.sql
- tests/v10155-admin-member-fund-correction.test.mjs
- tests/postgres/v10155-admin-member-fund-correction.sql
- The existing member-fund RLS scope contract and relationship migration.

## Critical findings

### P0 — The lifecycle guard trigger is defined but not attached

The migration defines private.v67_guard_member_fund_lifecycle(), but contains no CREATE TRIGGER statement attaching it to public.v67_member_funds.

Consequences:
- The proposed active-fund check on INSERT/reactivation is not enforced by that function.
- The identity immutability check is not enforced by that function.
- The correction RPC may update the identity without the intended trigger-level validation.
- The existing source test checks for function text and GUC names but does not assert that the trigger exists.

A function definition alone does not enforce a table constraint or trigger policy.

### P0 — The custom GUC correction flag is caller-settable

The trigger function trusts app.v67_member_fund_correction = 'on' and app.v67_member_fund_correction_reason. These are custom PostgreSQL settings. A database client can generally set custom GUC values in its own session/transaction. Therefore, once a trigger is attached, an authenticated Admin may be able to set the same flag and reason before issuing a direct UPDATE, impersonating the RPC's internal correction context.

The current migration does not establish an unforgeable distinction between an UPDATE executed inside the approved SECURITY DEFINER correction function and a direct UPDATE preceded by caller-controlled set_config().

Do not treat a secret-looking custom GUC as an authorization boundary. Do not fix this by using a hard-coded secret in SQL or by trusting a caller-supplied actor/reason.

### P1 — The correction command is not a substitute for ordinary write revocation

The migration grants EXECUTE on the correction function, but does not revoke ordinary table-level UPDATE/DELETE privileges or remove the existing DELETE policy. The migration therefore does not itself close the direct PostgREST mutation paths described in the RLS scope contract.

### P1 — The correction command audit chain needs an atomicity/concurrency proof

The function appends a reason-bearing command event after the row update. The review must verify that the row-level audit trigger actually runs; both events are in the same transaction; the hash-chain predecessor is selected under the same lock/chain protocol used by the existing audit trigger; concurrent events cannot create a fork or incorrectly ordered chain; and a failed command audit rolls back the relationship update.

The current SQL test checks that a command event exists and compares its predecessor, but it does not compensate for the missing trigger or prove that the lock protocol is identical to the existing audit writer.

### P1 — Target fund scope is not checked by the correction RPC itself

The RPC checks that the target member and fund exist, and checks active fund status only when the relationship is currently active. It does not explicitly enforce the target tambon/central-fund policy contract. Admin is intended to have cross-tambon authority, but the command should still validate the approved business invariants (fund type, status semantics, duplicate pair, and whether the relationship is allowed to be moved to a central fund) rather than relying only on table existence and a unique constraint.

### P2 — Test coverage is source-pattern heavy

The JavaScript test asserts regular-expression fragments in SQL. It does not prove the actual trigger is attached, direct authenticated PostgREST UPDATE/DELETE is denied, the GUC cannot be forged, or the audit event is atomic under rollback/concurrency. The disposable PostgreSQL test is more useful but currently exercises only the correction command and does not test the trigger-attachment and GUC-spoof cases.

## Required redesign before implementation

1. Remove the caller-settable GUC as the authorization bypass mechanism.
2. Make ordinary authenticated table UPDATE/DELETE unavailable for protected relationship identity and deletion paths, using grants and RLS together.
3. Design a correction path whose privileged execution context cannot be reproduced by an authenticated direct SQL/API caller. The design must be proven against the actual database owner/role model, not assumed.
4. Attach and test the lifecycle trigger only after the bypass design is resolved.
5. Enforce active-fund requirements for new links and reactivation while still allowing an existing relationship to be ended after its fund is deactivated.
6. Preserve Admin cross-tambon authority through the audited command; keep Treasurer scope limited to same-tambon, non-central funds.
7. Add PostgreSQL tests for trigger installation/enabled state; direct member_id/fund_id UPDATE denial for ordinary Admin and Treasurer sessions; custom-GUC spoof denial; inactive-fund INSERT/reactivation denial; end-after-fund-deactivation success; direct DELETE denial; command-only Admin correction; audit rollback; concurrent audit-chain integrity; and duplicate member/fund target rejection.
8. Run the complete suite only in disposable PostgreSQL CI. Do not use Production as a test environment.

## Current branch containment

The separate v70-sync source guard now fails closed for all generic member_fund and beneficiary operations, plus generic application writes and member lifecycle/tambon changes. This is source-only containment; it does not protect direct PostgREST or change the deployed Edge Function.

The existing V101.55 migration remains design/CI source only and must not be applied until all P0 findings above are closed and reviewed.

## Release gate

No user action is required now. Do not merge, apply this migration, deploy an Edge Function, create a Preview, or modify Production based on the current implementation.