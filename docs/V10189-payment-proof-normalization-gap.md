# V101.89 — Payment proof normalization gap and safe design boundary

Status: repository-source audit and design contract only. No payment schema, document schema, app writer, authorization policy, or Production behavior is changed.

## Verified source facts

- The V67 normalized payment table is public.v67_payments. It stores member_id, fund_id, payment_type, amount, payment_method, payment_status, paid_at, collector_id, and receipt/void metadata. It has no proof metadata column or payment-proof relation in the reviewed base migration.
- The V67 normalized document table public.v67_documents supports exactly one of member_id, application_id, or claim_id. It has no payment_id parent.
- Current index.html payment proof attachment is a legacy client-side flow. proofRead accepts PDF up to 900 KB or images (resized), and returns a data object containing filename, type, and data URL.
- At payment creation, the payment form attaches the same proof object to newly created S.pays records as p.proof.
- The late attachment flow writes p.proof to an existing legacy payment record, requires fin.receive, and refuses replacement when a proof already exists.
- Receipt rendering and proof viewing read p.proof from the legacy payment record.
- This source flow does not write to v67_documents or v67_payments directly through a normalized proof endpoint.

These facts are source observations. They do not establish that Production has no other integrations or data paths.

## Core compatibility conclusion

Payment proof is a child of a payment transaction, not merely a member, application, or claim attachment. Mapping a payment proof to one of the three current v67_documents parent columns would misrepresent its business relationship and could broaden access across unrelated payment records.

Do not:
- assign payment proof to member_id just because payments have member_id;
- assign it to application_id or claim_id without a verified business relation;
- place a payment ID inside document_type, storage_path, or arbitrary metadata as a substitute for a foreign key;
- bulk migrate legacy p.proof blobs without an inventory and a tested rollback/reconciliation plan;
- delete or overwrite existing proof records as part of normalization.

## Candidate future designs (not approved)

A future implementation should compare two explicit options:

1. Add payment_id to a normalized document relation with a one-parent constraint updated to include payment_id, a foreign key with a deliberate retention policy, indexes, RLS, and Storage authorization bound to the payment's member, fund, and tambon scope.
2. Create a dedicated payment_proofs relation keyed to v67_payments, with explicit immutable/replace/version rules, metadata, actor, timestamps, and a Storage object mapping.

The design decision must consider payment void/refund retention, receipt reprints, legal/audit retention, payment correction, object cleanup, and whether one payment can have multiple evidence files. Do not assume cascade deletion is acceptable for financial evidence.

## Authorization invariants

- Authorize through the payment record and its member/fund/tambon relationship, not through a client-provided member ID.
- Admin retains broad administrative authority, with reasoned audit for exceptional corrections or destructive lifecycle actions.
- Non-Admin users remain within assigned tambon/fund scope and the relevant finance permission.
- Member access, if later supported, is limited to their own payment evidence.
- Reading metadata and downloading the Storage object must apply the same effective scope.
- Signed URLs must be short-lived and issued only after server-side authorization.
- Upload, metadata finalization, audit, and idempotency must be coordinated so partial failures cannot silently orphan evidence.
- Preserve the existing legacy path until a tested migration and compatibility window is approved.

## Required disposable-environment tests before implementation

- Payment proof can only attach to an existing payment ID.
- Cross-member and cross-fund attachment/read attempts are denied for scoped staff.
- Admin's allowed cross-scope action is audited.
- Member can only access their own payment evidence, if that feature is enabled.
- Voided/refunded payments retain evidence according to an explicit policy.
- Replacing/deleting evidence follows explicit versioning and audit rules.
- Storage failure, metadata failure, and audit failure have safe rollback or reconciliation behavior.
- Legacy proof viewing, receipt rendering, and import/export remain compatible during migration.
- Orphan-object and missing-object reconciliation is testable without exposing object names or contents.

## Safety boundary

This PR is an audit artifact only. It does not add payment_id to v67_documents, create a payment_proofs table, change RLS or Storage policies, alter the private docs bucket, migrate proof files, or change index.html. No Production data, secrets, Auth, Edge Functions, Vercel Preview, or deployment is touched.
