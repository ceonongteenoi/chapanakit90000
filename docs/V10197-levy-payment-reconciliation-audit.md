# V101.97 — Levy and payment reconciliation boundary audit

Status: source/schema audit and static regression tests only. No runtime behavior or Production data changed.

## Evidence reviewed

- Core schema migration: `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`.
- Current frontend: `index.html` on main.
- Repository Edge Function source: `supabase/functions/v70-sync/index.ts` (repository source only; not assumed deployed).

## Findings

1. `v67_levy_rounds` stores `fund_id`, `claim_id`, round number, amount per member, eligible count, status, and due/issued dates.
2. The current frontend V67 read projection for `v67_levy_rounds` omits `fund_id`. This prevents the adapter from carrying an explicit fund identity from the round row through the current mapping.
3. `v67_levy_items` has a unique constraint on `(levy_round_id, member_id)`, which prevents duplicate member entries within one round.
4. `v67_levy_items.payment_id` is nullable and has no unique constraint in the reviewed table definition. The schema therefore does not itself prevent one payment row from being linked to more than one levy item.
5. The reviewed Edge Function entity allowlist includes payment and member-fund operations but no levy-round or levy-item entity. The endpoint cannot write levy rows through its current generic entity contract.
6. `v67_payments.receipt_no` is globally unique in the reviewed schema, while there is no database uniqueness rule for a member/fund/payment-type/payment-period combination. A receipt uniqueness rule is not a duplicate-charge or duplicate-period rule.
7. The frontend's V67 adapter is a read path; the presence of table projections is not evidence that levy or payment writes are currently connected from the UI.
8. These are schema/source-level findings. They do not establish that Production contains duplicate payments, incorrect balances, or cross-fund leakage.

## Reconciliation invariants required before implementation

- Every levy round must have an explicit fund identity, and each levy item must resolve to the same fund as its round and member-fund eligibility at the applicable effective date.
- A payment may settle at most one levy item unless an explicit allocation model is designed for split or multi-item payments. Do not silently infer split allocation.
- Levy item status and linked payment status must agree: only an eligible, paid payment can settle an item; voided/refunded payments must not leave the item marked paid.
- Payment amount must reconcile to the allocated levy amount. Partial payment, overpayment, refund, waiver, and rounding rules must be explicit rather than inferred.
- Duplicate protection must be enforced atomically at the database command boundary, not only by frontend checks.
- Idempotent retries must return the original result for the same actor/command/key/payload; changed payload under the same key must conflict.
- Non-Admin operations require exact fund assignment and applicable tambon scope. Admin retains cross-tambon and central-fund authority with reason and audit.
- Reversal or correction must preserve prior payment, receipt, levy item, and audit history. No hard deletion or receipt-number regeneration.
- Legacy KV payments and normalized V67 payments must not be combined as if they were the same ledger until a verified reconciliation map exists.

## Recommended future design (not implemented)

Use a purpose-built atomic command to allocate a payment to a levy item (or explicit allocation rows if split payments are approved). The command should lock and validate the levy item, round, member, fund, and payment; verify amount/status and actor fund assignment; update payment linkage and item status together; and append audit/idempotency records in the same transaction. Add a unique payment allocation constraint only after the business confirms one-payment-to-one-item semantics and any historical data is reconciled.

## Open policy gates

1. Is one payment strictly limited to one levy item, or can one payment settle multiple items?
2. Are partial payments allowed for a levy item?
3. Can a single member payment cover more than one fund? (Recommended default: no.)
4. How should overpayment, refund, and waiver affect an already settled levy item?
5. What is the authoritative period key for recurring dues (calendar year, membership year, or a configured collection period)?

## Safety boundary

This audit does not change SQL, RLS, Storage policies, Edge Functions, Auth, secrets, frontend application code, member/payment/levy records, receipt numbers, Production data, Vercel Preview, or deployment.
