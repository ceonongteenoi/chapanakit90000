# Financial Core Write-Path Review

Captured: 2026-12-16
Branch: `fix/admin-intelligence-content-range-semantics`
Scope: read-only Production catalog inspection and branch-only implementation planning.

## Verified Production facts

- `v70-sync` is ACTIVE at version 7 with JWT verification enabled.
- `v70_sync_operations` has a unique `(user_id, operation_key)` constraint and its current CHECK constraint already includes `application`. The Production migration ledger includes `20261214074022 / v10049_allow_application_sync_entity`.
- The deployed Edge Function has mappings for application, payment, expense, donation, and other normalized entities.
- The frontend transport deliberately does not allow `application`; keep that deny until applicant data is minimized and sensitive fields/files have a reviewed secure handling path.
- The Edge Function currently inserts the idempotency ledger row using the service-role client, then performs the business-table write using a user-token client, then finalizes the ledger with another service-role request. These are separate HTTP/database transactions, not one atomic transaction. A successful business write followed by a failed ledger finalization can leave an uncertain/pending operation.
- The payment insert mapping accepts caller-supplied `receipt_no`; it does not allocate the receipt number inside the database transaction.
- Production currently enforces `UNIQUE(receipt_no)` on `v67_payments` globally. This conflicts with the agreed per-fund/per-group receipt sequence reset.
- `v70_sync_operations` has an explicit deny-all RLS policy for `anon` and `authenticated`; preserve that boundary. The current Edge Function uses the service-role client for the ledger.
- Payment and expense writes have audit triggers. The audit trigger uses a transaction-scoped advisory lock and hashes each event; financial write changes must preserve those triggers and must not create a client-side audit bypass.
- Existing payment policies scope writes through the member's tambon and the selected fund's central/tambon relationship. Any replacement write path must preserve equivalent authorization and permission checks.

## Required architecture before enabling financial writes

1. Use one database transaction for operation-key reservation, receipt allocation, payment/expense write, and operation result finalization. A retry must return the original result; the same key with a different payload hash must return a conflict.
2. Do not use a sequence generated in the browser or accept a final receipt number from an untrusted client. Allocate under a transaction-safe counter keyed by the agreed receipt scope.
3. Confirm the exact receipt scope from the live fund/group model before schema design. The working target is a separate sequence per fund/group, starting at 0001, with no historical renumbering. Decide whether donations share the same sequence as payments or use a separate document series.
4. Keep `v70_sync_operations` inaccessible to browser roles. The server-side entry point must authenticate the JWT, resolve the active profile, enforce the same role/permission/tambon/fund/member boundaries, and call a narrowly scoped database routine. Do not expose a service-role key or create a permissive public SECURITY DEFINER endpoint.
5. Preserve immutable audit history. Corrections should be explicit void/refund/reversal transactions with reason and actor, not hard deletes or silent edits to settled rows.
6. Keep the existing read-only V67 adapter as the only production data path until the atomic write path has been tested in isolated staging.

## Required tests

- Two concurrent requests for the same fund cannot receive the same receipt number.
- Two different funds can both start at 0001.
- A retry with the same actor/key/payload returns the original payment and receipt.
- Reusing an operation key with a different payload is rejected.
- A failure at any point rolls back the payment, receipt counter, and ledger reservation together.
- A successful payment and its audit event commit together.
- A user cannot write outside their allowed tambon/fund or without the matching permission.
- A pending payment does not receive a settled receipt; void/refund does not count as income.
- Existing receipts are not renumbered.
- Verify all four tambons and the admin, executive, treasurer, registrar, collector, auditor, and member roles with positive and negative tests.

## Release gates

- No Production DDL, RLS, grants, Auth changes, Edge Function deployment, or business-data writes from this review.
- No Preview until the branch checks pass and the visual/build quota issue is resolved.
- No Merge or Deploy without explicit owner approval.


## Additional Production scope verification (2026-12-16)

Read-only aggregate inspection of `v67_funds`, `v67_tambons`, `v67_payments`, and `v70_donations` confirmed:

