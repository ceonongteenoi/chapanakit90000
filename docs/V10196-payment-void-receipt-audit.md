# V101.96 — Payment void, receipt, and audit consistency contract

Status: source/schema audit and static regression tests only. No runtime behavior or Production data changed.

## Evidence reviewed

- Core schema migration: `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`.
- Current frontend: `index.html` at main commit `21f771c917838a4e4aafc7e3cedcc86b8413d8d2`.

## Findings

1. The normalized `v67_payments` schema includes `payment_status` values `pending`, `paid`, `voided`, and `refunded`, plus `voided_at`, `voided_by`, and `void_reason`.
2. The current V67 adapter projection selects payment identity, amount, fund/member, payment method, collector, notes, and status, but omits all three void metadata columns.
3. The normalized payment mapper derives `voided` from `payment_status === 'voided'`; it does not hydrate `voidReason`, `voidBy`, or `voidAt` from normalized rows.
4. The legacy `A.voidRow` handler marks a client-side payment/expense as voided, stores reason/actor/time in the legacy object, appends an audit event, then saves through the legacy state path.
5. `isSettledPayment` excludes voided payments. The ledger print control is rendered only for settled inbound payments. The receipt renderer can display a voided status and reason when those legacy fields exist.
6. The current normalized payment mapping does not preserve the normalized void metadata for downstream receipt display or audit context. This is a source-level data projection gap, not evidence that Production records are missing metadata or that a receipt was incorrectly issued.

## Required consistency contract

- Read normalized void metadata together with payment status: `voided_at`, `voided_by`, and `void_reason`.
- Map those fields into a single canonical payment view model without inventing values. Preserve null distinctly from absent/unknown.
- A voided or refunded payment must not be treated as settled, counted as collected income, or offered as a new valid receipt.
- Reprints of historical receipts must preserve original receipt identity and show the current payment status clearly; a voided receipt must be visibly marked as cancelled and include the recorded reason when available.
- Do not silently regenerate a new receipt number when reprinting. Corrections must be linked to the original payment and receipt.
- Void operations must be atomic with payment status, actor, timestamp, reason, and immutable audit event. Enforce exact fund assignment for non-Admin; Admin retains cross-tambon/central-fund authority with reason and audit.
- Refund is not the same as void. Preserve separate status semantics and require a refund amount/date/reference policy before implementation.
- Never hard-delete a payment or erase prior void/refund history. Corrections should be append-only or versioned with a traceable relation.
- Legacy KV and normalized V67 payment flows must remain explicitly separate until a verified reconciliation and migration plan exists.

## Open implementation gates

1. Confirm whether receipt reprint after void should show the original receipt with a prominent cancellation mark (recommended) or block printing entirely.
2. Define refund evidence fields and whether partial refunds are supported.
3. Define whether payment correction creates a replacement payment linked to the original, or an immutable correction event.
4. Validate database policies and command-level authorization in a disposable Supabase environment using synthetic accounts before any Production rollout.

## Safety boundary

This audit does not change SQL, RLS, Storage policies, buckets, Edge Functions, Auth, secrets, application code, payment rows, receipt numbers, legacy blobs, Production data, Vercel Preview, or deployment.
