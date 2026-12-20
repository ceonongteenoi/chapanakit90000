# V101.83 — Storage authorization boundary contract

Status: design and source-contract tests only. This change does not alter Storage policies, bucket configuration, application behavior, or Production data.

## Evidence carried forward

- V101.66 found that the private `docs` bucket policies authorize by bucket and application role, not by joining an object to a parent record and its tambon scope.
- V101.66 recorded that `v67_documents` has parent references (`member_id`, `application_id`, `claim_id`) and Storage metadata, but its table RLS does not automatically constrain `storage.objects`.
- V101.67 and V101.81 confirm that the legacy KV blob namespace is content-addressed `b/<hash>`, not a member/application/claim/document UUID.
- V101.81 found one Production object and zero `v67_documents` rows using aggregate counts only. Its path and purpose remain unknown; it must not be inspected, modified, or deleted as part of this work.
- V101.82 tests the current browser upload/download functions with mocks only. It does not prove real Storage authorization.

## Required separation

### Legacy KV blobs

- Preserve `docs/b/<hash>` as a separate legacy namespace.
- Do not infer parent ownership from the content hash.
- Do not make the bucket public or expose permanent object URLs.
- Keep the existing read-only fallback compatible until the legacy KV retirement plan is separately approved.
- Do not add a `v67_documents` join policy that would deny or misclassify legacy objects.

### Normalized documents

Every new normalized attachment must have an explicit `v67_documents` metadata row linked to exactly one supported parent:
- member document → `member_id`;
- application document → `application_id`;
- claim document → `claim_id`.

The future upload path must be reserved/authorized against that metadata and parent before bytes are accepted. Object path substitution, parent substitution, cross-tambon access, and mismatched bucket/path metadata must fail closed.

## Authorization contract for a future implementation

- Admin: may access documents across the four tambons and central funds, consistent with the explicit Admin authority policy; sensitive cross-scope actions must be auditable.
- Registrar: only documents whose parent member/application/claim is within the Registrar's authorized tambon and permission scope.
- Treasurer: only document categories and parent records allowed by the Treasurer's fund/tambon permissions; do not infer blanket access from the role name.
- Member: own member documents only; never infer ownership from a caller-supplied member ID.
- Auditor: should inherit parent-record scope rather than receive bucket-wide access by default. Any broader read scope requires explicit business-owner approval.
- Collector and other roles: no Storage access unless a documented permission and parent-scope rule explicitly grants it.

## Safe future upload lifecycle

1. Authenticate actor and resolve active profile server-side.
2. Validate parent existence, parent type, parent lifecycle, and actor permission/scope.
3. Reserve a unique object path bound to the metadata row (or use a narrowly authorized server-side command).
4. Upload with strict path binding and server-side MIME/size enforcement.
5. Finalize metadata only after successful upload; on failure, perform a controlled compensating cleanup without touching unrelated objects.
6. Download only after rechecking metadata and parent scope; issue a short-lived signed URL.
7. Deletion must be an audited lifecycle operation, not arbitrary object deletion. Preserve financial/legal evidence and history.

## Required runtime tests before any policy change

Use a disposable Supabase environment with synthetic accounts, parents, metadata, and file bytes. Do not use Production records or the unknown Production object.

- same-tambon authorized Registrar allow;
- cross-tambon Registrar deny;
- Admin cross-tambon allow with audit;
- member own-document allow and another-member deny;
- Treasurer allowed parent/category allow and out-of-scope deny;
- Auditor parent-scope enforcement;
- missing metadata deny for normalized namespace;
- wrong parent ID, parent-type mismatch, path substitution, bucket mismatch, and metadata-path mismatch deny;
- unauthorized upsert, overwrite, signed URL, and delete deny;
- failed upload/finalization cleanup does not delete an existing or unrelated object;
- signed URL expires as configured;
- legacy `b/<hash>` read-only compatibility remains intact.

## Release gate

This contract is not an implementation authorization. No Storage policy, bucket restriction, SQL migration, Edge Function, Auth setting, secret, object, or Production data is changed. Do not merge a policy implementation until full Supabase Storage/PostgREST/JWT runtime tests pass in an approved disposable environment and a rollback plan is reviewed.
