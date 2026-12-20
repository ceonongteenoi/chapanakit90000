# V101.90 — Payment proof lifecycle and retention contract

Status: design and source-contract tests only. This document does not select or implement a Production schema, retention period, replacement policy, or Storage policy.

## 1. Verified baseline

- The V67 payment row has a stable UUID, member/fund relationship, payment status, paid timestamp, collector, and void metadata.
- The reviewed V67 payment schema has no proof metadata column or child relation.
- The reviewed V67 document table has member/application/claim parents only. Its parent foreign keys cascade on parent deletion, and its one-parent check does not include payments.
- The current legacy UI stores payment evidence as `p.proof`. The late-attachment flow requires `fin.receive` and refuses replacement when a proof is already present.
- Existing receipt/proof display reads the legacy `p.proof` field.
- The legacy object path and normalized document metadata path are distinct systems; do not assume an object can be mapped to a payment without a verified relation.

These are repository-source observations, not a complete inventory of every external integration or Production object.

## 2. Lifecycle contract

Any future normalized implementation must model these stages explicitly:

1. **Requested** — an authenticated actor requests an evidence operation against an existing payment UUID.
2. **Authorized** — server-side checks resolve the actor's active profile, finance permission, payment, member, fund, tambon, and payment state. Client-supplied member/fund/tambon identifiers are never authority.
3. **Upload pending** — an opaque operation/idempotency key is reserved. The object key is server-generated and cannot be chosen by the client.
4. **Bytes stored** — upload succeeds to the private bucket. Failed uploads must not create active metadata.
5. **Metadata finalized** — payment-linked metadata is committed with actor, timestamp, MIME type, byte size, object identity, and audit reference.
6. **Readable** — metadata and object download apply the same payment-derived authorization scope; signed URLs are short-lived and issued only after authorization.
7. **Superseded / retained** — a correction does not silently overwrite or erase the prior evidence. The prior version remains traceable under the eventual retention policy.
8. **Archived / removed** — only an explicitly authorized lifecycle operation may change availability. Financial evidence retention must not depend on deleting the payment row.

Every stage must be idempotent or have a deterministic reconciliation path. A failed finalization after a successful upload must leave a detectable pending object, not an invisible permanent orphan.

## 3. Required invariants

- Evidence belongs to a payment transaction, never inferred from a member/application/claim parent.
- A proof can only be attached to an existing payment.
- The payment's member, fund, and tambon relationship is the authorization source.
- Admin retains broad administrative authority, but exceptional cross-scope corrections and destructive lifecycle actions require a reason and audit event.
- Non-Admin access remains within assigned tambon/fund scope and the applicable finance permission.
- Member self-service access is not assumed; if enabled later, it is limited to the member's own payment evidence.
- Metadata SELECT and Storage download must enforce equivalent scope.
- A voided or refunded payment does not automatically make its evidence deletable.
- Replacements create a traceable new version or superseding record; no silent overwrite.
- No hard-delete or cascade behavior may silently erase financial evidence.
- Audit and idempotency records must be committed consistently with the business operation.
- Legacy `p.proof` viewing and receipt rendering remain supported until a verified migration and compatibility window is approved.

## 4. Candidate data models

### Option A — dedicated payment_proofs relation (preferred for design evaluation)

A payment-specific relation keyed to `v67_payments.id` makes ownership, payment lifecycle, evidence versioning, and retention explicit. It can hold immutable evidence versions and a current/superseded state without overloading the generic document table.

Trade-offs: adds a new relation and requires its own RLS, indexes, audit path, Storage object mapping, and read/write API.

### Option B — extend v67_documents with payment_id

This avoids a separate evidence relation but changes the generic document parent invariant and every related constraint, policy, query, and lifecycle assumption. The one-parent check, foreign-key delete behavior, document-type compatibility, and parent-scope authorization all need a coordinated migration.

Trade-offs: less table proliferation, but higher coupling between financial evidence and general member/application/claim documents.

No schema option is approved by this contract. Option A is the safer candidate to prototype in a disposable database because it isolates financial evidence semantics; final selection still requires review of the real workflow and retention policy.

## 5. Decisions still required before implementation

1. **Multiplicity:** one current proof per payment, or multiple independent evidence files?
2. **Correction:** may a proof be superseded, and which roles may request/approve the correction?
3. **Voids/refunds:** retain proof indefinitely, for a defined period, or under an external legal/accounting schedule?
4. **Payment lifecycle:** what happens when a payment is reversed, refunded, or corrected?
5. **Deletion:** is physical object deletion ever permitted, and who authorizes it?
6. **Member access:** should members be able to view their own payment evidence?
7. **Retention authority:** who sets the retention period and who may authorize an exception?

Do not invent answers to these policy questions in SQL defaults or UI behavior.

## 6. Disposable-environment acceptance tests

- Existing payment UUID is mandatory; unknown payment IDs fail closed.
- Cross-member and cross-fund requests fail for scoped staff.
- Admin cross-scope operation requires a reason and emits an audit record.
- A payment proof cannot be attached through a client-supplied member/fund/tambon identity.
- Metadata read and signed download deny the same unauthorized actor.
- A void/refund transition does not silently delete evidence.
- Replacement/supersession preserves the previous evidence version and audit history.
- Duplicate idempotency key with same payload replays safely; changed payload conflicts.
- Upload success + metadata failure is reconciled; metadata success + missing object is detected.
- Audit failure prevents a business operation from being reported as complete.
- Legacy proof viewing, receipt rendering, and export remain compatible during migration.
- Parent payment archival/deletion policy cannot silently cascade-delete retained evidence.
- Tests use synthetic accounts, payments, and files in a disposable Supabase-compatible environment; no Production data.

## 7. Supabase platform considerations

- The current Supabase changelog lists Storage Object Versioning and Lifecycle Policies as Public Alpha (Dec 1, 2026). Do not make financial evidence retention depend on an alpha bucket feature.
- Supabase's Dec 2, 2026 breaking change requires an expiry claim in self-generated signed URL tokens. Any future custom token implementation must include a valid expiry; continue to prefer the platform's supported signed-URL flow unless a reviewed need says otherwise.
- A bucket-level role policy is not a substitute for payment-parent authorization. Storage object access must be tied to the payment metadata relationship.

## 8. Safety boundary

This PR is documentation and static source-contract tests only. It adds no migration, table, RPC, RLS policy, Storage policy, bucket setting, Edge Function, frontend code, secrets, or Production data changes. It does not upload, download, move, or delete Storage objects. No Vercel Preview or deployment is performed.
