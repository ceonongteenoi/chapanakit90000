# V101.26 — Generic Financial Status Containment

## Purpose

The current generic `v70-sync` endpoint is not a transaction boundary for financial actions. Its operation ledger, business-row mutation, and final ledger update are separate requests. Approval decisions are also not atomically bound to the underlying financial transition.

This change adds a source-level containment guard so the generic CRUD route cannot assert that money was received or advance a financial workflow status while the dedicated atomic command is not implemented.

## Guard behavior

- Payment and donation inserts may be created only as `pending` (or with status omitted, which the handler defaults to `pending`). Their insert allowlists currently permit the status field, so the guard is the enforcement point.
- Expense and claim insert allowlists currently exclude caller-supplied `status` and `claim_status`. The handler assigns `pending` and `submitted` respectively. The guard also enforces those initial states as defense-in-depth if the allowlists are expanded later.
- Generic inserts cannot start a financial record in an approved, rejected, paid, voided, refunded, or otherwise advanced state.
- Generic updates cannot change `payment_status` on payments or donations. This blocks generic confirmation, void and refund status changes.
- Generic updates cannot change expense `status` or claim `claim_status`. This blocks generic approval, rejection and disbursement transitions.
- Non-status metadata updates remain outside this guard.
- Other entities, including application review status, are not changed by this focused guard.

## Why this is necessary

A status allowlist validates spelling, not authorization or business transition correctness. Accepting `paid`, `approved`, or `voided` through generic CRUD does not prove that the required approval exists, that it matches the exact amount/fund/entity, or that the approval, financial row, audit event, and idempotency result commit atomically. Insert-time status must be constrained too; payment and donation allowlists currently accept the status field, and defense-in-depth protects expense and claim if their allowlists change.

## Release boundary

- This is a repository source change only.
- It does not alter the deployed Supabase Edge Function until a separately approved deployment.
- No Supabase migration, schema/RLS/Auth change, business-data write, Vercel Preview, Production deployment, or merge is included.
- The guard is not a replacement for the database-owned atomic commands described in V101.20.
- Before any rollout, verify all legitimate callers and add PostgreSQL integration tests for the replacement commands. Do not deploy this containment change as an isolated production hotfix without confirming current operational dependencies.

## Verification

The accompanying Node tests cover initial-state-only financial inserts, blocked advanced-state inserts, the existing expense/claim insert allowlists and server defaults, blocked generic financial status updates, allowed non-status metadata changes, and guard placement before operation-ledger reservation. These are source-level tests, not proof of database transaction atomicity or production behavior.
