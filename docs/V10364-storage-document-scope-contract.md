# V103.64 — Storage document fund-scope contract

Status: **investigation only; no Storage policy or data changes authorized**

Date: 2026-12-23  
Base: `main` at `e5c95302bbceb16311fd8ff7dbb13090ea8a4a5d`

## Purpose

Define the evidence and acceptance gates required before restricting or changing access to the `docs` Storage bucket by fund. This document is not a migration and does not authorize production changes.

The V103.60 Treasurer assignment model deliberately does not claim to secure Storage documents. The existing object policies are role-based, while the assignment model is fund-based. Those are different authorization boundaries.

## Read-only Production evidence

Project: `yskgbuytmmwhpdgdvgzz`

The 2026-12-23 catalog and aggregate inspection found:

- `public.v67_documents` contains `id`, `member_id`, `application_id`, `claim_id`, `document_type`, `storage_bucket`, `storage_path`, `mime_type`, `file_size`, `uploaded_by`, and `created_at`.
- The document table currently contains zero rows.
- The `docs` Storage bucket contains one object.
- No exact `v67_documents(storage_bucket, storage_path)` match exists for that object.
- Current `docs_read` permits Admin, Treasurer, Registrar, and Auditor by role and bucket.
- Current `docs_insert` permits Admin, Treasurer, and Registrar by role and bucket.
- Current `docs_update` permits Admin, Treasurer, and Registrar by role and bucket.
- Current `docs_delete` is Admin-only.

No object name, member record, document content, or personal data was retrieved for this aggregate check.

## Security conclusion

There is currently no verified relational mapping from the existing Storage object to a member, application, claim, or canonical `fund_id`. The document metadata table is empty, and the only bucket object has no exact metadata match.

Therefore:

1. Do not infer a fund from a filename, folder name, UI selection, uploader role, or client-supplied metadata.
2. Do not change existing Storage policies to call the Treasurer assignment predicate until a trusted object-to-document-to-fund mapping exists.
3. Do not grant Treasurer access to payment proof or other document classes as part of V103.60/V103.63.
4. Do not delete, move, rename, or re-upload the unmatched Storage object as part of this investigation.

## Required design before implementation

A future design must establish a canonical, server-verifiable chain:

- Storage object: exact `bucket_id + name`.
- Document metadata: exact `storage_bucket + storage_path`, with uniqueness/consistency constraints.
- Parent record: exactly one approved parent relationship (member/application/claim), with explicit handling for documents that have more than one possible parent.
- Fund identity: resolved from the authoritative parent relationship using a canonical `fund_id`; never from a free-form field or the browser.
- Authorization: Admin and each other role receive an explicit document-class and operation matrix. Treasurer reads/writes must additionally satisfy active same-tambon non-central fund assignment and operation permission.
- Lifecycle: object creation, metadata insertion, replacement, revocation, and deletion must be transactionally safe or use a documented compensating workflow; orphaned objects and stale metadata must be detectable.
- Legacy data: unmatched objects remain inaccessible to newly scoped roles until reconciled by an approved, auditable process. Do not silently broaden access as a fallback.

## Required tests

Before any production policy change, implement disposable-database and Storage integration tests for:

- exact object-to-metadata matching and duplicate prevention;
- missing metadata and orphan object denial for scoped roles;
- forged client-supplied member/fund identifiers;
- member/application/claim parent resolution;
- assigned vs unassigned Treasurer;
- cross-tambon, central, inactive, and revoked funds;
- permission overrides that must not bypass fund assignment;
- role-specific read/insert/update/delete permissions by document class;
- object replacement and deletion lifecycle;
- regression tests for Admin, Registrar, Auditor, member self-access, and existing application workflows.

Tests must use synthetic identities and files only. Do not use real member documents as fixtures.

## Approval boundary

This investigation made no Production writes and changed no Storage policies, RLS, Auth settings, metadata, objects, or Edge Functions.

Any future Production change requires a separate explicit approval after the schema, object mapping, policy matrix, migration, and rollback plan are reviewed. Preview testing also requires explicit approval and test-only identities.

## Completion gate

Do not mark Storage document authorization complete until every object in the bucket is either mapped through trusted metadata or explicitly quarantined under an approved policy, all authorization tests pass, and the user separately approves any Production rollout.
