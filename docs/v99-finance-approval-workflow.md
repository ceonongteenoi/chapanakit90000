# V99 Finance Approval Workflow — Preview Contract

## Scope
This is a pure state-machine contract and a UI preview only. It is not connected to payment or expense creation, does not change existing ledger rows, and does not write to Supabase. No Production migration, RLS, Edge Function, or record change is included.

## Proposed workflow
1. Creator creates a draft and submits it.
2. Treasurer (or admin) performs the first review.
3. Executive (or admin) performs the final approval.
4. Creator cannot review or approve their own case. Reviewer cannot approve the same case.
5. Rejection requires a reason; terminal approved/rejected cases cannot be transitioned again.

## Important activation gates
- Confirm who is authorized to approve and whether separate thresholds or fund-specific approval rules exist.
- Add durable server-side approval records and append-only event history.
- Enforce role checks, separation of duties, idempotency, and state transitions inside one database transaction/RPC.
- Gate receipt issuance, ledger posting, and expense payout on final approval.
- Add integration tests with distinct user identities and RLS policies in an isolated database.
- Only after explicit approval may a migration/function be deployed.

## Current status
The code in `src/finance/approval-workflow.mjs` is a testable business-rule contract. The UI identifies the workflow as a Preview design and does not represent it as active approval enforcement.
