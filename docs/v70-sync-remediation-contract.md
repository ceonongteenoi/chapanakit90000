# v70-sync remediation contract and test plan

Status: design specification only. Not deployed and not wired to Production.

This document defines the next implementation contract for the financial and relationship-record write path. It is based on the currently deployed v70-sync v7 source and read-only Production schema/RLS inspection. Any policy marked "proposed" must be approved before implementation.

## 1. Confirmed behavior to preserve

- JWT verification remains enabled.
- Resolve the caller with Supabase Auth and require an active profile.
- Business writes must continue to respect the caller's RLS scope. Do not replace this with unrestricted service-role writes.
- The sync-operation ledger remains inaccessible to browser roles.
- Payment voiding requires a non-empty `void_reason`; the deployed v7 allowlist already accepts this field.
- Payment and donation inserts currently default to `paid` when the payload omits `payment_status`; the database columns also default to `paid`.
- Expense status values currently include `pending`, `approved`, `paid`, `rejected`, and `voided`.
- Permanent deletion is currently enabled in the function configuration for `member_fund` and `beneficiary`, subject to RLS.
- Existing payment/expense audit triggers must remain active and must not be bypassed.

## 2. Proposed write-path contract

### 2.1 Payment and donation settlement

Do not treat successful form submission as proof that money was received.

Proposed behavior:
- A new payment/donation that has not been verified as received is stored as `pending`.
- A row may be stored as `paid` only when the caller's workflow explicitly confirms receipt and the caller is authorized for that action.
- A receipt representing confirmed collection must not be issued for a pending item.
- Existing records and historical statuses are not rewritten by this change.
- If an existing collection workflow intentionally records only completed cash receipts, retain its explicit paid action rather than relying on an implicit default.

Open implementation decision: whether the database default itself should change from `paid` to `pending`, or whether every trusted caller must provide an explicit status. Choose only after all current callers and migration/backfill implications have been mapped.

### 2.2 Expense state machine