- The live fund model contains five fund records: `CENTRAL`, `BAN_LAO`, `PA_FAEK`, `NONG_BUA`, and `LAD_BUA_KHAO`.
- There is no separate group identifier on `v67_funds`; each receipt scope must therefore be based on the actual fund identity unless a separate, authoritative group table is found.
- The central 4-tambon fund is represented by `CENTRAL` with `is_central=true`.
- The Ban Lao and Nong Bua supplementary funds have their own `fund_id` and tambon mapping.
- The Pa Faek–Don Tan welfare fund is a distinct fund record and is currently inactive.
- The Lat Bua Khao welfare fund is a distinct fund record with no `tambon_id`; do not infer a tambon from its name.
- The read-only aggregate returned zero payment rows and zero donation rows for all five funds at inspection time. No historical receipt rows need to be renumbered based on that snapshot, but any future rollout must still preserve any records created after this check.
- `v70_donations` has a `receipt_no` column but no receipt-number uniqueness constraint was found. `v67_payments` has a global unique constraint on `receipt_no`.

### Receipt scope decision still required in the design

The current schema supports `fund_id` as the only verified scope key. A robust design should allocate receipt numbers using a central receipt register keyed by `fund_id` and an explicit document series. This avoids cross-table collisions between payments and donations if they use separate forms. If business policy requires payments and donations to share one number series per fund, both must allocate from the same series key and the central register must enforce uniqueness across both source tables.

Do not silently choose between shared and separate payment/donation series. Confirm the actual receipt document policy against the user's supplied originals before finalizing the migration.

### Frontend write-path verification

The current branch's `index.html` contains the `v70SyncRequest` transport declaration but no business-form call sites. `V67Adapter` remains read-only. The Admin Intelligence panel now states this explicitly, and a regression test ensures no business-form call site is introduced before the atomic write path is ready.


## Deployed v70-sync v7 detailed review (2026-12-16)

This section is based on the currently deployed Edge Function source and read-only Production catalog inspection. It is a review record, not a Production change.

### Confirmed implementation defects and risks

1. **Payment void-reason validation is internally consistent (not a defect).**
   - Reinspection of the deployed v7 source confirms `void_reason` is present in the payment update allowlist.
   - The function requires a non-empty reason when `payment_status = voided`, rejects a reason on non-void updates, and stamps `voided_at` / `voided_by` for void operations.
   - The earlier review note claiming an allowlist mismatch was incorrect and is withdrawn. Keep regression tests for the valid and invalid cases, but do not change this behavior without a separate requirement.

2. **Payment and donation inserts default to paid.**
   - The deployed function explicitly defaults omitted `payment_status` to `paid` for both payment and donation inserts.
   - Production table defaults also set `payment_status = 'paid'` for both tables.
   - This is unsafe for an entry flow that may represent a payment awaiting confirmation. The caller must explicitly provide a verified settlement state, or the write path should default to `pending`; a receipt/settled state must not be inferred merely from successful form submission.
   - Keep existing historical rows unchanged. Any default change requires a reviewed migration and explicit rollout plan.

3. **Expense status transitions are not sufficiently constrained in the Edge Function.**
   - The function accepts `pending`, `approved`, `paid`, `rejected`, and `voided` as update values without validating the previous state or an allowed transition graph.
   - For `approved` and `paid`, it assigns the current actor to `approved_by` or `paid_by`; it does not enforce separation of duties or require a prior approval before payment.
   - Production RLS for expense UPDATE currently permits Admin, or a Treasurer with `expenses.update` within the Treasurer's own non-central tambon fund. The policy does not separately require `approvals.decide`.
   - Design a server/database transition routine that checks old state, actor permissions, required approval, and separation-of-duties policy atomically. Do not simply add more frontend checks.

4. **Permanent delete remains enabled for relationship records.**
   - The deployed function has `deleteAllowed: true` for `member_fund` and `beneficiary`.
   - Production RLS also currently has DELETE policies for `v67_member_funds` (Admin or scoped Treasurer) and `v67_member_beneficiaries` (Admin).
   - This conflicts with a strict immutable-history model if these rows are used to represent membership/fund or beneficiary history. Prefer status/end-date transitions and audited correction workflows. Confirm whether any legitimate cleanup workflow exists before removing these permissions.

