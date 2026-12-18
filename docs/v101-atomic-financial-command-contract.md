# V101.20 — Atomic Financial Command Contract

## Purpose and status

This document specifies the target database-owned transaction boundary for financial commands. It is a design contract only. It does not create a migration, RPC, Edge Function release, UI workflow, or permission change.

No Supabase project changes, data writes, migrations, RLS/Auth changes, Edge Function deployments, Vercel Preview, or Production deployments were performed.

## Current verified baseline

- The current `v70-sync` source first inserts a `pending` row into `v70_sync_operations`, then performs the business-table write through a separate client/request, then finalizes the operation ledger in another request. These are separate transactions.
- A ledger-finalization failure after a successful business write can leave an indeterminate outcome. A retry with a new key risks duplicating a financial action.
- The approval-request trigger protects requester identity, pending-only creation, self-approval, assigned approver decisions, Admin takeover reason, and database-stamped decision attribution.
- The approval request row does not currently carry a verified business-payload hash/version binding in the inspected schema.
- The frontend's current Sync adapter is not wired into the business forms. No real financial write workflow is enabled through that adapter.

## Target architecture

Use one database-owned command for each sensitive business action. A command must perform authorization, idempotency reservation, approval validation/consumption when required, business-row transition, receipt/disbursement allocation when applicable, audit event, and final operation result in one PostgreSQL transaction.

The caller must use its authenticated user JWT. Do not use a service-role client for the business mutation. The database must derive the actor from `auth.uid()`; never accept actor ID, role, permission, approved_by, paid_by, voided_by, decided_by, or timestamps as trusted caller fields.

### Command envelope

Required logical inputs:

- `operation_key`: caller-generated stable idempotency key, 8–128 allowed characters.
- `command_type`: narrow allowlisted action name, not an arbitrary table name or CRUD operation.
- `entity_id`: target business row ID for an update/decision.
- `expected_version` or equivalent expected prior state: optimistic concurrency guard.
- `payload`: action-specific allowlisted fields only.
- `approval_request_id`: required only for actions whose approved policy requires an approval.

The database computes a canonical payload hash. The same `(actor_id, operation_key)` with the same command and payload returns the stored final result; reuse with a different command/payload returns a conflict. A pending/indeterminate operation must return its original operation reference and must never encourage a retry with a new key.

### Transaction sequence

All steps below occur inside one PostgreSQL transaction:

1. Require non-null `auth.uid()` and an active profile. Resolve role, permission overrides, and effective permissions from database rows at execution time.
2. Validate the command allowlist, payload shape, entity ownership/scope, fund/tambon scope, and expected prior state.
3. Reserve or lock the idempotency record under a unique `(actor_id, operation_key)` constraint. Serialize concurrent replays using a row lock or transaction-scoped advisory lock derived from that pair.
4. Lock the target business row with `SELECT ... FOR UPDATE`; verify the expected state/version before any mutation.
5. If approval is required, lock the exact pending approval request. Verify entity type, entity ID, action, requester/approver rules, assigned approver, effective `approvals.decide`, and the hash/version of the approved business payload. Consume the approval exactly once in the same transaction.
6. Apply only the one permitted state transition. Derive attribution and timestamps from database context.
7. For settlement, allocate receipt/disbursement identifiers using the fund-scoped transactional sequence contract. Never accept a final receipt number from the browser.
8. Insert the immutable audit event and store the complete final command response in the idempotency record.
9. Commit. Any error at any step rolls back the approval decision, business mutation, receipt allocation, audit event, and idempotency completion together.

## Required action-specific contracts