Proposed transition guard (to be validated with the organization's approval policy):

| Current state | Requested state | Proposed result |
|---|---|---|
| pending | approved | Allow only actor with approval permission; record approver |
| pending | rejected | Allow only actor with approval permission; record decision/reason |
| pending | paid | Reject; approval must happen first |
| approved | paid | Allow only authorized payer; record payer |
| approved | rejected | Reject; require a formal reversal/correction path |
| paid | any different state | Reject direct mutation; use audited reversal/void workflow |
| rejected | any active state | Reject direct mutation; use a new expense/correction workflow |
| voided | any active state | Reject direct mutation; create a new audited record if needed |

Proposed separation-of-duties rule: when policy requires two-person control, `approved_by` and `paid_by` must differ. Admin override, if allowed, must require a reason and write an immutable audit event. Do not assume that UI role labels alone are sufficient; enforce permission and prior-state checks server-side/in the database transaction.

### 2.3 Relationship records and delete semantics

Proposed behavior:
- Disable permanent delete for `member_fund` and `beneficiary` in the sync function.
- End a membership/fund relationship by changing its supported status and/or effective dates, rather than erasing the relationship history.
- Correct a beneficiary through an audited update or a superseding record; preserve the prior value in audit history.
- Before removing DELETE RLS policies, verify that no approved data-cleanup workflow depends on them. Apply the same rule to direct table access and Edge Function access.

### 2.4 Atomic idempotent write

The desired operation must execute in one database transaction:

1. Authenticate the caller and validate the request shape.
2. Reserve `(user_id, operation_key)` and bind it to a canonical payload hash.
3. If the same key and same hash already completed, return the stored original response.
4. If the same key is reused with a different hash, return a conflict.
5. If an identical operation is still executing, wait/serialize or return a retryable in-progress response without creating a second business row.
6. Evaluate caller permission, fund/tambon scope, current row state, and separation-of-duties rules.
7. Allocate a receipt number inside the same transaction when the operation is a receipt-bearing collection.
8. Write the business row; allow existing audit triggers to execute in that same transaction.
9. Store the final response and mark the idempotency operation complete.
10. Commit once. Any failure rolls back the operation reservation, receipt counter increment, business row, and audit event together.

The implementation must not leave a permanently ambiguous pending operation after the business row has committed. The same operation key must not become reusable merely because a retention timestamp passed. Any ledger archival/deletion process must preserve a durable uniqueness/tombstone strategy.

## 3. Receipt allocation contract

- Scope the counter by the verified `fund_id` and an explicit `document_series`.
- Allocate atomically under concurrency (for example, a transactionally locked counter row).
- Never accept a caller-generated final receipt number as authoritative.
- Do not renumber existing receipts.
- Do not decide whether donations and payments share a series until the actual receipt samples and operational policy explicitly establish that.
- The existing global UNIQUE constraint on `v67_payments.receipt_no` must be reconciled with per-fund numbering before enabling writes.
- Any uniqueness change must preserve all existing rows and be checked for duplicate numbers under the proposed composite scope.

## 4. Required automated tests

### Payload validation
- Payment void with non-empty reason is accepted by validation.
- Payment void with missing/blank reason is rejected.
- A reason supplied for a non-void update is rejected.
- Ordinary payment update does not clear or rewrite an existing void record unexpectedly.
- Payment/donation insert without an explicit settlement state follows the approved default policy.

### Expense transitions and authorization
- Pending-to-paid is rejected.
- Pending-to-approved requires the approval permission.
- Approved-to-paid requires payment permission and a valid approved prior state.
- Separation-of-duties is enforced where policy requires it.
- A Treasurer cannot update a fund outside the caller's tambon/fund scope.
- A role with read permission only cannot write.
- Paid/rejected/voided records cannot be silently rewritten to active states.

### Relationship history
- Sync DELETE for member_fund and beneficiary is rejected.
- Status/end-date change is retained with an audit event.
- Direct table DELETE remains blocked after the policy migration.
- Admin correction requires an explicit reason and produces an audit event.

### Idempotency and transaction behavior
- Same actor + same key + same payload returns the original response and creates exactly one business row.
- Same actor + same key + different payload returns conflict.
- Two concurrent identical requests create one row and one receipt number.
- A failure after receipt allocation rolls back the counter increment.
- A failure after business-row insertion rolls back the business row, audit event, and operation record.
- A retry after simulated network loss returns the committed original response.
- Expiry/archival does not permit key reuse to create a duplicate.

### Receipt concurrency and scope
- Concurrent writes in one fund/series receive unique sequential numbers.
- Two funds may independently start their own sequence at the configured start.
- Different document series remain independent when policy specifies separate series.
- Existing receipt numbers remain unchanged.
- The payment table's uniqueness constraint matches the final allocation scope.

## 5. Test levels and evidence required

- Unit tests cover validation and transition functions.
- Database integration tests use isolated test data and real Postgres transactions.
- Concurrency tests must run multiple concurrent database sessions; mocked tests are not proof of atomicity.
- RLS tests must execute with representative authenticated users/roles and verify both allowed and denied cases.
- Before production rollout, run a read-only duplicate/constraint preflight, review Supabase security advisors, and capture a rollback plan.
- A green frontend CI run alone does not prove database transaction safety or RLS correctness.

## 6. Rollout gates

No Production migration or Edge Function deployment until all are true:
1. Canonical function source is version-controlled in the repository and matches the deployed source before edits.
2. The migration and function change are reviewed together.
3. Integration, concurrency, idempotency, and RLS tests pass.
4. Receipt-series policy is confirmed against the supplied real receipt formats.
5. A backup/restore and rollback plan is verified.
6. The user explicitly authorizes Production changes.

No Production data, schema, RLS, Auth settings, or Edge Function was changed while writing this specification.