5. **Idempotency ledger and business write are not atomic.**
   - The deployed function creates a `pending` ledger row through the service-role client, performs the business write through a user-token client, then finalizes the ledger in a separate request.
   - A successful business write followed by failed ledger finalization leaves an uncertain `pending` operation. A retry with the same key then returns a conflict instead of recovering the original result.
   - The ledger expires after 30 days; retry/recovery behavior must account for that retention window and must not permit an expired key to create a duplicate business write.
   - Replace this with one narrowly scoped database transaction for operation reservation, authorization, receipt allocation, business write, audit event, and stored response.

### Confirmed security boundaries to preserve

- Edge Function JWT verification is enabled; it calls `auth.getUser(token)`, checks an active `v67_profiles` row, and performs business-table writes with the caller's JWT so RLS applies.
- The `v70_sync_operations` table has a deny-all RLS policy for `anon` and `authenticated`; preserve this.
- Payment INSERT RLS checks the member's tambon, selected fund's central/tambon relationship, and the caller's `payments.create` permission (unless Admin).
- Payment UPDATE RLS is limited to Admin or scoped Treasurer with `payments.update`.
- Donation INSERT/UPDATE RLS is limited to Admin or scoped Treasurer and fund/tambon boundaries.
- Expense INSERT/UPDATE/DELETE RLS is limited to Admin or scoped Treasurer for non-central funds in the Treasurer's tambon; read access is role-scoped.
- Do not replace caller-JWT RLS with an unrestricted service-role business write.

### Repository/source-of-truth gap — resolved for source tracking

The deployed `v70-sync` Production v7 source has now been captured in the repository at `supabase/functions/v70-sync/index.ts`. The snapshot was retrieved directly from the active Supabase function and contains no embedded service-role secret. A baseline test and GitHub Actions workflow were added:

- `tests/v70-sync-source-baseline.test.mjs`
- `.github/workflows/v70-sync-source-safety.yml`

This establishes a reviewable source-controlled snapshot; it does **not** yet establish a deployment workflow or prove that a future deployment is safe. The snapshot is intentionally unchanged from Production v7 apart from a three-line provenance/safety header. The baseline checks currently document the existing implicit `paid` defaults and two permanent-delete flags; those assertions must be replaced when the approved remediation is implemented.

### Required next implementation order

1. Map every current and planned caller of `v70-sync`, including payment, donation, expense, member-fund, and beneficiary flows, before changing defaults or delete behavior.
2. Add isolated tests for expense transition graph, separation of duties, authorization boundaries, delete restrictions, and idempotent retry recovery.
3. Design the atomic Postgres write routine with caller identity and permission checks; preserve existing audit triggers and RLS semantics.
4. Design receipt counter allocation keyed by `fund_id` plus explicit document series; do not decide whether payment and donation share a series until the actual receipt policy is confirmed.
5. Run isolated concurrency and authorization tests across roles/tambons before any Production migration or Edge Function deployment.

No Production schema, RLS, grants, Auth settings, Edge Function, or business records were changed during this review.


### Review correction — payment void reason

A second direct inspection of the deployed Edge Function v7 source corrected the earlier finding: `void_reason` **is** included in `TABLES.payment.update`. The validation and write path are aligned for the reason field. This is not a confirmed defect. The previous bullet above is explicitly withdrawn to prevent an unnecessary code change. The remaining risks below are still subject to the stated source and database evidence.


### Source snapshot tracking update — 2026-12-16

The repository now contains the deployed Production v7 source snapshot and baseline assertions. Direct checks against the currently deployed source confirmed the snapshot's key invariants: caller JWT is used for business-table writes, active profiles are required, payment void reasons remain supported, implicit paid defaults exist for both payment and donation, and permanent delete is enabled for exactly two relationship entities. The source-safety workflow is present, but no GitHub Actions run was returned for the latest commit at review time; therefore, the committed Node test has not yet been independently confirmed by GitHub Actions.

