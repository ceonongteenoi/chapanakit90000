# V102.14 — Payment identity and legacy mapping gap

Status: source-level identity review only. No sync runtime, schema, Storage, Production data, Preview, or deployment is changed.

## 1. Finding

The V67 payment table has a UUID primary key and nullable `legacy_id` and `receipt_no` columns. However, the current V70 sync function's payment allowlist does not accept `legacy_id` on insert, and its payment response projection does not return `legacy_id`.

Verified in `supabase/functions/v70-sync/index.ts`:
- `TABLES.payment.insert` accepts `receipt_no`, `member_id`, `fund_id`, `payment_type`, `payment_period`, `amount`, `payment_method`, `payment_status`, `paid_at`, and `notes`.
- `TABLES.payment.select` returns the normalized UUID `id` and `receipt_no`, but not `legacy_id`.
- `validatePayload` rejects every field not in the entity/operation allowlist. Therefore, sending `legacy_id` through this sync path is not a supported mapping mechanism.
- On a successful insert, the sync executor stores the returned normalized `result.id` in `v70_sync_operations.entity_id`. This identifies the sync operation's normalized entity, but it does not persist a durable legacy-payment-to-normalized-payment crosswalk.
- The idempotency ledger is keyed by actor and operation key; it is not a payment-proof relation and should not be repurposed as one.


## 2. Read adapter behavior is not a write guarantee

The legacy page's read-only V67 adapter explicitly selects `legacy_id` for `v67_payments` and maps the browser-side payment identity as `legacy_id || id`. This means the UI is prepared to consume a legacy identifier when one is already present in the normalized row. It does not mean the current V70 write path creates or preserves that identifier.

This distinction is important:
- **Read compatibility:** present — the adapter reads `legacy_id` and uses it as the local payment ID when non-empty.
- **Write compatibility through current V70 sync:** absent — the payment insert allowlist rejects `legacy_id`, and the response projection omits it.
- **Historical completeness:** unknown — this source review does not establish which existing normalized payment rows, if any, have a corresponding legacy ID or whether every old browser payment ID was carried forward.

Do not change the read adapter to treat a receipt number as a substitute for `legacy_id`. Do not infer that a missing `legacy_id` means a payment is new or has no corresponding legacy proof.

## 3. Consequence

Do not assume that `v67_payments.legacy_id` is populated for payments created through the current V70 sync path. Do not assume the operation ledger can be queried later to reconstruct a complete legacy payment map: the ledger is an operation record with retention/status semantics, not a dedicated, verified crosswalk.

A normalized UUID returned to the client is useful for subsequent operations, but it does not prove which legacy `S.pays` row or shared proof object it represents unless the calling workflow persists that association safely and durably.

## 4. Required identity design before migration

A future mapping implementation must choose and document one authoritative approach:

1. **Durable legacy key at payment creation:** persist a stable, non-sensitive legacy payment key in a dedicated, uniquely constrained field or mapping relation, with server-side validation and immutable semantics.
2. **Dedicated crosswalk relation:** record the legacy source identity, normalized payment UUID, source namespace/version, mapping status, evidence hash/metadata, and audit provenance. Enforce uniqueness for both source identity and normalized payment identity as appropriate.
3. **Explicit operator reconciliation:** for historical rows with no stable key, require a reviewable reconciliation record. Ambiguous matches remain quarantined; never resolve by receipt number, amount, or date alone.

Do not modify the current V70 payment allowlist or add a database column as an ad-hoc fix. Any schema/runtime design must also account for the legacy multi-fund flows where one selected proof is attached to multiple payment rows.

## 5. Test and rollout boundary

The source-contract test should pin the current limitation so a future code change cannot silently assume otherwise. A later implementation needs disposable database and Supabase integration tests for unique mapping, conflicting mappings, retry/idempotency, concurrency, audit attribution, scope enforcement, and rollback.

No historical mapping is proven by this review. No Production legacy state, payment row, proof content, or Storage object was read. No migration or runtime change is authorized by this document.
