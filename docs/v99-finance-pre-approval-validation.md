# V99 Finance Pre-Approval Validation — Preview

## Purpose
A pure validation contract for checking a finance draft before it is submitted into an approval workflow. It is deliberately not wired to the live ledger, receipts, payouts, Supabase, or Production.

## Hard structural checks
- Supported fund: `four-tambon` or `lad-bua-khao`.
- Transaction type: `income` or `expense`.
- Amount: positive safe integer in THB (whole baht).
- Transaction date and non-empty reference are required.
- Reference is limited to 80 characters.
- Evidence metadata is structurally checked when supplied.

## Configurable business requirements
Payee, member association, and evidence requirements are enforced only when explicitly passed in `context.requirements`. This avoids inventing a rule before the committee confirms it.

## Policy and authority checks
- A confirmed amount matrix is validated and the amount must fall into exactly one band.
- Unconfirmed matrices produce a warning; they are not treated as zero or as an assumed threshold.
- When `requireAuthority` is true, reviewer and final approver assignments are resolved against exact fund, transaction type, stage, and effective time.
- Separation of duties prevents creator/reviewer/final-approver overlap.
- Final approver count and role are checked against a confirmed amount band.
- `ready` is true only when structural validation passes, policy is explicitly confirmed, authority checking is enabled, and the applicable amount matrix is confirmed.

## Immutable draft snapshot
`freezeFinanceDraftSnapshot` creates a deeply frozen local snapshot with a canonical representation. `verifyFinanceDraftSnapshot` detects revision mismatch or data changes. This is a local integrity comparison, **not** a cryptographic signature, trusted timestamp, server-side lock, or audit record.

## Preview boundary
This module does not authenticate users, persist approval state, reserve receipt numbers, write ledger entries, call Supabase, issue a receipt, or authorize a payout. Its authority fixtures are supplied inputs and cannot prove real-world committee authority. All business policy decisions and amount bands still require formal confirmation.