No Production Edge Function, database schema, RLS policy, Auth setting, or business record was changed.


### Frontend status-mapping correction — 2026-12-16

The read-only legacy `V67Adapter` previously converted a missing `payment_status` to the literal `paid` for both normalized payments and donations. This invented a persisted-looking status at the presentation layer and obscured the difference between an explicit `paid` value and a missing value.

The adapter now preserves a missing status as `null`. Existing legacy aggregation compatibility remains explicit in `isSettledPayment`, which continues to treat null-status local legacy records as settled for backward compatibility; the adapter no longer rewrites the source status to `paid`. Regression assertions were added to `tests/financial-control-center.test.mjs`.

CI evidence: run 49790066088 executed 20 tests and reported 19 pass / 1 fail because an older assertion still expected the previous `|| 'paid'` mapping. That assertion was updated in commit 6429d4b7f8597f02e3653e26a69c7e2d1c0d9472. GitHub Actions did not return a new run for that follow-up commit at review time, so the corrected suite is **not yet CI-verified**. No production schema, RLS, Edge Function, or business records were changed.


### Proposed expense transition guard — 2026-12-16

An isolated pure helper now describes the proposed expense state graph in `supabase/functions/v70-sync/expense-transition.mjs`:

- `pending → approved` or `pending → rejected`
- `approved → paid`
- Direct `pending → paid`, changes out of `paid` / `rejected` / `voided`, invalid states, and no-op transitions are rejected.

The helper is deliberately **not imported or called by the deployed Edge Function**. It does not decide who may approve or pay, does not implement separation of duties, and does not write audit events. Those checks must be designed against the actual permission model and enforced in the eventual atomic database transaction. The transition graph remains a proposal pending policy confirmation.

Added `tests/v70-sync-expense-transition.test.mjs` for allowed transitions, bypass prevention, terminal-state reopening, invalid states, and no-op requests. The source-safety workflow now runs this test file as a separate CI step.

No Production schema, RLS policy, Edge Function, Auth setting, or financial/member record was changed.


### Production expense authorization map — read-only verification 2026-12-16

The current Production role helper and `v67_expenses` RLS policies were inspected without changing data or permissions.

Default role grants in `private.v67_has_permission`:
- `admin`: all permission keys.
- `executive`: includes `approvals.decide`, but does not include `expenses.update`.
- `treasurer`: includes `expenses.update`, but does not include `approvals.decide`.
- `permission_overrides` can explicitly override a key for an individual active profile; therefore, role defaults are not the complete effective permission map.

Current `v67_expenses` policies:
- INSERT: Admin, or Treasurer with `expenses.create` scoped to a non-central fund in the caller's tambon.
- UPDATE: Admin, or Treasurer with `expenses.update` scoped to a non-central fund in the caller's tambon. The policy does not check `approvals.decide`.
- SELECT: Admin, Executive, and Auditor; Treasurer only with `expenses.read` and the same fund/tambon scope.
- DELETE: Admin, or scoped Treasurer with `expenses.update`.

The deployed Edge Function accepts expense status updates without checking the previous state. It stamps `approved_by` or `paid_by` based on the requested status, but the current RLS policy does not enforce a separate approval permission or distinct approver/payer identity. Thus the current design does not establish two-person control. The generic `v67_approval_requests` table exists, but this inspection does not establish that it is wired to expense approval.

Implementation consequence: do not simply add `approvals.decide` to a UI button or assume Executive can approve expenses today. The eventual database transaction must explicitly define the approver and payer permission paths, Admin override semantics, tambon/fund boundaries, and whether `approved_by` must differ from `paid_by`. Keep existing RLS as a boundary until a reviewed migration replaces it coherently.

This was read-only metadata inspection. No Production rows, schema, RLS, grants, profiles, or Edge Function were changed.


### Proposed expense authorization guard — 2026-12-16

Added `supabase/functions/v70-sync/expense-authorization.mjs` as a pure, isolated policy helper with tests in `tests/v70-sync-expense-authorization.test.mjs`.

