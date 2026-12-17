# Financial reconciliation contract

**Status:** pure, source-only calculation helper and automated tests. It is not connected to Production reports, tables, or write operations.

## Calculation rules

- Count only positive, valid collections whose payment status is exactly `paid`.
- Monetary inputs must be finite and represent exact two-decimal currency amounts; values with fractions smaller than one satang are rejected, never rounded into a different amount.
- Keep payment and donation gross totals separate.
- A refund reduces collections only when its status is exactly `completed`.
- Each refund must identify its source type and source ID, match the original collection, remain in the same fund, and equal the full original amount.
- Fund IDs must be valid and unique; ambiguous duplicate fund IDs are excluded from the calculation and reported.
- Every completed refund must have its own valid unique refund ID across the full refund dataset, including pending/failed rows. A completed row sharing an ID with any other refund row is excluded, even when they point to different source collections.
- More than one completed refund linked to the same source is ambiguous: subtract none and raise an exception.
- Unmatched, cross-fund, and amount-mismatched refunds are excluded and counted for reconciliation.
- Pending or failed refunds do not reduce income.
- Legacy collection rows marked `refunded` are not counted as paid income and are surfaced in a dedicated exception count for migration/reconciliation review.
- Net collections = gross payments + gross donations - accepted completed refunds.
- Normalize each fund and aggregate monetary total to exactly two decimal places so binary floating-point addition cannot expose fractional satang.
- Refunds are contra-income, never operating expenses.

## Important boundary

The helper accepts normalized rows supplied by its caller. It does not fetch records, verify RLS, establish authorization, lock database rows, create refund records, or write audit events. Its output is read-only and must not be treated as proof that a refund was actually issued. The Production Financial Control Center remains on its existing read-only data path until a separately reviewed integration is authorized.

Before integration, verify the actual refund schema, source linkage, fund scope, audit coverage (especially donations), row-locking/concurrency behavior, and report date-range semantics in a disposable Supabase environment. Do not invent missing refund records or reconcile using synthetic Production data.
