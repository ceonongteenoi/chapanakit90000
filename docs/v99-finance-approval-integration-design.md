# V99 Finance Approval Integration Design — Draft

## Objective
Define the policy gates required before connecting the approval workflow to real income, expense, receipts, ledger posting, or payouts. This is a design and test artifact only.

## Existing application role IDs
The current application declares these role IDs in `index.html`: `admin`, `executive`, `treasurer`, `registrar`, `collector`, `auditor`, and `member`. This design reuses those IDs; it does not create or modify accounts or permissions.

## Proposed responsibility matrix (not active authorization)

| Existing role | Proposed finance responsibility | Boundary |
|---|---|---|
| collector — เจ้าหน้าที่จัดเก็บเงิน | Prepare/record income for submission | Cannot review or finally approve its own entry |
| treasurer — เหรัญญิก | Financial review; prepare permitted expenses | Cannot be final approver of the same case |
| executive — กรรมการบริหาร | Final approval after review | Cannot be creator or reviewer of the same case |
| admin — ประธาน/ผู้ดูแลระบบ | System administration; potential delegated review/approval | Must use separate identities across stages; emergency override requires a separately confirmed policy |
| auditor — ผู้ตรวจสอบ/กรรมการ | Read-only oversight | No create, review, final approval, or payout |
| registrar/member | No routine finance approval | Existing non-finance duties remain unchanged |

The existing application currently gives the admin broad permissions. The matrix above is a proposed workflow boundary, not a change to current RBAC. A named admin may not act twice on one case; any exceptional override needs a reason and independent audit evidence.

## Workflow proposal
1. Draft — created by an individually authenticated staff account.
2. Submitted — creator submits; source fields and supporting evidence are frozen/versioned.
3. Reviewed — designated reviewer confirms fund, amount, evidence, payee, date, and accounting category.
4. Approved — a different designated final approver approves.
5. Posted/receipted/paid — a separate downstream action is enabled only after the relevant approval gates are satisfied.
6. Rejected/returned — requires a reason; changes create a new revision/history event, never overwrite history.

## Fund scope
- `four-tambon`: ฌาปนกิจ 4 ตำบล
- `lad-bua-khao`: กองทุนสวัสดิการลาดบัวขาว

Do not assume the two funds share the same thresholds, delegated approvers, expense categories, or payout rules.

## Decisions intentionally left unset
The companion module `src/finance/approval-policy.mjs` contains a decision register. Every unresolved value is explicitly `null` and `needs_confirmation`; no monetary threshold or approval count is invented. Items include:
- reviewer and final approver positions per fund;
- income and expense limits per fund;
- one-person vs dual approval by amount band;
- admin emergency override and delegation/absence;
- voids, refunds, amendments, and split-transaction controls;
- when receipts are numbered, ledger entries posted, and payouts released;
- approval SLA and reminders.

## Non-negotiable controls for eventual integration
- One personal Auth identity per actor; no shared logins.
- Server-side authorization from the active profile and fund scope; never trust the UI role selector.
- Check the actor's role, fund assignment, case state, amount band, and separation of duties inside one database transaction.
- Use idempotency keys and optimistic version checks to prevent duplicate or stale approvals.
- Append-only event history with actor, timestamp, request ID, prior/new state, and reason; no client-supplied actor identity or audit hash.
- Approval must bind to a specific immutable transaction revision. Any material edit invalidates previous approvals and restarts the workflow.
- No receipt issuance, ledger posting, or payout before the corresponding policy gate.
- Admin override, if approved, must be separately permissioned, reasoned, independently reviewed, and audited.
- Do not split related transactions to bypass approval thresholds.
- Reconcile approved amount/payee/fund against the exact amount/payee/fund sent to payout.

## Activation readiness
`getFinanceApprovalPolicyReadiness()` must report ready only when every decision is explicitly confirmed. Today readiness is intentionally false. The module is not imported by Production code and does not enforce authorization.

## Production boundary
No Supabase schema, RLS, RPC, Edge Function, ledger record, receipt, payment, or Production deployment is changed by this phase. A later implementation requires explicit approval for each Production action.
