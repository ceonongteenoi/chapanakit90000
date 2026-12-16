# Paid expense reversal contract

**Status:** proposed policy and pure test contract only. Not connected to the Edge Function and not deployed.

## Why this is needed

The current expense state guard allows `pending -> approved -> paid`, and treats `paid` as terminal. The database/Edge Function status vocabulary includes `voided`, but the proposed transition graph does not permit a transition into `voided`. This is intentional until a controlled reversal process exists; simply allowing `paid -> voided` would erase the accounting effect without recording how the money movement is corrected.

## Proposed reversal model

A paid expense must not be edited back to pending, rejected, or silently voided. A correction should be represented by a separate, linked compensating entry in the same fund, with:

- original expense identifier;
- matching reversal amount (no partial reversal supported by this initial proposal);
- mandatory reason;
- actor resolved from the authenticated session, never from caller-supplied identity;
- dedicated reversal permission, or Admin override with a separate reason;
- immutable audit event linking the original and compensating entries.

The original paid expense remains unchanged. The compensating entry and audit link must be committed in the same database transaction. If the transaction fails, neither may persist. A future policy may support partial reversals, but that requires explicit accounting rules and is not assumed here.

## Refund relationship

An expense reversal is not automatically proof that a member payment or donation was refunded. Payment/donation refunds require a separate, linked refund workflow and must not be inferred from an expense status. Until that exists, reports must keep refunded collections separate from settled income and must not net unrelated expense reversals against collection totals.

## Pure guard added

`expense-reversal.mjs` checks the request prerequisites and returns explicit requirements for a compensating entry and audit event. It is a testable policy sketch only: it does not read permissions, mutate rows, create the compensating entry, or enforce Production security.

## Rollout gates

1. Confirm the organization's accounting practice for full and partial reversals.
2. Identify the actual expense linkage and audit schema; do not invent columns.
3. Implement the operation as a narrowly scoped atomic database transaction with authenticated actor, RLS/scope checks, and idempotency.
4. Test failure rollback, duplicate requests, fund/tambon boundaries, and report treatment in a disposable Supabase environment.
5. Obtain explicit approval before any Production schema or function change.

No Production schema, data, role, RLS policy, trigger, or Edge Function was changed for this proposal.
