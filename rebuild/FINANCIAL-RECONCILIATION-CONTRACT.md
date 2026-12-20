# Financial Reconciliation Center — Contract

**Status:** design contract and synthetic-only UI. No bank feed, live ledger, receipt issuance, or Production data is connected.

## Objective
Reconcile payment/collection records against an approved reference source while preserving fund boundaries and an auditable correction trail. The reconciliation view is a control layer; it must not edit or overwrite source payment records.

## Scope
- Funeral-assistance fund: payment records and their approved reference evidence.
- Welfare fund: collection/payment records only while its policy remains collection-only.
- Every reconciliation batch is scoped by fund, issuing entity/account, date range, currency, and responsible operator.
- Tambon scope is explicit where the underlying collection is attributed to a tambon.

## Match model
Suggested outcomes: matched, amount_mismatch, date_mismatch, reference_missing, duplicate_reference, unmatched_source, and needs_review.
A match key must not rely on amount alone. Use a stable source transaction ID where available, normalized reference, date window, amount, fund/account scope, and duplicate detection. Keep original source values and imported reference values immutable.

## Controls
1. Import/reference ingestion is idempotent; repeated file or feed delivery must not duplicate rows.
2. Never auto-adjust a payment because a reference amount differs.
3. Corrections use a compensating/reversal transaction or separately authorized adjustment, linked to the original record.
4. Require evidence, reason, actor, timestamp, fund/tambon scope, and correlation ID for exceptions and corrections.
5. Detect duplicate references and prevent one reference row from being matched to multiple source transactions unless an explicitly approved split-allocation rule exists.
6. Totals must reconcile: opening/closing totals, matched, exceptions, unmatched, and any fee/rounding treatment must be explicit.
7. Batch closure requires no unresolved exceptions or a documented, authorized exception disposition.
8. Separate duties for preparation, review, and closure where operational policy requires; Admin actions remain explicit and audited.
9. Apply server-side authorization and row-level scope. Client filters are presentation only.
10. Protect imported statements and evidence as private documents with least-privilege access and retention rules.

## Data envelope
- reconciliation_batch: id, fund_id, account_scope_id, date_from, date_to, currency, status, prepared_by, reviewed_by, closed_by, timestamps.
- reconciliation_item: id, batch_id, source_payment_id, external_reference, source_amount, reference_amount, source_date, reference_date, match_status, variance, evidence_document_id, resolution_reason.
- reconciliation_event: append-only actor/action/target/scope/outcome/reason/timestamp/correlation metadata.
Never include full national ID, credentials, or unnecessary personal data in imported rows or logs.

## Sandbox limitations
Current screen uses four fixed synthetic rows and browser-side filters. Details are explanatory alerts only. No imported statement, bank connection, real payment mutation, evidence storage, batch lifecycle, persistence, or server authorization exists.

## Acceptance
- Exact match, amount mismatch, and missing-reference cases are visible and distinguishable.
- Fund and tambon boundaries are preserved in all queries and totals.
- Duplicate reference and repeated import are safely detected.
- No automatic payment mutation occurs from reconciliation.
- Every exception resolution and adjustment is linked, reasoned, authorized, and audited.
- A batch cannot close with unresolved exceptions unless a documented policy permits and an authorized reviewer records the disposition.
