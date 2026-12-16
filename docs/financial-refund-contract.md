# Financial refund contract

**Status:** source-level generic-path guard and pure policy contract only. No dedicated refund database operation is deployed.

## Current risk and immediate mitigation

The generic `v70-sync` update allowlist includes `payment_status` for both `v67_payments` and `v70_donations`. Before this change, a caller could request `payment_status = refunded` through ordinary CRUD without the generic handler checking the original collection, amount already refunded, or a linked refund record.

The source now rejects `refunded` status changes through generic updates for both entity types. The existing `refunded` value remains in the status vocabulary for compatibility/read representation; this guard prevents using the generic update endpoint to create that state.

This is a repository source change only. The deployed Production Edge Function remains unchanged until separately approved and deployed.

## Proposed first release policy

- Refunds are **full-refund only**. Partial refunds are not supported until the accounting policy is explicitly approved.
- The source must be either a payment or donation, and the original row must be in the settled `paid` state.
- A refund must reference the original source row and remain within the same fund.
- Refund amount must exactly equal the original amount; any existing refund blocks a second refund.
- A non-empty reason and authenticated actor are mandatory.
- The actor must have the effective refund permission, or a verified Admin override with a separate reason.
- The original payment/donation row and original receipt remain immutable.
- The future transaction must atomically create a distinct linked refund record and immutable audit event, with an idempotency key. A retry must return the first result and must not issue a second refund.

## Accounting and reporting

Treat a refund as **contra-income**, not as an unrelated operating expense. Reports should preserve three distinct values:

1. Gross settled collections.
2. Refunds issued, linked to their original collection.
3. Net collections = gross settled collections minus completed refunds.

A refund must reduce net collections exactly once. It must not also be counted as an expense, and a pending/failed refund must not reduce income. Original receipts are retained; a refund document/receipt needs its own separately allocated number and must never renumber historical receipts.

Payment and donation refund documents may have different business requirements. Their numbering and receipt presentation must be confirmed against the actual originals before designing the shared counter or separate series.

## Database design gates

No table or column names are assumed by this proposal. Before implementation, inspect existing schema and accounting policy, then design the minimum linked refund record with source type/id, fund scope, amount, reason, actor, idempotency reference, status, timestamps, and audit linkage. Enforce uniqueness so the same original cannot receive duplicate full refunds. The transaction must verify the original is still settled and unrefunded while holding the appropriate row lock.

Do not implement this as a client-side sequence of separate writes. The refund row, audit event, and idempotency completion must commit or roll back together. Preserve caller identity, RLS/fund scope, and separation-of-duties checks; do not solve authorization by routing business writes through unrestricted service-role access.

## Verification and rollout

- Pure policy tests cover source type, settled status, full amount, duplicate prevention, fund matching, reason, permission, and Admin override.
- Source-baseline tests ensure generic CRUD refuses refund status updates for both payments and donations.
- Integration tests still need a disposable Supabase environment to verify row locking, concurrent duplicate attempts, rollback, RLS, audit coverage, and reporting reconciliation.
- Donation audit coverage must be established before enabling donation refunds.
- Production schema, RLS, Edge Function, and financial records remain unchanged until explicit authorization.
