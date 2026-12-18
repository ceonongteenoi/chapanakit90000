# V101.19 — Approval Queue Integration Gap Audit

## Scope

Repository-only inspection of the approval-request schema/trigger, the current v70-sync source snapshot, and the frontend source. This is an integration-gap audit, not a claim that the approval queue itself is insecure.

No Supabase data, schema, RLS, Auth, Storage, secrets, or deployed Edge Functions were changed. No Vercel Preview or Production deployment was created.

## Existing controls verified in source migrations

The migration `20261216031204_v10115_approval_guard_admin_takeover_audit_v2.sql` defines a database trigger for `v67_approval_requests` that:

- Requires an active authenticated profile.
- Requires `requested_by` to equal the authenticated actor on insert.
- Requires new requests to start as pending and undecided.
- Restricts request creation to Admin, Registrar, Treasurer, or Collector.
- Restricts assignment/reassignment to Admin and verifies the assignee has effective `approvals.decide`.
- Prevents the requester from approving/rejecting their own request, including Admin.
- Requires effective `approvals.decide` permission for a decision.
- Requires non-admin approvers to be the assigned approver.
- Requires a reason for Admin takeover when the Admin is not the assigned approver.
- Stamps `decided_by` and `decided_at` from database-authenticated context.
- Prevents identity-field edits and DELETE through the approval workflow.
- Writes approval changes through the existing audit trigger.

These are valuable database controls and should be preserved.

## Integration gaps found in the reviewed application source

### 1. Approval queue is not the same as a financial state transition

The current v70-sync entity map contains business entities such as `expense`, `claim`, and `payment`, but does not expose `approval_request` as a supported Sync entity.

The generic expense and claim update paths accept status fields directly. They do not create and await a matching approval request before writing `approved` or `paid`.

The payment void path validates a non-empty reason and stamps void attribution, but the generic write path does not establish that an approved `payment_void` request exists for that exact payment.

### 2. Frontend workflow linkage is not verified

The inspected frontend includes the approval-request table in Admin Intelligence read-only counts. That is not evidence of a functional approval inbox, nor evidence that a decision is applied atomically to its underlying expense, claim, or payment.

No reviewed frontend write call site was found that creates or decides approval requests as part of the business transaction. The generic v70 Sync transport itself is not called by business forms.

### 3. Approval decision and financial mutation must be atomic

Even if a UI first marks an approval request approved and then separately changes an expense/claim/payment row, the two writes can diverge if one succeeds and the other fails.

The target design must make the decision and its corresponding business-state transition one database transaction, with the same authenticated actor, permission resolution, fund/tambon scope, idempotency key, and audit history.

## Required design before implementation

1. Define which actions require approval: expense approval, claim approval, payment void, and any other organization-approved action.
2. For each action, define who may request, who may be assigned, who may decide, and who may execute payment/disbursement.
3. Decide whether a requester may be assigned to another eligible approver (they must never decide their own request).
4. Require a pending approval request matching exact entity type, entity ID, action, and business payload/version before a protected transition.
5. Consume the approval decision exactly once; prevent replay against a different entity or later state.
6. Apply approval decision, business transition, actor attribution, audit event, and idempotency result atomically.
7. Keep Admin takeover behavior auditable and preserve the standing Admin capability while preventing self-approval.
8. Provide read-only queue views separately from the trusted decision/write operation; do not let browser-supplied status values bypass the database transition.
9. Add real PostgreSQL integration tests for assigned approver, self-approval, Admin takeover reason, stale request, duplicate decision, mismatched entity/action, transaction rollback, and concurrent execution.

## Regression baseline

The accompanying test checks that:
- the migration retains the self-approval and assigned-approver safeguards;
- the current Sync source does not silently gain an approval-request CRUD entity;
- generic financial status updates remain separate from the approval-request trigger until an atomic integration is implemented;
- the frontend remains read-only for the approval-request queue unless a verified workflow is added.

These tests describe the current safe boundary; they do not claim that the financial workflow is complete.

## Release status

**Approval infrastructure exists, but financial integration is not production-ready.** No production write path, database migration, or UI approval workflow is enabled by this audit. Policy decisions and atomic PostgreSQL implementation remain release gates.
