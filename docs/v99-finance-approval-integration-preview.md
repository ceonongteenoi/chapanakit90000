# V99 Finance Approval Integration Preview

## What this adds
A small in-memory integration facade that connects:
1. Pre-approval validation
2. Immutable local draft snapshot
3. The finance approval state machine
4. Append-only in-session preview history

The integration supports a complete simulated path: draft -> submitted -> reviewed -> approved, or rejected with a reason.

## Safety boundaries
- Preview cases live only in the JavaScript session memory.
- No browser storage, real finance ledger, payment, receipt, payout, Supabase, or Production writes.
- Approval does not imply posting or payment.
- User/role identities are supplied test fixtures; this does not authenticate or authorize real accounts.
- The local snapshot check is not a cryptographic signature or server-side immutability control.
- Policy readiness still depends on committee confirmation of amount bands and authority assignments.

## Next required work before real use
- Resolve all finance policy decisions and approve amount bands per fund/type.
- Implement server-side identity, authorization, transactional state changes, idempotency and audit-chain append.
- Connect a posting gate so only approved and unchanged revisions can be posted.
- Add controlled correction/void/reversal workflow and month-end reconciliation.
