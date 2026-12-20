# V101.66 — Storage object-to-document authorization audit

Status: repository-only audit and design gate. No Storage policy or bucket setting is changed by this document.

## Production evidence (read-only, 2026-12-20)

Project: `yskgbuytmmwhpdgdvgzz`; bucket `docs`.

- Bucket `docs` is private (`public = false`).
- Server-side bucket restrictions are unset: `file_size_limit IS NULL` and `allowed_mime_types IS NULL`.
- Current `storage.objects` policies are limited to the `docs` bucket and application role:
  - SELECT: Admin, Treasurer, Registrar, Auditor.
  - INSERT: Admin, Treasurer, Registrar.
  - UPDATE: Admin, Treasurer, Registrar.
  - DELETE: Admin only.
- The policy expressions do not join `storage.objects.name` / object path to `public.v67_documents`, and do not evaluate a document's member, application, claim, or tambon parent scope.
- `public.v67_documents` contains `member_id`, `application_id`, `claim_id`, `storage_bucket`, `storage_path`, `document_type`, `mime_type`, `file_size`, `uploaded_by`, and `created_at`.
- The document-table RLS policies are separate from Storage object policies; they do not, by themselves, constrain access to the underlying Storage object.
- No object names, object paths, file contents, member rows, or payment rows were queried for this audit.

## Security impact

The current Storage policies provide role-level access to the entire private `docs` bucket rather than enforcing the same parent-record/tambon boundary as the document metadata table. In particular:

1. An allowed reader role can pass the Storage SELECT policy for any object in `docs`, including objects outside the reader's tambon, because the policy checks bucket and role only.
2. An allowed uploader/updater can write to object paths without a policy check proving that the path belongs to an authorized member/application/claim.
3. Admin-only object deletion is narrower, but still not linked to a document lifecycle or metadata authorization check.
4. Auditor currently has bucket-wide read access. Whether that breadth is intended remains a business-owner decision.

This is a policy-scope finding, not evidence that a specific object was accessed improperly.

## Compatibility and migration blockers

- The current `main/index.html` uses a legacy KV-backed blob mechanism: `tok()` stores large data-URL values in an in-memory `BLK` map and emits `@@b:<hash>` references into serialized KV state.
- `sbPush()` uploads each pending blob through `sbUpload()` before writing the serialized KV row. `sbDownload()` is called by `blobIn()` when a KV payload contains one of those references.
- `sbUpload()` and `sbDownload()` convert the token's colon to a slash, so the object-name grammar is `b/<hash>` for this legacy blob mechanism. The hash is derived from the payload, not from a member/application/claim/document UUID.
- The reviewed `index.html` contains `v67_documents` in the Admin Intelligence table inventory, but no direct `v67_documents` insert/read workflow was found in that file. This is source inspection only; it does not prove there are no other writers outside `index.html`.
- Therefore, a direct `storage.objects` → `v67_documents.storage_path` join would not authorize the current KV blob objects unless a separate metadata mapping is introduced. The complete set of other writers/readers and historical object-key formats still needs inventory.
- It has not been established that every existing object has a corresponding `v67_documents` row or that each stored `storage_path` exactly matches the Storage object name.
- Therefore, do not add a metadata-join policy yet: it could silently deny legitimate legacy files or strand documents without metadata.
- V100.90 PR #89 is a separate browser-side upload hardening proposal. Its client checks do not replace server-side bucket restrictions or parent-scope authorization.

## Required next implementation design

Before any policy migration:

1. Inventory every writer, reader, overwrite, delete, and signed-URL path for bucket `docs`; preserve compatibility with the existing KV blob namespace `b/<hash>` without exporting object names or file contents.
2. Decide whether legacy KV blobs and normalized `v67_documents` attachments should remain separate namespaces/buckets or be migrated through an explicit, audited mapping. Do not assume the current KV blob tokens are document IDs.
3. For new normalized documents, prove the relationship between each upload path and a metadata row. Define a safe reservation flow (metadata first, upload second, compensating cleanup on failure) or a narrowly authorized server-side RPC.
4. Define authorization for each parent type:
   - member document: owner/role plus member tambon scope;
   - application document: application scope and lifecycle;
   - claim document: claim scope and lifecycle;
   - Admin cross-tambon access with audit where required.
5. Decide whether Auditor should read all documents, only permitted parent records, or a restricted document subset.
6. Preserve private bucket behavior and short-lived signed URLs. Do not expose public URLs.
7. Enforce maximum size and allowed MIME types at the bucket/server layer only after legitimate legacy file types and sizes are inventoried. The proposed V100.90 browser checks are defense in depth only.
8. Test on a disposable Supabase environment with synthetic accounts/files and real JWT/PostgREST/Storage behavior: same-tambon allow, cross-tambon deny, wrong-parent deny, path substitution deny, upsert, signed download expiry, unauthorized delete, and rollback/cleanup.
9. Keep a compatibility/backfill plan for existing objects. No mass rewrite, deletion, or path migration without a separately reviewed mapping and backup.

## Explicit non-actions

- No Storage object paths or contents read.
- No member, application, claim, or financial rows read.
- No bucket settings, Storage policies, grants, schema, Auth, secrets, or Edge Functions changed.
- No Supabase migration applied.
- No Vercel Preview or deployment created.
- No Production feature flag changed.
