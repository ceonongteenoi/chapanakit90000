# V101.17 — Receipt series and uniqueness contract

Status: repository-only design contract and regression checks. No schema migration, receipt allocation, RLS change, data update, or deployment is included.

## Verified schema facts

- `public.v67_payments.receipt_no` is globally UNIQUE in the current core migration.
- `public.v70_donations.receipt_no` is nullable text and has no receipt-number uniqueness constraint in its creation migration.
- Both tables carry `fund_id`.
- The verified fund model contains five fund records and does not expose a separate authoritative group identifier on `v67_funds`. Therefore, use the actual `fund_id` as the initial scope key; do not infer a group from a fund's display name.
- The current payment Sync insert allowlist accepts a caller-supplied `receipt_no`; it does not allocate the number in the database transaction.
- The actual receipt samples are the authority for document layout and numbering policy. Do not invent a new printed format from the database schema.

## Target numbering contract

1. Each verified fund has its own sequence, with the first newly issued number set to `0001` after the relevant organization authorizes activation.
2. Allocate numbers in the database, never in browser code and never by trusting a caller-supplied final number.
3. The counter scope must include `fund_id` and an explicit `document_series`.
4. A transactionally locked counter/register must allocate the next number. Allocation, business-row insert, audit event, and idempotency result must commit or roll back together.
5. Preserve every existing receipt number. Never renumber historical records as part of enabling the new sequence.
6. Reconcile the existing global UNIQUE constraint on payments before allowing repeated numbers across funds.
7. Add uniqueness protection for donation receipts only after the series-sharing policy is decided and existing rows are checked.
8. A pending or indeterminate collection must not be presented as a confirmed paid receipt. Receipt issuance must be tied to the authorized confirmed-collection action.

## Decision intentionally left open

Do not silently decide whether payment receipts and donation receipts:
- share one number sequence per fund; or
- use separate document series per fund.

The user's supplied original receipt formats and operating procedure must determine this. If shared, both tables must allocate from the same central fund/series register. If separate, each document series has an independent counter. In either case, enforce uniqueness in the central register and preserve a source-table reference.

The welfare fund's current collection-only status must not be turned into an application/member workflow by this numbering change.

## Migration and rollout gates

Before any DDL:
- Inspect current live rows and constraints again; a previous zero-row snapshot is historical evidence, not a guarantee of current emptiness.
- Check duplicates under the proposed scope across both tables.
- Confirm fund mapping and whether any legacy group register is authoritative.
- Agree on shared versus separate payment/donation series using the original receipt samples.
- Design a reversible migration that retains the current global uniqueness until the new register and constraints are safely in place.
- Test concurrent allocations, rollback, retry, cross-fund independent starts, and same-fund collisions in isolated Postgres.
- Obtain explicit Production approval.

No Production DDL, RLS, grants, Auth settings, Edge Function deployment, or business data was changed for this contract.
