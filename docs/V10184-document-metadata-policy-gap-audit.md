# V101.84 — Normalized document metadata policy gap audit

Status: source-only audit and regression contract. No policy, migration, table, Storage object, or Production data changed.

## Scope

Review the normalized document table definition in `20261129150434_v67_core_schema_and_rls.sql` and its later insert policy in `20261201023034_v70_scope_member_requests_and_document_uploads.sql`. This review is distinct from Storage object authorization: table RLS and `storage.objects` policies are separate enforcement boundaries.

## Verified source facts

1. `v67_documents` has nullable `member_id`, `application_id`, and `claim_id` foreign keys and a check constraint requiring exactly one parent reference.
2. The base `v67_documents_read` policy allows Admin, Executive, Auditor, or the profile's own member record. It does not explicitly include Registrar or Treasurer.
3. The V70 insert policy allows:
   - Admin without parent-specific scope checks;
   - Registrar with `documents.create` and same-profile-tambon parent checks;
   - Treasurer with either `expenses.create` or `claims.read`, plus same-profile-tambon parent checks.
4. The Treasurer branch does not constrain `document_type` or bind the permission to a specific parent type. For example, the source expression permits the same OR permission gate to reach member, application, and claim parent branches.
5. The current source policy checks parent tambon for Registrar and Treasurer, but this is not a complete fund-scope check for all possible Treasurer assignments.
6. The table check constraint enforces exactly one parent ID, but it does not enforce semantic alignment between `document_type` and the selected parent type.
7. These are policy-design gaps or ambiguities from source inspection. They are not evidence that a user exploited them or that unauthorized data was accessed.

## Required decisions before a policy implementation

- Define an explicit mapping from each supported `document_type` to allowed parent type(s).
- Define Treasurer document permissions per category and parent type; do not treat `expenses.create` or `claims.read` as blanket document-create authority.
- Decide which scoped staff roles need metadata SELECT access and ensure the table policy agrees with Storage object access and application workflows.
- Define whether Treasurer scope is tambon-only or also constrained by fund assignment for each parent category.
- Keep Admin cross-tambon access consistent with the explicit Admin authority policy and preserve auditable sensitive operations.
- Define parent lifecycle checks for upload, read, replacement, and deletion.
- Preserve legacy `docs/b/<hash>` compatibility separately; do not retrofit legacy blobs into normalized metadata by assumption.

## Required tests in an approved disposable Supabase environment

- For every document type, test each allowed parent type and reject mismatched parent types.
- Registrar same-tambon allow / cross-tambon deny for member, application, and claim parents.
- Treasurer permission matrix per document type and parent type, including fund-scope boundaries.
- Confirm required Registrar/Treasurer metadata SELECT access and deny unauthorized metadata reads.
- Admin cross-tambon allow with audit where applicable.
- Member own-document allow and another-member deny.
- Auditor scope decision explicitly tested.
- Direct PostgREST insert/select attempts and Storage upload/download/signed URL attempts use real JWTs.
- Confirm metadata and object path are bound; path substitution and orphaned normalized uploads fail closed.
- Confirm legacy KV read-only fallback remains functional.

## Release gate

No SQL migration, RLS policy, Storage policy, bucket setting, Edge Function, Auth setting, secret, object, or Production data is changed by this audit. Do not merge a policy implementation or apply Production changes based only on static source tests. Full Supabase runtime tests and a rollback plan are required first.
