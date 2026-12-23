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


## Application code and parent-resolution findings

A read-only source inspection of `index.html` found the legacy blob path still active in the shared-storage layer:

- `sbUpload(token)` implements direct uploads to `/storage/v1/object/docs/<token-derived-path>` using the authenticated session.
- `sbPush(...)` calls `sbUpload` for pending blob tokens before writing the legacy KV payload; `sbDownload(token)` obtains a signed URL directly from the same bucket.
- This is a legacy KV synchronization path, not evidence that ordinary member uploads currently use it. The client defaults `legacyKvDisabled` to `true`; `sbSync()` exits while disabled and checks for an Admin profile before syncing. The current V100 Preview hardening block also forces this legacy synchronizer off and replaces its enable action with a blocked action.
- The source references `v67_documents` in the Admin Intelligence Center table inventory, but the legacy blob helper does not insert or resolve a `v67_documents` row.

Read-only Production schema inspection also confirms:

- `v67_documents.member_id`, `application_id`, and `claim_id` have foreign keys to their respective parent tables, but there is no `fund_id` column.
- `v67_applications` has `tambon_id` and `applicant_member_id`, but no canonical `fund_id`. A member may participate in multiple funds, so resolving an application document through the member alone is ambiguous.
- `v67_claims` does have a canonical `fund_id`, so claim-linked documents may be resolvable through a validated `claim_id -> v67_claims.fund_id` relationship. This does not solve member-only or application-only documents.

This means the single unmatched object and the legacy blob workflow need reconciliation, but the inspected code does not establish that this legacy path is currently enabled for ordinary users. Keep it disabled unless a separately approved migration replaces it. Before any future re-enable or replacement, require a trusted server-side document registration workflow. Do not retrofit a fund scope from the token, path, filename, tambon, or client payload. Application documents need an explicit authoritative fund relationship before Treasurer fund-level access can be enforced.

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
