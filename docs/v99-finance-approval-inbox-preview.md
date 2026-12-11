# V99 Finance Approval Inbox Preview

## Scope
This phase adds a role-filtered, read-only Approval Inbox Preview to the finance area. It uses clearly labelled, deterministic demo cases only.

## Preview behavior
- Role views: creator, treasurer, executive approver, and administrator.
- Search by reference, description, fund, creator, and transaction kind.
- Filter by workflow status.
- Inspect transaction metadata and an append-style sample history.
- Show review/approval eligibility as a preview hint, including creator/reviewer separation-of-duties checks.
- Show aggregate status counts independently of the currently selected role.

## Explicit non-production boundary
- Demo records are hard-coded preview fixtures, not real financial records.
- No Supabase reads or writes are performed by this inbox.
- No receipt, ledger, payout, or audit mutation is triggered.
- The role selector is a UI simulation, not an authentication or authorization control.
- The inbox does not yet submit, review, approve, or reject records.

## Next activation gates
1. Confirm actual role mapping and who may act for each fund.
2. Decide thresholds, dual approval requirements, and delegation/absence rules.
3. Persist cases and immutable history server-side.
4. Enforce role checks, separation of duties, idempotency, and state transitions in one transactional server-side operation.
5. Block ledger posting, receipt issuance, and expense payout until final approval.
6. Add integration tests for RLS and concurrency before any production deployment.
7. Obtain explicit approval for each production schema/function/deployment change.
