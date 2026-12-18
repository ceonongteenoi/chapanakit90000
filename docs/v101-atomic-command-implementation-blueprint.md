# V101.27 — Atomic Financial Command Implementation Readiness

## Status and scope

Repository-only implementation blueprint based on the current `main` migration and Edge Function sources. This is not an executable migration or a deployable command. It deliberately does not guess approval roles, fund coverage, receipt-series partitioning, or separation-of-duties policy.

No Supabase project changes, data writes, schema/RLS/Auth changes, Edge Function deployments, Vercel Preview, or Production deployments were performed. No paid resources are required or introduced.

## Verified schema constraints

### 1. The existing Sync ledger is not directly writable by an authenticated INVOKER RPC

The migration `20261201042513_v70_sync_operations_ledger.sql` defines `v70_sync_operations` with a unique `(user_id, operation_key)`, payload hash, status, response, and expiry. However, it revokes all table privileges from `anon` and `authenticated`, and grants all only to `service_role`.

Implication: a `SECURITY INVOKER` RPC cannot insert/update this ledger under the caller's normal grants. Reusing it requires a deliberately designed privileged boundary; simply moving the current service-role ledger calls into a browser-facing RPC is not possible.

Implementation decision required:
- either add a purpose-built command ledger with RLS/privileges designed for the atomic RPC, or
- use a narrowly scoped `SECURITY DEFINER` command that owns only the ledger/transition privileges it needs.

Do not grant broad table access to authenticated users merely to make the RPC compile.

### 2. Approval is not bound to the approved business payload

The current `v67_approval_requests` schema stores entity type/id, action, requester, assignee, status and decision attribution. It has no approved payload hash or expected business version.

The existing approval trigger protects requester identity, pending-only creation, self-approval, assigned approver decisions, Admin takeover reason, immutable identity fields, and database-stamped decision actor/time. Preserve these controls.

Before financial approval can authorize a mutation, the database must bind the request to a canonical server-computed representation of the exact business version and material fields (including fund, amount, payee/member and action-specific data). A changed payload must make the request stale. A browser-supplied hash is not authoritative.

### 3. Current audit history is already transaction-triggered and immutable

The current row-audit trigger writes an audit event after INSERT/UPDATE/DELETE, derives actor from `auth.uid()`, serializes the hash chain under a transaction advisory lock, and inserts the event in the same database transaction as the row mutation. Later migrations revoke direct authenticated INSERT and direct execution of the trigger function; an immutable trigger blocks audit UPDATE/DELETE.

Implementation implication: the command should rely on the existing row triggers for covered tables and verify their execution in PostgreSQL integration tests. Do not add a second manual audit event for the same row mutation unless it is a distinct command-level event with a defined purpose. Any audit trigger failure must roll back the financial command.

### 4. Fund and tambon scope is not fully normalized

The current fund table has `tambon_id` and `is_central`, but no verified fund-to-many-tambons mapping table. Existing payment RLS permits a central fund when the member is within the actor's local tambon; that does not prove the organization's complete central-fund coverage policy for every command or every role.

Do not infer a fund's coverage from prototype labels, F1–F5, member-code prefixes, receipt designs, or opening-balance examples. A canonical fund coverage rule and Treasurer assignment scope must be approved before command authorization is implemented.

### 5. Receipt numbering cannot be made fund-scoped by the current constraints alone

- `v67_payments.receipt_no` is globally UNIQUE.
- `v70_donations.receipt_no` is nullable text without a matching unique constraint.
- The current Sync path accepts a caller-supplied receipt number.

Do not change these constraints or allocate numbers until the organization confirms whether payments and donations share one series or use separate series, and provides the approved per-fund numbering procedure. Historical receipts must never be renumbered.

## Recommended command boundary

Implement a small allowlisted set of database commands, not generic table/column CRUD:

- `expense.submit`, `expense.approve`, `expense.reject`, `expense.pay`
- `claim.submit`, `claim.approve`, `claim.reject`, `claim.disburse`
- `payment.void`, `payment.refund`

These names are technical candidates, not policy approval. Keep welfare-fund collection-only; do not add a welfare application command.

