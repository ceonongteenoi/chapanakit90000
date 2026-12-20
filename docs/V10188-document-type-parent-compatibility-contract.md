# V101.88 — Document type and parent compatibility contract

Status: source-derived design contract and static regression tests only. No document writer, schema, authorization policy, or Production behavior is implemented or approved.

## Evidence baseline

Reviewed current main application source and migrations:

- The application wizard defines five attachment kinds in DKIND: card, house, med, consent, and other.
- These values are selected in the application wizard's #docKind control and stored in W.docs entries with name, type, size, dataUrl, and timestamp.
- The wizard allows up to five attachments per application.
- The separate member intake card image flow uses W.card and wizFile; it is not the same record as a DKIND attachment whose value is card.
- Payment proof at payment creation and late attachment are stored on legacy payment records as p.proof.
- The current normalized v67_documents table has exactly three parent columns: member_id, application_id, and claim_id. It has no payment_id.
- Current index.html does not implement normalized v67_documents CRUD or a canonical document_type field.

These findings describe repository source, not proof that every migration is active in Production.

## Proposed compatibility catalogue

| Existing UI kind | Display meaning | Candidate normalized parent | Gate |
|---|---|---|---|
| card | รูปบัตรประชาชน attached inside the application wizard | application_id | Only after the durable application ID exists and the attachment is confirmed as part of that application |
| house | สำเนาทะเบียนบ้าน | application_id | Same application lifecycle gate |
| med | ใบรับรองแพทย์ | application_id | Same application lifecycle gate |
| consent | หนังสือยินยอม PDPA | application_id | Same application lifecycle gate |
| other | เอกสารอื่น | application_id | Same application lifecycle gate; preserve original UI kind and filename |

This is a candidate mapping for the five application-wizard attachment kinds only. It is not a production enum, database constraint, or permission grant. The application workflow is the observed parent context; no member- or claim-parent mapping should be inferred from a label.

## Explicitly separate flows

1. Intake card image (wizFile / W.card) — not automatically a normalized document. Its parent must be established from the durable business record and the point at which the image is retained as evidence.
2. Payment proof (pProof and pfLate / p.proof) — cannot be mapped to the current three-parent table. Do not misclassify it as a member, application, or claim document. A future normalized design needs an explicit payment parent or a dedicated payment-proof relation and lifecycle.
3. Claim evidence — no current upload UI/write path was established in the reviewed source. Do not create a claim mapping until an actual workflow exists.
4. Legacy blobs — keep docs/b/<hash> on the existing compatibility path. Do not rewrite paths or assume legacy blobs have normalized metadata.

## Authorization implications

A kind-to-parent mapping is necessary but not sufficient. Before implementation, enforce all of the following in trusted server/database code:

- Validate the kind against an explicit allowlist; never trust a client-supplied parent/type pair.
- Bind the upload intent to one actor, one durable application ID, one allowed kind, one expected object key, and an expiry.
- Verify actor role, active profile, application tambon/fund scope, and application lifecycle at both upload reservation and metadata finalization.
- Keep Admin's broad application authority while preserving reasoned audit for exceptional corrections and destructive lifecycle actions.
- Keep non-Admin staff within assigned tambon/fund scope; Member access remains limited to their own authorized records.
- Align metadata SELECT and Storage object read authorization before issuing signed URLs.
- Reject type/parent mismatches even when the caller has a broad permission key.
- Do not use a document label as a substitute for a permission check.

## Required disposable-environment tests

- Each of the five wizard kinds maps only to application_id.
- Unknown kind and every mismatched parent type are rejected.
- Application draft without a durable ID cannot finalize normalized metadata.
- Same-tambon/fund scope allows only authorized staff; cross-scope attempts fail.
- Admin cross-tambon operation is allowed only through the intended Admin path and is audited where required.
- Member access to own versus another member's application is enforced.
- Payment proof remains outside the three-parent normalized table until a schema/API decision is approved.
- Intake card image remains separate from application attachment kind=card.
- Legacy KV upload/download/fallback remains unchanged.

Static tests are source-regression checks only. They do not prove runtime RLS, JWT, PostgREST, Storage, signed URL, or business authorization behavior.

## Safety boundary

No application code, SQL migration, RLS policy, Storage policy, bucket setting, Edge Function, Auth setting, secret, Storage object, or Production data is changed. No Vercel Preview or deployment is run. This contract does not authorize a Merge of implementation or a Production change.