| Command | Required precondition | Atomic effect |
|---|---|---|
| `expense.submit` | Authorized creator; valid fund scope | Insert pending expense and audit event |
| `expense.approve` | Pending expense; eligible approver; not requester | Consume matching approval and set approved attribution |
| `expense.reject` | Pending expense; eligible approver; not requester | Consume matching approval and record rejection reason |
| `expense.pay` | Approved expense; separate payment permission; policy-compliant separation of duties | Mark paid, set payer attribution, allocate disbursement reference, audit |
| `claim.submit` | Member/claim eligibility and scoped registrar permission | Insert submitted claim and audit event |
| `claim.approve` | Submitted/under-review claim; approved amount within policy | Consume matching approval and set approved amount/attribution |
| `claim.reject` | Submitted/under-review claim; eligible approver | Consume matching approval and record reason |
| `claim.disburse` | Approved claim; payment authority; not previously disbursed | Mark paid, set payer attribution, allocate disbursement reference, audit |
| `payment.void` | Original collection is eligible to void; reason required; approval policy satisfied | Mark original voided and record actor/time/reason plus audit |
| `payment.refund` | Settled original; permitted amount; refund policy satisfied | Create linked refund/reversal record; never rewrite receipt history |

This table is a technical target, not an assertion that the organization has approved these role assignments or transition policies.

## Approval payload binding

The existing approval-request schema stores entity type, entity ID, action, requester, assignee, status, and decision attribution, but the inspected schema has no explicit approved-payload hash/version. Before enabling financial approval, a migration must add a tamper-resistant binding to the exact amount, fund, payee/member, and relevant business version being approved.

A request must become stale if the underlying business payload/version changes after submission. It must not authorize a different amount, payee, fund, or entity. Do not solve this by trusting a browser-provided hash.

## Security constraints

- Prefer a `SECURITY INVOKER` database function so the caller's RLS remains in force. Do not introduce `SECURITY DEFINER` as a shortcut around missing policies.
- If a narrowly scoped `SECURITY DEFINER` helper is proven unavoidable, keep it in the non-exposed `private` schema, explicitly revoke PUBLIC/anon/authenticated execution as appropriate, check `auth.uid()` and active profile inside it, pin `search_path`, and document exactly which privilege it needs.
- Do not expose service-role credentials to the browser or use service-role access to perform business writes.
- Do not allow generic caller-selected table/column CRUD for sensitive financial state changes.
- Keep historical financial records append-only. Use linked void/reversal/refund events instead of hard deletion.
- Do not let Admin self-approve their own request. Admin takeover of another person's request must retain the existing reason and audit controls.
- Admin's broad operational authority must not silently bypass audit, idempotency, fund separation, or immutable history.

## Failure and retry semantics

- Validation/authorization failure: no business row, approval row, receipt, audit event, or completed ledger change.
- Duplicate request with same key and same payload: return the original stored result; no second mutation.
- Same key with different payload/command: conflict.
- Concurrent identical requests: one transaction wins; the other returns the winner's stored result or a retryable in-progress response tied to the same key.
- Any database exception: full rollback.
- Network loss after commit: client retries with the same key and receives the committed result.
- Never infer "failed" from a timeout. Reconcile by operation key and authorized business-row read.

## Verification gate before implementation

1. Approve the business policy for expense, claim, void, refund, and payout transitions.
2. Confirm role and permission names, including effective permission override behavior.
3. Confirm approval requirements and separation-of-duties rules for each action.
4. Design the schema additions for operation payload hash/version, approval payload binding, and receipt/disbursement series.
5. Implement the transaction in a new migration and a single database command, after a local disposable database is available without additional cost.
6. Add PostgreSQL integration tests for RLS, permission overrides, stale approvals, replay, concurrency, rollback, fund/tambon isolation, and receipt allocation.
7. Run Supabase security advisors and read-only verification queries.
8. Wire the frontend only to the verified command; remove generic direct status writes.
9. Deploy first to a no-cost isolated test environment. Do not use the real Production project for iterative schema experiments.

## Explicit non-goals

- No current status changes to production data.
- No schema or migration added in this PR.
- No assumptions about partial refunds, exact approval roles, or whether the same person may approve and pay.
- No automatic receipt renumbering or historical receipt mutation.
- No paid Supabase branch or service.
- No Vercel Preview, Merge, or Production deployment.

## Release status

**Design only; not production-ready.** The transaction contract must be backed by actual PostgreSQL integration tests and an approved policy before implementation.