The proposal requires:
- approval/rejection to have the effective `approvals.decide` permission;
- the expense creator cannot approve or reject their own expense;
- payment requires effective payment permission and an existing `approved_by` attribution;
- where separation of duties is required, the payer must differ from the approver;
- an explicit Admin override requires an Admin identity and a non-empty reason, and returns `requiresAuditEvent: true`.

The helper receives permission booleans as inputs and is not itself an authorization boundary. The eventual database transaction must resolve permissions from the active profile and `permission_overrides`, enforce fund/tambon scope, preserve caller-JWT/RLS protections, and persist the override reason in immutable audit history. It is deliberately not imported by the deployed Edge Function.

CI now includes the authorization test file and triggers when either proposed expense test file changes. These are policy unit tests only; they do not prove database RLS or transaction atomicity.


### Transaction, audit, and relationship-delete findings — read-only verification 2026-12-16

Further Production metadata inspection established the following constraints for the atomic-write design:

- `v70_sync_operations` has a durable unique constraint on `(user_id, operation_key)`, while `expires_at` defaults to 30 days. The timestamp alone does not release the unique key. Do not build a cleanup/retry policy that assumes expired keys can be reused; any future archival must preserve a durable deduplication tombstone or equivalent.
- The operation ledger has a client-deny RLS policy for `anon` and `authenticated`. The current Edge Function uses its service-role client for the ledger and the caller-JWT client for business-table writes. Preserve this split in the security model, but move the operation boundary into one transaction without turning business writes into unrestricted service-role writes.
- `v67_payments` and `v67_expenses` have AFTER INSERT/UPDATE/DELETE audit triggers invoking `private.v67_audit_row()`. The trigger function is SECURITY DEFINER, uses an empty search path, takes a transaction-scoped advisory lock for the audit hash chain, and inserts the event within the business transaction. No corresponding row-audit trigger was found on `v70_donations` in the inspected trigger set; donation audit coverage must be designed before enabling its write path.
- `v67_members` currently has a DELETE RLS policy allowing Admin. Several dependent records use `ON DELETE CASCADE`, including `v67_member_funds`, `v67_member_beneficiaries`, member documents/requests, notification outbox entries, portal credentials, and portal sessions. Therefore, disabling only the Edge Function's direct DELETE option is insufficient to preserve relationship history. A safe remediation must address the parent member DELETE policy and all cascade paths together, with an approved archival/status-based replacement.
- The member-fund and beneficiary tables also have their own DELETE policies. Those policies must be reviewed together with parent deletion and the sync function; changing only one access path would leave another destructive path open.

Implementation consequence: the atomic transaction must keep business-row writes, their audit trigger events, receipt counter changes, and idempotency completion in the same commit/rollback boundary. Before implementation, add donation audit coverage and design a non-destructive member/relationship lifecycle. This inspection was read-only; no Production rows, schema, policies, grants, or functions were changed.


### Idempotency replay contract — 2026-12-16

Added an isolated pure helper at `supabase/functions/v70-sync/idempotency-contract.mjs` and regression tests at `tests/v70-sync-idempotency-contract.test.mjs`. The helper codifies the current safe replay decisions without performing database writes:

- No existing ledger row: caller may proceed to the reservation stage.
- Same user, operation key, payload hash, entity type, and operation type with `completed`: return the stored original response.
- Same key with a different hash/entity/operation: conflict.
- Matching `pending`: report in-progress; do not create a second business operation or tell the client to retry with a new key.
- Matching `failed`: reject using the stored error code; do not silently reuse the key.
- Unknown status or ownership mismatch: reject.

The test explicitly models an `expires_at` timestamp in the past and verifies that a completed key still replays its original result. This matches the inspected Production schema: `UNIQUE(user_id, operation_key)` has no time-based partial condition, and the default 30-day `expires_at` does not itself release the key.

This is a unit-tested decision contract only. It does **not** implement the atomic transaction, resolve the current pending-operation recovery gap, reserve receipt numbers, or alter the deployed Edge Function. A database-level transaction and concurrency/RLS integration tests remain required before enabling writes.
