# V99 Finance Authority Assignment & Delegation — Draft

## Purpose
Define a testable preview contract for assigning finance approval authority by fund, transaction type, approval stage, and effective period. It is not connected to user accounts or Production authorization.

## Assignment fields
- `principalId`: opaque authenticated account identifier (no names or credentials).
- `role`: proposed role ID from the existing application role set: treasurer, executive, admin.
- `fund` and `transactionType`: exact scope; no implicit cross-fund authority.
- `stages`: review and/or final_approve.
- `activeFrom` / `activeUntil`: half-open UTC validity window.
- Optional delegation: `delegatePrincipalId`, `delegateRole`, `delegationFrom`, `delegationUntil`. Delegation must be explicitly scoped and contained within the original assignment window.

## Rules
- No authority is inferred from a UI role selector or job title text.
- No account can delegate authority to itself.
- Delegation is effective only during its explicit time window.
- An assignment is restricted to its fund, transaction type, and stage.
- Creator, reviewer, and each final approver must be different authenticated principals.
- Final approver IDs must be unique.
- Invalid or incomplete assignment data fails closed.

## Important limitation
This phase validates proposed assignment data and resolves eligibility only within the supplied Preview fixture. It does not authenticate a principal, prove that an account is a committee member, validate that a delegation was approved under the fund's bylaws, or grant any real permission. Before production integration, the authorized committee must confirm role mappings, named account assignments, delegation approval procedure, effective dates, revocation, and audit requirements.

## Production boundary
No Supabase schema, RLS, RPC, Edge Function, account, financial record, receipt, payout, or Production deployment is modified.
