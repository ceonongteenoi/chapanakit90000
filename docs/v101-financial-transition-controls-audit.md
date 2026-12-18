# V101.18 — Financial Transition Controls Audit

## Scope and evidence boundary

Repository-only review of the current `v70-sync` source, its pure policy helpers, and the previously completed read-only Production RLS review. This document is an audit record, not a production authorization change.

No Supabase rows, schema, migrations, RLS, Auth, Storage, secrets, or deployed Edge Functions were changed. No Vercel Preview or Production deployment was created.

## Findings

### 1. Expenses

- The source currently accepts the expense status enum `pending`, `approved`, `paid`, `rejected`, and `voided`.
- The generic update path stamps `approved_by` when the requested status is `approved`, and `paid_by` when it is `paid`. It does not first prove that the previous status permits the requested transition.
- `expense-transition.mjs` defines the proposed forward graph `pending -> approved|rejected` and `approved -> paid`, but the helper is not imported by `index.ts`.
- `expense-authorization.mjs` proposes approval permission, creator/approver separation, payment permission, and an auditable Admin override. It is a pure helper only; it does not resolve effective permissions or enforce database scope.
- The previously reviewed Production UPDATE policy permits Admin or scoped Treasurer with `expenses.update`; it does not separately require `approvals.decide`. Role defaults and permission overrides must be resolved together before changing this policy.

**Risk:** a valid enum value is not proof of a valid state transition or of the actor's authority to approve/pay.

### 2. Claims / welfare disbursements

- The generic update path accepts the claim status enum `draft`, `submitted`, `under_review`, `approved`, `rejected`, `paid`, and `cancelled`.
- It stamps approval/payment timestamps when the requested state is `approved` or `paid`, but no claim transition graph or dedicated approval/payment authorization helper is wired into this generic update path.
- The intended claim lifecycle, approval roles, payment authority, cancellation/reopening rules, and separation-of-duties requirements have not been confirmed as a single authoritative policy.

**Risk:** status and timestamp fields can imply a completed decision or disbursement without a verified transition contract.

### 3. Payments and donations

- Generic status updates are blocked from setting `payment_status = refunded`; refunds are expected to use a dedicated workflow linked to the original collection.
- The pure refund proposal currently supports full refunds only and requires same-fund linkage, a reason, refund permission, and an atomic audit event. It is not a deployed refund workflow.
- The generic path still needs a verified transition policy for other payment states, including when a paid collection may be voided and what accounting/audit evidence is required.
- A pending or indeterminate Sync operation must not be treated as proof that money was received or that a receipt is final.

**Risk:** a status-only refund or void can disconnect accounting history from the original collection.

## Required target controls before implementation

1. Define one authoritative transition table for each financial entity. Do not infer business rules from the list of allowed enum values.
2. Resolve effective permissions from the active database profile and permission overrides inside the trusted database operation; never trust a role or permission supplied by the browser.
3. Enforce fund and tambon scope in the same trusted operation.
4. Enforce separation of duties where the organization approves it. At minimum, explicitly decide whether a creator may approve their own expense/claim and whether the approver may also pay it.
5. Stamp actor IDs and timestamps from the authenticated server context, not caller payload.
6. Persist the business-state change, operation/idempotency record, receipt/disbursement reference, and audit event atomically. If any part fails, all parts must roll back.
7. Keep financial history append-only where possible. Use audited void/reversal/refund records rather than hard deletion.
8. Add database integration tests for concurrent requests, replay, RLS scope, permission overrides, duplicate payment, and indeterminate retries. Pure Node tests are not sufficient evidence for transactionality or RLS.

## Decisions still required

- Expense approver role(s), payment role(s), and whether the same person may approve and pay.
- Whether Admin may override separation of duties, and the mandatory reason/audit fields for such override.
- Claim approval/disbursement roles and state transitions.
- Whether partial refunds are allowed; if so, the accounting and receipt policy.
- Whether a void is allowed after settlement, and whether it must be represented as a reversal rather than mutation.

## Release status

**Not production-ready.** This audit does not wire the existing helpers, change authorization, deploy an Edge Function, or authorize real financial transactions. Implementation must follow an approved policy and be tested in an isolated database before any Production rollout.