Each command should accept only:
- a stable idempotency key;
- a command name from a fixed allowlist;
- the target row ID when applicable;
- an expected row version or expected prior state;
- action-specific business fields;
- an approval request ID only when policy requires one.

The database derives actor identity, role, effective permission, timestamps and attribution. The caller cannot submit `approved_by`, `paid_by`, `voided_by`, `decided_by`, role, permission, or final receipt number as trusted values.

## Security boundary decision

A plain `SECURITY INVOKER` RPC is preferable only if all required underlying table grants and RLS policies can enforce the command and prevent callers from bypassing it with direct PostgREST updates.

The current schema has authenticated table-level write grants and RLS paths for some financial status columns. Therefore, adding an INVOKER RPC alone would not establish an exclusive trusted command boundary.

Before enabling commands, choose and test one of these models:

1. **Column-privilege model:** revoke direct authenticated writes to protected financial status/attribution fields and ensure all other direct grants are narrowly scoped. The command must have a safe way to perform protected transitions without broadening browser privileges.
2. **Narrow SECURITY DEFINER model:** expose only specific command functions to authenticated users; pin `search_path`; derive actor from `auth.uid()`; check active profile, effective permission overrides, fund/tambon scope, approval binding and separation of duties inside the function; use no caller-selected SQL/table/column names; keep ownership and grants minimal; revoke PUBLIC/anon execution. Direct table writes to protected fields must still be blocked.

Do not ship either model until PostgreSQL tests prove that a user cannot bypass the command through direct table APIs, including as Admin. Admin's broad operational authority does not bypass immutable audit, idempotency, fund boundaries, or separation-of-duties rules.

## Atomic transaction sequence

One database transaction must:
1. Require authenticated `auth.uid()` and an active profile.
2. Resolve effective permissions from current database state (including explicit overrides).
3. Validate the allowlisted command, exact payload, target fund/member scope and expected prior state.
4. Reserve/lock the idempotency key under a unique actor/key constraint; same key + same canonical payload replays the stored result; same key + different payload conflicts.
5. Lock the business row and any approval request using `FOR UPDATE`.
6. Verify approval entity/action/requester/assignee/decision/payload binding and consume it exactly once when required.
7. Apply exactly one permitted state transition; derive actor/time fields inside the database.
8. Allocate a receipt/disbursement reference only after the numbering policy is approved.
9. Allow existing row-audit triggers to append immutable audit history in the same transaction.
10. Store the final response in the idempotency record and commit.

Any error must roll back the approval decision, business mutation, number allocation, audit event and command result together.

## Required PostgreSQL test matrix

- unauthenticated and inactive profile rejection;
- effective permission allow, explicit deny and Admin behavior;
- Admin broad access while preserving audit and self-approval prohibition;
- Treasurer fund/tambon scope, including central funds and cross-tambon denial;
- requester cannot decide own approval; only assigned approver or reasoned Admin takeover can decide;
- approval payload mismatch and stale version rejection;
- duplicate key/same payload replay without a second mutation;
- duplicate key/different payload conflict;
- concurrent identical commands serialize to one business mutation;
- forced failure after approval decision or row update rolls back all changes;
- audit trigger failure rolls back the financial command;
- direct PostgREST attempts cannot bypass protected transitions;
- historical receipt identifiers remain unchanged; new allocation follows the approved series policy.

## Explicit blockers before an executable migration

1. Approve which actions require approval.
2. Approve requester, assignee, decider and executor roles for each action, including whether a separate person must pay/disburse.
3. Approve the exact fund-to-tambon coverage and Treasurer assignment model.
4. Approve payment-void and refund rules, including partial refunds if applicable.
5. Approve whether payment and donation receipt series are shared or separate per fund, plus starting-number and reset rules for new series.
6. Confirm that a no-cost isolated PostgreSQL test environment is available. Do not use Production for iterative schema experiments.

## Release gate

This blueprint is intentionally documentation and source-test only. It does not authorize a schema migration, RLS change, function deployment, business-data write, Merge, Vercel Preview, or Production deployment. Do not enable financial writes until the blockers are resolved and the complete PostgreSQL test matrix passes.
