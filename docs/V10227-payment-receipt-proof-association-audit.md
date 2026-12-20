# V102.27 — Payment, receipt, and proof association audit

## Status

Repository-only source audit on `audit/v10209-payment-proof-server-boundary`, based on the current `index.html` source and the already documented V67/V70 schema and sync findings. This adds no runtime code, SQL, migration, RLS, Storage policy, Edge Function, Auth setting, secret, Production data, Preview, or deployment change.

## 1. Payment identity is not the receipt number

The legacy payment creation paths generate a separate internal payment identifier with `uid('p')` and a human-facing receipt number in `no`. The number is built from the Buddhist year and a counter, while the payment ID is independently generated.

The normalized read adapter maps the local payment ID as `legacy_id || id`, while retaining the normalized source row ID separately in `_fundMapping.sourceId`. Therefore:

- `receipt_no` is a display/business document number, not a safe primary key.
- Matching by receipt number alone is unsafe, especially when the numbering rule changes to restart per fund.
- Matching by member + amount + date + payment type is also not a safe automatic migration key; multiple legitimate payments can share those values.
- The durable migration identity must be exact source namespace + immutable source record ID, with an explicit one-to-one crosswalk to the canonical payment ID. Ambiguous or conflicting rows must be quarantined for operator review.

## 2. Receipt-number generation conflicts with the agreed per-fund rule

The inspected legacy paths increment the shared `S.counters.receipt` counter and create numbers in the form `RC<BE-year>-<counter>`. This includes ordinary payment collection, levy collection, entry-fee creation during member approval, and monthly multi-fund collection.

The monthly multi-fund flow creates one payment per active fund with a positive monthly amount, but increments the same global counter for each payment. It also attaches the one proof object selected in that form to every payment created by that submission.

The application-approval fee path can likewise create multiple payment rows across the selected funds. It uses the same shared counter. The ordinary bulk payment path creates one row per selected member and uses the member's first fund in that path.

The current normalized schema has a global unique constraint on `v67_payments.receipt_no`, while the agreed business requirement is that receipt numbering restarts independently for each fund. The current V70 sync findings also state that the endpoint does not accept a client-supplied receipt number or allocate a per-fund sequence. The numbering design is therefore not ready for normalized financial writes.

Required design direction (not implemented): allocate receipt numbers server-side and atomically within an explicitly defined numbering scope. If the business rule is per fund, the uniqueness constraint and sequence allocator must use that same scope (at minimum fund + receipt number, with year/series rules explicitly defined). Never reset or renumber historical receipts as part of this design.

## 3. Proof asset versus payment association

The legacy monthly multi-fund path assigns the same selected proof object to each generated payment row. The earlier V102.13/V102.15 source review also established that initial payment forms can reuse one selected proof across multiple newly created rows.

This means a normalized model must not assume one uploaded file equals one payment:

- Store the binary asset once, with server-computed digest, verified media type, byte size, storage key, and lifecycle state.
- Store a separate association from that asset to each payment it evidences.
- Enforce at most one active proof association per payment, while allowing one asset to evidence multiple payments when the business workflow explicitly permits it.
- Keep association-level actor, authorization decision, reason, timestamps, and audit history.
- Replacing or detaching one payment's association must not delete the shared asset or silently alter another payment's evidence.
- Retain superseded versions and preserve the original association history.

The legacy shared-object behavior is evidence of a workflow that exists in the current client, not approval to grant every role permission to create multi-payment associations in the normalized service.

## 4. Donation separation

The read adapter loads `v67_payments` and `v70_donations` as distinct source tables. Donation rows have no member association in the adapter and carry their own fund, receipt number, amount, date, and payment details.

The crosswalk must therefore include the source table/namespace. A row ID or receipt number from `v70_donations` must never be treated as a `v67_payments` identity, even if visible receipt text overlaps. Proof association policy for donations remains a separate business decision.

## 5. Required integrity constraints and tests before implementation

In a disposable environment, test:

1. Exact source identity uniqueness on (source namespace, source record ID).
2. One-to-one canonical payment mapping; reject conflicting second mappings.
3. Receipt uniqueness within the approved numbering scope, including concurrent allocations and retries.
4. Idempotent retry returns the same payment and receipt allocation for the same actor-bound operation key.
5. One proof asset associated with multiple payments where authorized; each payment association is independently authorized and auditable.
6. One active proof per payment; concurrent attach/replace attempts serialize and cannot create two active associations.
7. Detaching, voiding, refunding, or replacing one association does not delete or mutate evidence attached to another payment.
8. Donation and payment source namespaces cannot collide in the crosswalk.
9. Migration candidates with missing IDs, duplicate source IDs, conflicting fund mappings, or ambiguous legacy receipt matches are quarantined, never auto-matched by amount/date/member.

## 6. Open decisions / release gate

Still requires explicit business approval:

- Receipt series definition: per fund, per Buddhist year, and whether each fund has a distinct prefix.
- Whether donations use the same or a separate receipt series.
- Whether one proof file may evidence several payments in the normalized workflow, and which roles may authorize that association.
- Whether proof association is permitted for voided/refunded payments and how long evidence is retained.

Until these decisions and disposable integration tests are complete, normalized financial writes, receipt allocation, and proof upload/replace remain NO-GO. No Merge, Preview, or Deploy is requested.
